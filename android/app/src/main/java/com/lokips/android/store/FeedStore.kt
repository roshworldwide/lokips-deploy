package com.lokips.android.store

import com.lokips.android.core.common.Haptics
import com.lokips.android.core.di.ApplicationScope
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.Post
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.PostRepository.FeedKind
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.util.concurrent.ConcurrentHashMap
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Shared feed cache + engagement state — the Android parallel of iOS `FeedStore`.
 *
 * THE single source of truth for any post: [postsById]. An optimistic like in the
 * feed updates this map so Profile, PostDetail, Saved, and HashtagFeed all reflect
 * it. Per-tab order lives in separate [TabState] flows; counts are authoritative
 * from the server on merge while viewer-state (liked/reposted/saved) is preserved.
 */
@Singleton
class FeedStore @Inject constructor(
    private val postRepository: PostRepository,
    private val haptics: Haptics,
    @ApplicationScope private val scope: CoroutineScope,
) {
    /**
     * One tab's feed. The social feed is ONE server-built page of at most 20
     * posts (followed-unviewed → trending topics → everyone else); there is no
     * load-more — the user refreshes to get a brand-new feed, so no cursor or
     * paging state lives here.
     */
    data class TabState(
        val postIds: List<String> = emptyList(),
        val isRefreshing: Boolean = false,
        val error: ApiError? = null,
    )

    private val _postsById = MutableStateFlow<Map<String, Post>>(emptyMap())
    val postsById: StateFlow<Map<String, Post>> = _postsById.asStateFlow()

    private val tabs: Map<FeedKind, MutableStateFlow<TabState>> =
        FeedKind.entries.associateWith { MutableStateFlow(TabState()) }

    /**
     * Posts reported as seen since the current feed loaded (reels included,
     * though a reel is reported on every showing: see [recordReelView]).
     * Concurrent: a failed report takes its id back out from the app scope's
     * worker thread while the UI thread keeps adding.
     */
    private val loggedImpressions: MutableSet<String> = ConcurrentHashMap.newKeySet()

    /** Impression reports still in flight — [refresh] waits briefly for them. */
    private val pendingImpressions: MutableSet<Job> = ConcurrentHashMap.newKeySet()

    /**
     * Bumped by [reset]. Work started for the previous account (a feed load, a
     * like rollback, a failed impression) checks it and drops its result.
     */
    @Volatile private var generation = 0

    fun tab(kind: FeedKind): StateFlow<TabState> = tabs.getValue(kind)
    fun post(id: String): Post? = _postsById.value[id]
    fun posts(kind: FeedKind): List<Post> =
        tabs.getValue(kind).value.postIds.mapNotNull { _postsById.value[it] }

    // MARK: - Fetching

    /**
     * Load a brand-new feed, replacing the previous one. The server already
     * dropped the posts this viewer has seen and ordered the rest in its three
     * phases, so its order is kept exactly as sent.
     */
    suspend fun refresh(kind: FeedKind) {
        val gen = generation
        updateTab(kind) { it.copy(isRefreshing = true, error = null) }
        // The last cards come on screen right above the Refresh button, so
        // their reports can still be in flight when it's tapped. The server
        // must have them before it builds the next feed or those posts come
        // straight back. Bounded, so a slow link can't hold the refresh up.
        withTimeoutOrNull(IMPRESSION_FLUSH_TIMEOUT_MS) { pendingImpressions.toList().joinAll() }
        if (gen != generation) return
        try {
            val page = postRepository.feed(kind, cursor = null, limit = 20)
            if (gen != generation) return
            // Cache every post — the continuations are needed to unroll a thread
            // on the post page — but list only the heads.
            mergePosts(page.items)
            // A new feed starts a new count. The server only repeats a post once
            // nothing unseen is left, and seeing it again is reported again so
            // the server knows when it was last seen.
            loggedImpressions.clear()
            updateTab(kind) { it.copy(postIds = page.items.timelineIds(), isRefreshing = false) }
        } catch (e: ApiError) {
            if (gen != generation) return
            updateTab(kind) { it.copy(error = e, isRefreshing = false) }
        }
    }

    /**
     * Forget everything that belongs to the signed-in account: the posts (with
     * their liked/saved state), every tab's feed, the impressions already
     * reported and when Social was left. Called on sign-out and when a
     * different account signs in, as iOS does. Without it the next account was
     * shown the previous one's feed, and its own views of those posts were
     * skipped as already reported.
     */
    fun reset() {
        generation++
        loggedImpressions.clear()
        tabs.values.forEach { it.value = TabState() }
        _postsById.value = emptyMap()
        socialLeftAt = null
    }

    // MARK: - Coming back to Social

    /**
     * Social feed screens on screen now. Usually 0 or 1; two overlap for a
     * moment when one is popped back to another (Social → Messages → Social).
     * Main thread only, like the lifecycle callbacks that move it.
     */
    private var socialScreensShown = 0

    /** When the last one went off screen (elapsed-realtime ms); null while one is shown. */
    private var socialLeftAt: Long? = null

    /**
     * A social feed screen came on screen at [now] (elapsed-realtime ms).
     * True when Social had been away, with the app in the background or
     * another page on top, for more than [SOCIAL_AWAY_NEW_FEED_MS]: time for a
     * new feed, as on iOS. A short trip, such as opening a post and coming
     * back, keeps the feed the viewer was reading.
     */
    fun socialFeedShown(now: Long): Boolean {
        if (socialScreensShown++ > 0) return false
        val leftAt = socialLeftAt ?: return false
        socialLeftAt = null
        return now - leftAt > SOCIAL_AWAY_NEW_FEED_MS
    }

    /** A social feed screen went off screen at [now]; pairs with [socialFeedShown]. */
    fun socialFeedHidden(now: Long) {
        if (socialScreensShown == 0) return
        if (--socialScreensShown == 0) socialLeftAt = now
    }

    // MARK: - Optimistic mutations

    fun toggleLike(id: String) {
        val current = _postsById.value[id] ?: return
        val gen = generation
        val next = !current.isLiked
        putPost(current.adjustingLikes(if (next) 1 else -1))
        if (next) haptics.lightTap()
        scope.launch {
            try {
                if (next) postRepository.like(id) else postRepository.unlike(id)
            } catch (_: ApiError) {
                if (gen == generation) putPost(current) // rollback
            }
        }
    }

    fun toggleRepost(id: String) {
        val current = _postsById.value[id] ?: return
        val gen = generation
        val next = !current.isReposted
        putPost(current.adjustingReposts(if (next) 1 else -1))
        if (next) haptics.lightTap()
        scope.launch {
            try {
                if (next) postRepository.repost(id) else postRepository.unrepost(id)
            } catch (_: ApiError) {
                if (gen == generation) putPost(current)
            }
        }
    }

    fun toggleSave(id: String) {
        val current = _postsById.value[id] ?: return
        val gen = generation
        val next = !current.isSaved
        putPost(current.togglingSaved())
        scope.launch {
            try {
                if (next) postRepository.save(id) else postRepository.unsave(id)
            } catch (_: ApiError) {
                if (gen == generation) putPost(current)
            }
        }
    }

    /**
     * Insert a freshly created post at the top of a tab (after ComposePost).
     * A deliberate local echo, outside the server's feed: the feed never holds
     * the viewer's own posts and stops at 20, but showing the post just
     * published confirms it went out. It lasts until the next refresh.
     * Coming back to Social to see it is not a return from away, however long
     * the post took to write: a new feed then would drop it straight away. On
     * iOS the composer is a sheet over the feed, which never leaves it.
     */
    fun prepend(post: Post, kind: FeedKind = FeedKind.FOR_YOU) {
        putPost(post)
        updateTab(kind) { it.copy(postIds = listOf(post.id) + it.postIds.filter { id -> id != post.id }) }
        if (kind == FeedKind.FOR_YOU) socialLeftAt = null
    }

    /** Remove a post from every tab (after a successful delete). */
    fun remove(id: String) {
        _postsById.update { it - id }
        tabs.values.forEach { flow -> flow.update { it.copy(postIds = it.postIds.filter { x -> x != id }) } }
    }

    /** Delete on the server, then remove locally. [onResult] reports success for a toast. */
    fun deletePost(id: String, onResult: (Boolean) -> Unit = {}) {
        scope.launch {
            val ok = try {
                postRepository.delete(id); remove(id); true
            } catch (_: ApiError) {
                false
            }
            onResult(ok)
        }
    }

    /**
     * Seed posts into the single-source-of-truth cache without assigning them to
     * a tab. Used by PostDetail / HashtagFeed / Profile so their cards read the
     * same authoritative [postsById] (keeping engagement in sync everywhere).
     */
    /**
     * Move a post's reply counter. A post counts EVERY reply in its
     * conversation, so this fires for nested replies too — otherwise the number
     * only caught up on a refetch ("count not real time", client 2026-08-05).
     */
    fun bumpComments(postId: String, delta: Int) {
        if (delta == 0) return
        val current = _postsById.value[postId] ?: return
        putPost(current.copy(comments = maxOf(0, current.comments + delta)))
    }

    fun cache(posts: List<Post>) = mergePosts(posts)

    /**
     * Reports a post as seen once it is actually on screen, once per post per
     * feed. The server treats any impression as "viewed" and keeps that post
     * out of this viewer's next social feed. A report that doesn't get through
     * is forgotten, so the post is reported again the next time it comes on
     * screen; otherwise the server would keep serving it as unseen.
     */
    fun recordImpression(id: String) {
        if (!loggedImpressions.add(id)) return
        sendImpression(id) { loggedImpressions.remove(id) }
    }

    /**
     * Reports a reel the Videos pager settled on, on EVERY showing: unlike
     * [recordImpression] there is no once-per-feed check, so the caller keeps
     * it to once per slot. Once nothing unviewed is left the server serves the
     * least recently shown videos first, so each showing must move that
     * video's last-seen time; skipped as already reported, every rewatch lap
     * came back in the same order. It still counts for the social feed, which
     * then doesn't report the post a second time. [onFailed] runs when the
     * report doesn't get through, so the caller can report that showing again.
     */
    fun recordReelView(id: String, onFailed: () -> Unit = {}) {
        val first = loggedImpressions.add(id)
        sendImpression(id) {
            if (first) loggedImpressions.remove(id)
            onFailed()
        }
    }

    /**
     * Sends one impression. [onFailed] runs when it doesn't get through, unless
     * the account changed meanwhile ([reset]).
     */
    private fun sendImpression(id: String, onFailed: () -> Unit) {
        val gen = generation
        val job = scope.launch {
            if (!postRepository.logImpression(id) && gen == generation) onFailed()
        }
        pendingImpressions += job
        job.invokeOnCompletion { pendingImpressions -= job }
    }

    // MARK: - Internals

    /**
     * Ids that belong in a timeline: standalone posts and thread HEADS. A
     * thread's 2nd..Nth posts are continuations of the head, so listing them
     * turned one thread into several unrelated-looking rows in the feed
     * (client 2026-08-16, issue 4). They stay in [postsById] — the post page
     * reads them from there to unroll the thread.
     */
    private fun List<Post>.timelineIds(): List<String> =
        filterNot { it.isThreadContinuation }.map(Post::id)

    private fun mergePosts(posts: List<Post>) {
        _postsById.update { map ->
            val merged = map.toMutableMap()
            for (p in posts) {
                val existing = merged[p.id]
                merged[p.id] = if (existing != null) {
                    // Server is authoritative on counts; keep local viewer-state.
                    p.copy(isLiked = existing.isLiked, isReposted = existing.isReposted, isSaved = existing.isSaved)
                } else {
                    p
                }
            }
            merged
        }
    }

    private fun putPost(post: Post) {
        _postsById.update { it + (post.id to post) }
    }

    private inline fun updateTab(kind: FeedKind, transform: (TabState) -> TabState) {
        tabs.getValue(kind).update(transform)
    }

    private companion object {
        /** How long [refresh] waits for in-flight impression reports. */
        const val IMPRESSION_FLUSH_TIMEOUT_MS = 1_500L

        /** Away from Social longer than this, coming back loads a new feed (iOS: 120 s). */
        const val SOCIAL_AWAY_NEW_FEED_MS = 120_000L
    }
}
