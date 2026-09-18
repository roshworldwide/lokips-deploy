package com.lokips.android.ui.feature.profile

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.Club
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.Tool
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.BlockRepository
import com.lokips.android.data.repository.ClubRepository
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.MessageRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.ToolRepository
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.store.AuthPhase
import com.lokips.android.store.FeedStore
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

enum class ProfileTab { POSTS, PROJECTS, REPOSTS, CLUBS, ABOUT }

@HiltViewModel
class ProfileViewModel @Inject constructor(
    val feedStore: FeedStore,
    private val userRepository: UserRepository,
    private val postRepository: PostRepository,
    private val toolRepository: ToolRepository,
    private val clubRepository: ClubRepository,
    private val followRepository: FollowRepository,
    private val messageRepository: MessageRepository,
    private val blockRepository: BlockRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val user: User? = null,
        val isLoadingProfile: Boolean = true,
        val notFound: Boolean = false,
        val loadError: String? = null,
        val postIds: List<String> = emptyList(),
        val postsCursor: String? = null,
        val postsHasMore: Boolean = true,
        val isLoadingPosts: Boolean = false,
        val repostIds: List<String> = emptyList(),
        val loadedReposts: Boolean = false,
        val projects: List<Tool> = emptyList(),
        val loadedProjects: Boolean = false,
        val clubs: List<Club> = emptyList(),
        val loadedClubs: Boolean = false,
        val isFollowing: Boolean = false,
        val followersCount: Int = 0,
        val followPending: Boolean = false,
        val isVerifying: Boolean = false,
        val tab: ProfileTab = ProfileTab.POSTS,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    val currentUserId: String? get() = sessionManager.user?.id

    val posts: StateFlow<List<Post>> =
        combine(feedStore.postsById, _ui) { byId, ui -> ui.postIds.distinct().mapNotNull { byId[it] } }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val reposts: StateFlow<List<Post>> =
        combine(feedStore.postsById, _ui) { byId, ui -> ui.repostIds.distinct().mapNotNull { byId[it] } }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    private var loadedUsername: String? = null

    private var loadJob: kotlinx.coroutines.Job? = null

    private var postsJob: kotlinx.coroutines.Job? = null

    init {
        viewModelScope.launch {
            sessionManager.phase.collect { phase ->
                val me = (phase as? AuthPhase.SignedIn)?.user ?: return@collect
                _ui.update { st ->
                    if (st.user != null && st.user.id == me.id) st.copy(user = me) else st
                }
            }
        }
    }

    fun load(username: String) {
        if (loadedUsername == username && _ui.value.user != null) return
        loadedUsername = username
        loadJob?.cancel()
        postsJob?.cancel()
        loadJob = viewModelScope.launch {
            _ui.update {
                it.copy(
                    isLoadingProfile = true, notFound = false, loadError = null,
                    postIds = emptyList(), postsCursor = null, postsHasMore = true, isLoadingPosts = false,
                )
            }
            val user = try {
                userRepository.byUsername(username)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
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
            _ui.update {
                it.copy(
                    user = user, isLoadingProfile = false, notFound = false, loadError = null,
                    followersCount = user.followers,
                    isFollowing = sessionManager.user?.followingList?.contains(user.id) == true,
                )
            }
            if (user.hasBlockedYou) return@launch
            loadPosts(user.id, reset = true)
        }
    }

    fun retry() {
        val username = loadedUsername ?: return
        loadedUsername = null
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
        val filtered = page.items.filter { it.threadId == null || it.isThreadHead }
        feedStore.cache(filtered)
        _ui.update {
            val incoming = filtered.map { p -> p.id }
            val ids = if (reset) {
                incoming.distinct()
            } else {
                val existing = it.postIds.toSet()
                it.postIds + incoming.filter { id -> id !in existing }.distinct()
            }
            it.copy(postIds = ids, postsCursor = page.nextCursor, postsHasMore = page.nextCursor != null, isLoadingPosts = false)
        }
    }

    fun loadMorePosts() {
        val s = _ui.value
        val userId = s.user?.id ?: return
        if (!s.postsHasMore || s.postsCursor == null || s.isLoadingPosts) return
        if (postsJob?.isActive == true) return
        postsJob = viewModelScope.launch { loadPosts(userId, reset = false) }
    }

    fun selectTab(tab: ProfileTab) {
        _ui.update { it.copy(tab = tab) }
        val userId = _ui.value.user?.id ?: return
        when (tab) {
            ProfileTab.PROJECTS -> loadProjects(userId)
            ProfileTab.REPOSTS -> loadReposts(userId)
            ProfileTab.CLUBS -> loadClubs(userId)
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

    private fun loadClubs(userId: String) {
        if (_ui.value.loadedClubs) return
        _ui.update { it.copy(loadedClubs = true) }
        viewModelScope.launch {
            val fetched = runCatching { clubRepository.clubsByMember(userId) }.getOrDefault(emptyList())
            _ui.update { it.copy(clubs = fetched) }
        }
    }

    fun toggleFollow() {
        val user = _ui.value.user ?: return
        if (_ui.value.followPending) return
        val next = !_ui.value.isFollowing
        _ui.update { it.copy(isFollowing = next, followersCount = it.followersCount + if (next) 1 else -1, followPending = true) }
        viewModelScope.launch {
            runCatching { if (next) followRepository.follow(user.id) else followRepository.unfollow(user.id) }
                .onFailure { _ui.update { it.copy(isFollowing = !next, followersCount = it.followersCount + if (next) -1 else 1) } }
            _ui.update { it.copy(followPending = false) }
        }
    }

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

    fun verify(onResult: (String) -> Unit) {
        _ui.update { it.copy(isVerifying = true) }
        viewModelScope.launch {
            runCatching { userRepository.selfVerify() }
                .onSuccess { updated ->
                    _ui.update { it.copy(user = updated, isVerifying = false) }
                    sessionManager.refreshMe(silently = true)
                    onResult("You're verified!")
                }
                .onFailure {
                    _ui.update { it.copy(isVerifying = false) }
                    onResult((it as? ApiError)?.message ?: "The verified badge requires a paid plan.")
                }
        }
    }

    fun blockUser(onResult: (String) -> Unit) {
        val target = _ui.value.user ?: return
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
