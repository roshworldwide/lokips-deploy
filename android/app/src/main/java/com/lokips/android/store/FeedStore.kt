package com.lokips.android.store

import com.lokips.android.core.common.FeedShuffle
import com.lokips.android.core.common.Haptics
import com.lokips.android.core.di.ApplicationScope
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.Post
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.PostRepository.FeedKind
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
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
    data class TabState(
        val postIds: List<String> = emptyList(),
        val nextCursor: String? = null,
        val isLoading: Boolean = false,
        val isRefreshing: Boolean = false,
        val error: ApiError? = null,
        val hasMore: Boolean = true,
        /**
         * When the server built the batch on screen (its clock, epoch ms) — what
         * the "N new posts" check counts from. Null until a feed call returns one.
         */
        val servedAt: Long? = null,
    )

    private val _postsById = MutableStateFlow<Map<String, Post>>(emptyMap())
    val postsById: StateFlow<Map<String, Post>> = _postsById.asStateFlow()

    private val tabs: Map<FeedKind, MutableStateFlow<TabState>> =
        FeedKind.entries.associateWith { MutableStateFlow(TabState()) }

    private val loggedImpressions = mutableSetOf<String>()

    fun tab(kind: FeedKind): StateFlow<TabState> = tabs.getValue(kind)
    fun post(id: String): Post? = _postsById.value[id]
    fun posts(kind: FeedKind): List<Post> =
        tabs.getValue(kind).value.postIds.mapNotNull { _postsById.value[it] }

    // MARK: - Fetching

    /**
     * Replace the tab with a fresh batch. Returns true when it did.
     *
     * [since] — a previous batch's `servedAt` — puts the posts that went live
     * after it first (the "N new posts" pill's refresh). [minVisibleMs] keeps
     * [TabState.isRefreshing] up for at least that long before the new batch
     * swaps in, so a refresh the user didn't pull for (coming back to the app)
     * still reads as one even on a fast network.
     */
    suspend fun refresh(kind: FeedKind, since: Long? = null, minVisibleMs: Long = 0): Boolean {
        updateTab(kind) { it.copy(isRefreshing = true, error = null) }
        var done = false
        try {
            val page = if (minVisibleMs <= 0) {
                postRepository.feed(kind, cursor = null, limit = 20, since = since)
            } else {
                // The floor runs alongside the request: the batch lands after
                // whichever takes longer.
                coroutineScope {
                    val floor = launch { delay(minVisibleMs) }
                    postRepository.feed(kind, cursor = null, limit = 20, since = since).also { floor.join() }
                }
            }
            // Cache every post — the continuations are needed to unroll a thread
            // on the post page — but list only the heads.
            mergePosts(page.items)
            updateTab(kind) {
                it.copy(
                    // For You is one server-built batch (followed → trending →
                    // random, ≤20, nothing already seen): keep its order, a
                    // shuffle would scatter the phases. Other tabs still shuffle.
                    postIds = page.items.timelineIds().let { ids -> if (kind == FeedKind.FOR_YOU) ids else FeedShuffle.apply(ids) },
                    nextCursor = page.nextCursor,
                    hasMore = page.nextCursor != null,
                    isRefreshing = false,
                    servedAt = page.servedAt,
                )
            }
            done = true
        } catch (e: ApiError) {
            updateTab(kind) { it.copy(error = e, isRefreshing = false) }
        } finally {
            // Cancelled mid-flight (the screen that asked went away): this store
            // outlives it, so don't leave the tab stuck in "refreshing".
            if (!done && tabs.getValue(kind).value.isRefreshing) updateTab(kind) { it.copy(isRefreshing = false) }
        }
        return done
    }

    suspend fun loadMore(kind: FeedKind) {
        val s = tabs.getValue(kind).value
        if (!s.hasMore || s.isLoading || s.isRefreshing || s.nextCursor == null) return
        updateTab(kind) { it.copy(isLoading = true) }
        try {
            val page = postRepository.feed(kind, cursor = s.nextCursor, limit = 20)
            mergePosts(page.items)
            updateTab(kind) { state ->
                val existing = state.postIds.toSet()
                val newIds = page.items.timelineIds().filter { it !in existing }
                state.copy(
                    // Shuffle only the newly-appended page — already-visible
                    // posts keep their order so the list doesn't jump around
                    // under the user while they're scrolling.
                    postIds = state.postIds + FeedShuffle.apply(newIds),
                    nextCursor = page.nextCursor,
                    hasMore = page.nextCursor != null,
                    isLoading = false,
                )
            }
        } catch (e: ApiError) {
            updateTab(kind) { it.copy(error = e, isLoading = false) }
        }
    }

    // MARK: - Optimistic mutations

    fun toggleLike(id: String) {
        val current = _postsById.value[id] ?: return
        val next = !current.isLiked
        putPost(current.adjustingLikes(if (next) 1 else -1))
        if (next) haptics.lightTap()
        scope.launch {
            try {
                if (next) postRepository.like(id) else postRepository.unlike(id)
            } catch (_: ApiError) {
                putPost(current) // rollback
            }
        }
    }

    fun toggleRepost(id: String) {
        val current = _postsById.value[id] ?: return
        val next = !current.isReposted
        putPost(current.adjustingReposts(if (next) 1 else -1))
        if (next) haptics.lightTap()
        scope.launch {
            try {
                if (next) postRepository.repost(id) else postRepository.unrepost(id)
            } catch (_: ApiError) {
                putPost(current)
            }
        }
    }

    fun toggleSave(id: String) {
        val current = _postsById.value[id] ?: return
        val next = !current.isSaved
        putPost(current.togglingSaved())
        scope.launch {
            try {
                if (next) postRepository.save(id) else postRepository.unsave(id)
            } catch (_: ApiError) {
                putPost(current)
            }
        }
    }

    /** Insert a freshly created post at the top of a tab (after ComposePost). */
    fun prepend(post: Post, kind: FeedKind = FeedKind.FOR_YOU) {
        putPost(post)
        updateTab(kind) { it.copy(postIds = listOf(post.id) + it.postIds.filter { id -> id != post.id }) }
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

    /** Idempotent per session — logs one impression as a post scrolls into view. */
    fun recordImpression(id: String) {
        if (!loggedImpressions.add(id)) return
        scope.launch { postRepository.logImpression(id) }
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
}
