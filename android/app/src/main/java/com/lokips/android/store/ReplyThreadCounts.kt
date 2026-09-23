package com.lokips.android.store

import com.lokips.android.core.di.ApplicationScope
import com.lokips.android.data.model.Reply
import com.lokips.android.data.repository.ReplyRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import javax.inject.Inject
import javax.inject.Singleton

/** Give up walking below this depth and fall back to the server's own number. */
private const val MAX_DEPTH = 8

/** Replies a single resolution may fetch before it stops descending. */
private const val MAX_NODES = 400

private const val PAGE_SIZE = 50

/** Cursor pages followed per node — PAGE_SIZE * this = children counted per reply. */
private const val MAX_PAGES = 4

/** Walk budget, threaded through one resolution so it can't run away. */
private class Budget(var remaining: Int) {
    val exhausted: Boolean get() = remaining <= 0
}

/**
 * WHOLE-SUBTREE reply counts, keyed by reply id.
 *
 * The backend's `repliesCount` on a reply is its DIRECT children only, so a
 * conversation A ← B ← C ← D showed "1 reply" on B forever: D's reply to C never
 * reached B, even though the root post A counts every reply at any depth. The
 * client's rule (2026-08-16, issue 9) is that a reply counts its whole thread
 * exactly like a post does — every reply below B belongs to B's count.
 *
 * There is no aggregate endpoint, so the total is walked from the one-level
 * `replies(parent=…)` endpoint and memoised app-wide, which is what keeps
 * re-entering a thread instant. The walk is cheap in practice: a reply with no
 * children reports `repliesCount == 0` and is skipped without a request, so only
 * branch nodes cost a round trip — and walking one caches every node beneath it.
 *
 * Nodes are counted from the fetched rows themselves rather than added up from
 * `repliesCount`, so the total is right whichever way the backend defines that
 * field.
 */
@Singleton
class ReplyThreadCounts @Inject constructor(
    private val replyRepository: ReplyRepository,
    sessionManager: SessionManager,
    @ApplicationScope private val scope: CoroutineScope,
) {
    private val _totals = MutableStateFlow<Map<String, Int>>(emptyMap())

    /** Resolved subtree totals. Absent = unresolved; callers keep the server value. */
    val totals: StateFlow<Map<String, Int>> = _totals.asStateFlow()

    private val lock = Mutex()

    /** Reply ids with a walk in flight — a second request for them is dropped. */
    private val inFlight = mutableSetOf<String>()

    /**
     * Ids whose cached (or in-flight) total can no longer be trusted, because the
     * thread changed under it. Marked dirty rather than adjusted by hand: whether
     * a walk's pages already included the new reply depends on timing, so the
     * number is re-walked on the next resolve instead of guessed at. Until then
     * the caller's own optimistic count is what shows.
     */
    private val dirty = mutableSetOf<String>()

    init {
        scope.clearOnAccountChange(sessionManager) { clear() }
    }

    /** Kick off resolution for every reply that could have a thread under it. */
    fun resolve(postId: String, replies: List<Reply>) {
        replies.forEach { resolve(postId, it) }
    }

    fun resolve(postId: String, reply: Reply?) {
        val target = reply ?: return
        scope.launch {
            val start = lock.withLock {
                // Its own walk is already running and will honour `dirty` itself.
                if (target.id in inFlight) return@withLock false
                val stale = dirty.remove(target.id)
                if (!stale && _totals.value.containsKey(target.id)) return@withLock false
                inFlight.add(target.id)
                true
            }
            if (!start) return@launch

            val total = try {
                subtreeTotal(postId, target, depth = 0, budget = Budget(MAX_NODES))
            } catch (e: CancellationException) {
                lock.withLock { inFlight.remove(target.id) }
                throw e
            } catch (_: Exception) {
                target.repliesCount // network failure: the server's number stands
            }

            lock.withLock {
                inFlight.remove(target.id)
                // Raced with a create/delete — caching now would freeze an
                // off-by-one; leave it unresolved so the next load re-walks.
                if (!dirty.remove(target.id)) {
                    _totals.update { it + (target.id to maxOf(0, total)) }
                }
            }
        }
    }

    /**
     * Move the cached totals of [replyIds] — the optimistic create/delete of a
     * reply changes the count of every ancestor above it.
     */
    fun bump(replyIds: Collection<String>, delta: Int) {
        if (delta == 0 || replyIds.isEmpty()) return
        scope.launch {
            lock.withLock {
                _totals.update { current ->
                    val next = current.toMutableMap()
                    for (id in replyIds) {
                        val known = current[id]
                        // Nothing to move yet: flag it so the next resolve walks
                        // it fresh rather than trusting a pre-change number.
                        if (known == null) dirty += id else next[id] = maxOf(0, known + delta)
                    }
                    next
                }
            }
        }
    }

    /** Drop cached totals so the next [resolve] re-walks (e.g. after a delete). */
    fun invalidate(replyIds: Collection<String>) {
        if (replyIds.isEmpty()) return
        scope.launch {
            lock.withLock {
                val ids = replyIds.toSet()
                dirty += ids
                _totals.update { it - ids }
            }
        }
    }

    fun clear() {
        scope.launch {
            lock.withLock {
                dirty += inFlight
                _totals.value = emptyMap()
            }
        }
    }

    // ── internals ────────────────────────────────────────────────────────────

    /** Count every reply below [reply]. */
    private suspend fun subtreeTotal(postId: String, reply: Reply, depth: Int, budget: Budget): Int {
        if (reply.repliesCount <= 0) return 0
        // Out of budget or too deep: the server's direct count is the best
        // available floor — a low number beats a half-walked one.
        if (depth >= MAX_DEPTH || budget.exhausted) return reply.repliesCount

        val children = children(postId, reply.id, budget)
        if (children.isEmpty()) return reply.repliesCount

        var total = children.size
        for (child in children) {
            val childTotal = subtreeTotal(postId, child, depth + 1, budget)
            // Every node walked is a free cache entry for the row that shows it.
            lock.withLock {
                if (child.id !in inFlight && child.id !in dirty) {
                    _totals.update { it + (child.id to childTotal) }
                }
            }
            total += childTotal
        }
        return total
    }

    private suspend fun children(postId: String, replyId: String, budget: Budget): List<Reply> {
        val collected = mutableListOf<Reply>()
        var cursor: String? = null
        var pages = 0
        while (pages < MAX_PAGES && !budget.exhausted) {
            val page = replyRepository.replies(postId, cursor = cursor, limit = PAGE_SIZE, parent = replyId)
            collected += page.items
            budget.remaining -= page.items.size
            cursor = page.nextCursor ?: break
            pages++
        }
        return collected
    }
}
