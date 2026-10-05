package com.lokips.android.ui.feature.profile

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.network.ApiError
import com.lokips.android.core.network.userMessage
import com.lokips.android.data.model.LTopic
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.Tool
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.BlockRepository
import com.lokips.android.data.repository.OpinionRepository
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.MessageRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.ToolRepository
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.store.AuthPhase
import com.lokips.android.store.FeedStore
import com.lokips.android.store.ProfileCache
import com.lokips.android.store.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

enum class ProfileTab { POSTS, PROJECTS, REPOSTS, LTOPICS, ABOUT }

/** User profile — port of iOS `ProfileView` (header + Posts/Projects/Reposts/L.Topics). */
@HiltViewModel
class ProfileViewModel @Inject constructor(
    val feedStore: FeedStore,
    private val userRepository: UserRepository,
    private val postRepository: PostRepository,
    private val toolRepository: ToolRepository,
    private val opinionRepository: OpinionRepository,
    private val followRepository: FollowRepository,
    private val messageRepository: MessageRepository,
    private val blockRepository: BlockRepository,
    private val sessionManager: SessionManager,
    private val profileCache: ProfileCache,
) : ViewModel() {

    data class UiState(
        val user: User? = null,
        val isLoadingProfile: Boolean = true,
        val notFound: Boolean = false,
        /** Non-null when the profile fetch FAILED (network/server) rather than 404-ing. */
        val loadError: String? = null,
        val postIds: List<String> = emptyList(),
        val postsCursor: String? = null,
        val postsHasMore: Boolean = true,
        val isLoadingPosts: Boolean = false,
        val repostIds: List<String> = emptyList(),
        val loadedReposts: Boolean = false,
        val projects: List<Tool> = emptyList(),
        val loadedProjects: Boolean = false,
        /** L.Topics this user created. Their (anonymous) opinions never show on a profile. */
        val ltopics: List<LTopic> = emptyList(),
        val loadedLTopics: Boolean = false,
        val isFollowing: Boolean = false,
        /**
         * The viewer has asked to follow this PRIVATE account and it hasn't
         * answered: the button reads "Requested" and the count stays put. From
         * the server's `isFollowRequested` / the follow response's `pending`.
         */
        val followRequested: Boolean = false,
        val followersCount: Int = 0,
        /** A follow / unfollow call is in flight (the button is disabled). */
        val followPending: Boolean = false,
        /** Pull-to-refresh is fetching the profile again. */
        val isRefreshing: Boolean = false,
        val tab: ProfileTab = ProfileTab.POSTS,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    val currentUserId: String? get() = sessionManager.user?.id

    // distinct() is load-bearing, not defensive tidying: these lists key a
    // LazyColumn, and a repeated id makes Compose throw
    // "Key ... was already used" mid-composition, which kills the recomposer
    // and leaves the app on a blank white window until it's force-restarted.
    val posts: StateFlow<List<Post>> =
        combine(feedStore.postsById, _ui) { byId, ui -> ui.postIds.distinct().mapNotNull { byId[it] } }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val reposts: StateFlow<List<Post>> =
        combine(feedStore.postsById, _ui) { byId, ui -> ui.repostIds.distinct().mapNotNull { byId[it] } }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    private var loadedUsername: String? = null

    /** In-flight profile fetch; cancelled + replaced when the screen is re-entered. */
    private var loadJob: kotlinx.coroutines.Job? = null

    /** In-flight posts page fetch — at most one, so pages can't be appended twice. */
    private var postsJob: kotlinx.coroutines.Job? = null

    init {
        // Keep the OWN profile in lock-step with the live signed-in user. When
        // Edit Profile saves, SessionManager emits a fresh user; if that user is
        // the one on screen, swap it in instantly so edits update immediately
        // (issues #4 and #5)
        // instead of showing the stale network-fetched copy.
        viewModelScope.launch {
            sessionManager.phase.collect { phase ->
                val me = (phase as? AuthPhase.SignedIn)?.user ?: return@collect
                _ui.update { st ->
                    if (st.user != null && st.user.id == me.id) st.copy(user = me) else st
                }
            }
        }
    }

    /**
     * Load (or reload) the profile. Re-entering the screen while a previous load
     * is still in flight CANCELS it and starts a fresh one — two overlapping
     * loads used to race on `postIds`, which is how the same page could be
     * appended twice (duplicate LazyColumn keys → blank screen).
     *
     * Read-through cache first: a profile already seen (or matched by search)
     * paints from [ProfileCache] in the same frame and only revalidates in the
     * background, instead of holding a spinner for the round trip every single
     * visit (client 2026-08-16, issue 6).
     */
    fun load(username: String) {
        if (loadedUsername == username && _ui.value.user != null) return
        loadedUsername = username
        loadJob?.cancel()
        postsJob?.cancel()

        val cached = profileCache.user(username)
        val cachedPosts = cached?.let { profileCache.posts(it.id) }
        // One synchronous reset, so a half-finished previous load can never leave
        // its ids — or its tab sections — behind for the profile now on screen.
        _ui.update {
            it.copy(
                user = cached,
                isLoadingProfile = cached == null,
                notFound = false, loadError = null,
                followersCount = cached?.followers ?: 0,
                isFollowing = cached != null && followsNow(cached),
                followRequested = cached?.isFollowRequested == true,
                followPending = false,
                postIds = cachedPosts?.ids.orEmpty(),
                postsCursor = cachedPosts?.cursor,
                postsHasMore = cachedPosts?.hasMore ?: true,
                isLoadingPosts = false,
                repostIds = emptyList(), loadedReposts = false,
                projects = emptyList(), loadedProjects = false,
                ltopics = emptyList(), loadedLTopics = false,
            )
        }
        // Fresh hit with its posts: the screen is already complete, stay off the network.
        if (cached != null && cachedPosts != null && profileCache.isFresh(username)) return

        loadJob = viewModelScope.launch {
            val user = try {
                userRepository.byUsername(username)
            } catch (e: CancellationException) {
                throw e // a replaced load must NOT write state
            } catch (e: Exception) {
                // A real 404 is "no such user"; anything else is a failure the
                // screen shows with a retry instead of lying about the account.
                // With a cached copy already on screen there is nothing to
                // report — a failed background revalidation isn't the user's
                // problem.
                if (_ui.value.user != null) {
                    _ui.update { it.copy(isLoadingProfile = false) }
                    return@launch
                }
                val missing = e is ApiError.NotFound
                _ui.update {
                    it.copy(
                        isLoadingProfile = false,
                        notFound = missing,
                        loadError = if (missing) null else (e.message ?: "Couldn't load this profile."),
                    )
                }
                return@launch
            }
            profileCache.put(user)
            applyFetched(user)
            _ui.update { it.copy(isLoadingProfile = false, notFound = false, loadError = null) }
            // A withheld profile (they blocked us) has no content to fetch.
            if (user.hasBlockedYou) return@launch
            loadPosts(user.id, reset = true)
        }
    }

    /**
     * Pull-to-refresh: fetch the profile again (never the 60s cache) and keep
     * what's on screen until the answer lands — no spinner swap. Blank 67 B7
     * was reported exactly here: after following, a refresh showed "Follow"
     * and counted the follow a second time.
     */
    fun refresh() {
        val username = loadedUsername ?: return
        if (_ui.value.isRefreshing) return
        _ui.update { it.copy(isRefreshing = true) }
        loadJob?.cancel()
        loadJob = viewModelScope.launch {
            try {
                val user = userRepository.byUsername(username)
                profileCache.put(user)
                applyFetched(user)
                if (!user.hasBlockedYou) loadPosts(user.id, reset = true)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                // The copy on screen stays; a failed refresh isn't worth a banner.
            } finally {
                _ui.update { it.copy(isRefreshing = false) }
            }
        }
    }

    /**
     * Adopt a freshly fetched profile. The follow state is the server's
     * viewer-relative answer when it gave one ([followsNow]) and the count is
     * the server's — never the old count plus a local +1. Skipped while a
     * follow call is in flight, whose own response is newer than this read.
     */
    private fun applyFetched(user: User) = _ui.update {
        if (it.followPending) {
            it.copy(user = user)
        } else {
            val following = followsNow(user)
            it.copy(
                user = user,
                followersCount = user.followers,
                isFollowing = following,
                // A server that doesn't say (null) can't overrule the request
                // this screen already knows about for the same account.
                followRequested = !following &&
                    (user.isFollowRequested ?: (it.followRequested && it.user?.id == user.id)),
            )
        }
    }

    /**
     * Does the viewer follow [user]? The profile's own `isFollowing` when the
     * server sent it — a fresh, viewer-relative answer — else the session's
     * `followingList`, which [FollowRepository] keeps current after every follow.
     */
    private fun followsNow(user: User): Boolean =
        user.isFollowing ?: (sessionManager.user?.followingList?.contains(user.id) == true)

    /** Retry after [loadError] — forces a fresh fetch of the current username. */
    fun retry() {
        val username = loadedUsername ?: return
        loadedUsername = null
        profileCache.invalidate(username)
        load(username)
    }

    private suspend fun loadPosts(userId: String, reset: Boolean) {
        _ui.update { it.copy(isLoadingPosts = true) }
        val cursor = if (reset) null else _ui.value.postsCursor
        val page = try {
            postRepository.postsByUser(userId, cursor, 20)
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            _ui.update { it.copy(isLoadingPosts = false) }
            return
        }
        // Web parity: only standalone posts + thread heads appear on a profile.
        val filtered = page.items.filterNot { it.isThreadContinuation }
        feedStore.cache(filtered)
        _ui.update {
            val incoming = filtered.map { p -> p.id }
            val ids = if (reset) {
                incoming.distinct()
            } else {
                // Drop ids we already hold — an overlapping/duplicated page must
                // never produce a repeated key in the posts LazyColumn.
                val existing = it.postIds.toSet()
                it.postIds + incoming.filter { id -> id !in existing }.distinct()
            }
            it.copy(postIds = ids, postsCursor = page.nextCursor, postsHasMore = page.nextCursor != null, isLoadingPosts = false)
        }
        // Cache what's on screen (ids only — the posts themselves are already in
        // FeedStore), so coming back to this profile renders the list at once.
        // Skipped if the screen has already moved to another profile, which would
        // otherwise file that profile's (empty) list under this user's id.
        _ui.value.let { st ->
            if (st.user?.id == userId) {
                profileCache.putPosts(userId, st.postIds, st.postsCursor, st.postsHasMore)
            }
        }
    }

    fun loadMorePosts() {
        val s = _ui.value
        val userId = s.user?.id ?: return
        if (!s.postsHasMore || s.postsCursor == null || s.isLoadingPosts) return
        // Single in-flight page fetch. The isLoadingPosts flag alone isn't enough:
        // a concurrent reset could clear it between the check and the append.
        if (postsJob?.isActive == true) return
        postsJob = viewModelScope.launch { loadPosts(userId, reset = false) }
    }

    fun selectTab(tab: ProfileTab) {
        _ui.update { it.copy(tab = tab) }
        val userId = _ui.value.user?.id ?: return
        when (tab) {
            ProfileTab.PROJECTS -> loadProjects(userId)
            ProfileTab.REPOSTS -> loadReposts(userId)
            ProfileTab.LTOPICS -> loadLTopics(userId)
            ProfileTab.POSTS, ProfileTab.ABOUT -> Unit
        }
    }

    private fun loadProjects(userId: String) {
        if (_ui.value.loadedProjects) return
        _ui.update { it.copy(loadedProjects = true) }
        viewModelScope.launch {
            val tools = runCatching { toolRepository.list(ownerId = userId) }.getOrDefault(emptyList())
            _ui.update { it.copy(projects = tools) }
        }
    }

    private fun loadReposts(userId: String) {
        if (_ui.value.loadedReposts) return
        _ui.update { it.copy(loadedReposts = true) }
        viewModelScope.launch {
            val fetched = runCatching { postRepository.repostsByUser(userId) }.getOrDefault(emptyList())
            feedStore.cache(fetched)
            _ui.update { it.copy(repostIds = fetched.map { p -> p.id }) }
        }
    }

    private fun loadLTopics(userId: String) {
        if (_ui.value.loadedLTopics) return
        _ui.update { it.copy(loadedLTopics = true) }
        viewModelScope.launch {
            val fetched = runCatching { opinionRepository.topics(userId = userId).topics }.getOrDefault(emptyList())
            _ui.update { it.copy(ltopics = fetched) }
        }
    }

    /** Bookmark / un-bookmark an L.Topic from the profile tab (optimistic, reverted on failure). */
    fun toggleSaveLTopic(topic: LTopic, onError: (String) -> Unit) {
        fun set(saved: Boolean) = _ui.update { s ->
            s.copy(ltopics = s.ltopics.map { if (it.id == topic.id) it.copy(isSaved = saved) else it })
        }
        set(!topic.isSaved)
        viewModelScope.launch {
            runCatching { opinionRepository.saveTopic(topic.id, !topic.isSaved) }.onFailure { e ->
                set(topic.isSaved)
                onError(e.userMessage("Couldn't save the topic."))
            }
        }
    }

    /**
     * Follow ↔ unfollow, and for a private account Follow → "Requested" (tapping
     * "Requested" withdraws it — the same DELETE). Optimistic, then settled by
     * the response: `isFollowing` / `pending` say which state is real, and
     * `followers` is the server's count after the call, so nothing is counted
     * twice (Blank 67, B7). A request never moves the count.
     */
    fun toggleFollow() {
        val before = _ui.value
        val user = before.user ?: return
        if (before.followPending) return
        val undo = before.isFollowing || before.followRequested
        val asksFirst = user.isPrivate == true || user.isLocked
        _ui.update {
            when {
                it.isFollowing -> it.copy(isFollowing = false, followersCount = (it.followersCount - 1).coerceAtLeast(0))
                it.followRequested -> it.copy(followRequested = false)
                asksFirst -> it.copy(followRequested = true)
                else -> it.copy(isFollowing = true, followersCount = it.followersCount + 1)
            }.copy(followPending = true)
        }
        viewModelScope.launch {
            runCatching { if (undo) followRepository.unfollow(user.id) else followRepository.follow(user.id) }
                .onSuccess { res ->
                    _ui.update {
                        it.copy(
                            isFollowing = res.isFollowing,
                            followRequested = res.pending,
                            // An older server sends no count: derive it from the
                            // state change that actually happened, not the guess.
                            followersCount = res.followers ?: (
                                before.followersCount +
                                    (if (res.isFollowing) 1 else 0) - (if (before.isFollowing) 1 else 0)
                                ).coerceAtLeast(0),
                        )
                    }
                }
                .onFailure {
                    _ui.update {
                        it.copy(
                            isFollowing = before.isFollowing,
                            followRequested = before.followRequested,
                            followersCount = before.followersCount,
                        )
                    }
                }
            _ui.update { it.copy(followPending = false) }
        }
    }

    /**
     * Find-or-create the DM thread with this profile. The backend rejects with
     * 403 + exact user-facing copy when the recipient's privacy rules don't
     * allow it (blocked / followers-only / following-only) — hand that straight
     * to [onError] so the screen can surface it instead of failing silently.
     */
    suspend fun openConversation(onError: (String) -> Unit = {}): String? {
        val user = _ui.value.user ?: return null
        return try {
            messageRepository.findOrCreate(user.id)
        } catch (e: ApiError) {
            onError(e.message ?: "Couldn't open conversation")
            null
        } catch (_: Exception) {
            onError("Couldn't open conversation")
            null
        }
    }

    /**
     * Block the profile's owner. Blocking is mutual for visibility: neither
     * account sees the other's content, and messaging is refused.
     */
    fun blockUser(onResult: (String) -> Unit) {
        val target = _ui.value.user ?: return
        // Optimistic: the profile flips to its blocked state INSTANTLY.
        _ui.update { st -> st.copy(user = st.user?.copy(blockedByMe = true)) }
        viewModelScope.launch {
            runCatching { blockRepository.block(target.id) }
                .onSuccess { onResult("Blocked @${target.username}") }
                .onFailure {
                    _ui.update { st -> st.copy(user = st.user?.copy(blockedByMe = false)) }
                    onResult((it as? ApiError)?.message ?: "Couldn't block this account.")
                }
        }
    }

    /** Undo a block — same instant optimistic flip, reverted on failure. */
    fun unblockUser(onResult: (String) -> Unit) {
        val target = _ui.value.user ?: return
        _ui.update { st -> st.copy(user = st.user?.copy(blockedByMe = false)) }
        viewModelScope.launch {
            runCatching { blockRepository.unblock(target.id) }
                .onSuccess { onResult("Unblocked @${target.username}") }
                .onFailure {
                    _ui.update { st -> st.copy(user = st.user?.copy(blockedByMe = true)) }
                    onResult((it as? ApiError)?.message ?: "Couldn't unblock this account.")
                }
        }
    }
}
