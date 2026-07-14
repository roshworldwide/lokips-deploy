package com.lokips.android.ui.feature.profile

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.Club
import com.lokips.android.data.model.Job
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.Tool
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.ClubRepository
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.JobRepository
import com.lokips.android.data.repository.MessageRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.ToolRepository
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.store.FeedStore
import com.lokips.android.store.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

enum class ProfileTab { POSTS, PROJECTS, REPOSTS, CLUBS, WORK, ABOUT }

/** User profile — port of iOS `ProfileView` (header + Posts/Projects/Reposts/Clubs). */
@HiltViewModel
class ProfileViewModel @Inject constructor(
    val feedStore: FeedStore,
    private val userRepository: UserRepository,
    private val postRepository: PostRepository,
    private val toolRepository: ToolRepository,
    private val clubRepository: ClubRepository,
    private val jobRepository: JobRepository,
    private val followRepository: FollowRepository,
    private val messageRepository: MessageRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val user: User? = null,
        val isLoadingProfile: Boolean = true,
        val notFound: Boolean = false,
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
        val jobs: List<Job> = emptyList(),
        val loadedJobs: Boolean = false,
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
        combine(feedStore.postsById, _ui) { byId, ui -> ui.postIds.mapNotNull { byId[it] } }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val reposts: StateFlow<List<Post>> =
        combine(feedStore.postsById, _ui) { byId, ui -> ui.repostIds.mapNotNull { byId[it] } }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    private var loadedUsername: String? = null

    fun load(username: String) {
        if (loadedUsername == username && _ui.value.user != null) return
        loadedUsername = username
        viewModelScope.launch {
            _ui.update { it.copy(isLoadingProfile = true, notFound = false) }
            val user = runCatching { userRepository.byUsername(username) }.getOrNull()
            if (user == null) {
                _ui.update { it.copy(isLoadingProfile = false, notFound = true) }
                return@launch
            }
            _ui.update {
                it.copy(
                    user = user, isLoadingProfile = false,
                    followersCount = user.followers,
                    isFollowing = sessionManager.user?.followingList?.contains(user.id) == true,
                )
            }
            loadPosts(user.id, reset = true)
        }
    }

    private suspend fun loadPosts(userId: String, reset: Boolean) {
        _ui.update { it.copy(isLoadingPosts = true) }
        val cursor = if (reset) null else _ui.value.postsCursor
        val page = runCatching { postRepository.postsByUser(userId, cursor, 20) }.getOrNull()
        if (page == null) {
            _ui.update { it.copy(isLoadingPosts = false) }
            return
        }
        // Web parity: only standalone posts + thread heads appear on a profile.
        val filtered = page.items.filter { it.threadId == null || it.isThreadHead }
        feedStore.cache(filtered)
        _ui.update {
            val ids = if (reset) filtered.map { p -> p.id } else it.postIds + filtered.map { p -> p.id }
            it.copy(postIds = ids, postsCursor = page.nextCursor, postsHasMore = page.nextCursor != null, isLoadingPosts = false)
        }
    }

    fun loadMorePosts() {
        val s = _ui.value
        val userId = s.user?.id ?: return
        if (!s.postsHasMore || s.postsCursor == null || s.isLoadingPosts) return
        viewModelScope.launch { loadPosts(userId, reset = false) }
    }

    fun selectTab(tab: ProfileTab) {
        _ui.update { it.copy(tab = tab) }
        val userId = _ui.value.user?.id ?: return
        when (tab) {
            ProfileTab.PROJECTS -> loadProjects(userId)
            ProfileTab.REPOSTS -> loadReposts(userId)
            ProfileTab.CLUBS -> loadClubs(userId)
            ProfileTab.WORK -> loadJobs(userId)
            ProfileTab.POSTS, ProfileTab.ABOUT -> Unit
        }
    }

    private fun loadJobs(userId: String) {
        if (_ui.value.loadedJobs) return
        _ui.update { it.copy(loadedJobs = true) }
        viewModelScope.launch {
            // Hot jobs first, then most recent (matches web ordering).
            val fetched = runCatching { jobRepository.list(publisherId = userId) }.getOrDefault(emptyList())
                .sortedWith(compareByDescending<Job> { it.isHot }.thenByDescending { it.createdAt })
            _ui.update { it.copy(jobs = fetched) }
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

    suspend fun openConversation(): String? =
        _ui.value.user?.let { runCatching { messageRepository.findOrCreate(it.id) }.getOrNull() }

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
}
