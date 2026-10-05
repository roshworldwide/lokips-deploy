package com.lokips.android.store

import com.lokips.android.core.di.ApplicationScope
import com.lokips.android.data.model.User
import kotlinx.coroutines.CoroutineScope
import java.util.concurrent.ConcurrentHashMap
import javax.inject.Inject
import javax.inject.Singleton

/** Below this age a cached profile is served without any refetch. */
private const val PROFILE_FRESH_MS = 60_000L

private class TimedEntry<T>(val value: T, val fetchedAt: Long)

/**
 * Read-through cache for user profiles, app-wide.
 *
 * ProfileScreen's ViewModel is scoped to its nav entry, so every visit used to
 * start from nothing and wait out a `GET /users/:username` round trip before the
 * header could paint — the reported "about one second" every single time, even
 * for a profile just opened from search (client 2026-08-16, issue 6).
 *
 * The screen now paints from here immediately and revalidates in the background,
 * so the delay is only ever paid once per profile. Search seeds the cache with
 * the accounts it matched, which is what makes tapping a search result instant.
 *
 * A profile's first page of posts is cached alongside it — the [Post] objects
 * themselves already live in [FeedStore], so only their ids are held here.
 */
@Singleton
class ProfileCache @Inject constructor(
    sessionManager: SessionManager,
    @ApplicationScope scope: CoroutineScope,
) {
    /** A profile's first page of posts, as ids into [FeedStore]. */
    data class Posts(val ids: List<String>, val cursor: String?, val hasMore: Boolean)

    private val users = ConcurrentHashMap<String, TimedEntry<User>>()
    private val posts = ConcurrentHashMap<String, TimedEntry<Posts>>()

    init {
        scope.clearOnAccountChange(sessionManager) { clear() }
    }

    fun user(username: String): User? = users[key(username)]?.value

    /** True when the cached copy is recent enough that the screen needn't revalidate. */
    fun isFresh(username: String): Boolean {
        val entry = users[key(username)] ?: return false
        return System.currentTimeMillis() - entry.fetchedAt < PROFILE_FRESH_MS
    }

    fun put(user: User) {
        users[key(user.username)] = TimedEntry(user, System.currentTimeMillis())
    }

    /**
     * Seed from a list (search results, suggestions). These rows are decorated
     * the same way the profile endpoint decorates its user, so they're safe to
     * paint a header from — but they are NOT marked fresh, so opening the
     * profile still revalidates in the background.
     */
    fun seed(list: List<User>) {
        val stale = System.currentTimeMillis() - PROFILE_FRESH_MS
        list.forEach { user ->
            // Never downgrade a full, freshly-fetched profile to a seeded row.
            val existing = users[key(user.username)]
            if (existing == null || existing.fetchedAt <= stale) {
                users[key(user.username)] = TimedEntry(user, stale)
            }
        }
    }

    fun posts(userId: String): Posts? = posts[userId]?.value

    fun putPosts(userId: String, ids: List<String>, cursor: String?, hasMore: Boolean) {
        posts[userId] = TimedEntry(Posts(ids, cursor, hasMore), System.currentTimeMillis())
    }

    /**
     * Fold a confirmed follow / unfollow / request into the cached copy of that
     * profile (Blank 67, B7), keeping its fetch time — so the next visit paints
     * the right button and the server's count instead of the pre-follow snapshot
     * (which, for up to a minute, showed "Follow" with the old count).
     * [followers] is the server's count after the call; null keeps the cached one.
     */
    fun applyFollow(userId: String, isFollowing: Boolean, requested: Boolean, followers: Int?) {
        users.entries.firstOrNull { it.value.value.id == userId }?.let { (key, entry) ->
            users[key] = TimedEntry(
                entry.value.copy(
                    isFollowing = isFollowing,
                    isFollowRequested = requested,
                    followers = followers ?: entry.value.followers,
                ),
                entry.fetchedAt,
            )
        }
    }

    /** Force the next load of [username] to go to the network (pull-to-refresh, retry). */
    fun invalidate(username: String) {
        users.remove(key(username))?.let { posts.remove(it.value.id) }
    }

    fun clear() {
        users.clear()
        posts.clear()
    }

    private fun key(username: String) = username.trim().lowercase()
}
