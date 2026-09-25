package com.lokips.android.ui.feature.profile

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.outlined.People
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.BotBadge
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

enum class FollowTab { FOLLOWERS, FOLLOWING, REQUESTS }

@HiltViewModel
class FollowersFollowingViewModel @Inject constructor(
    private val followRepository: FollowRepository,
    private val userRepository: UserRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val loading: Boolean = true,
        val notFound: Boolean = false,
        val profileUser: User? = null,
        val followers: List<User> = emptyList(),
        val following: List<User> = emptyList(),
        val pendingRequests: List<User> = emptyList(),
        /** Per-request in-flight guard (keyed by requester id). */
        val busy: Set<String> = emptySet(),
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private val currentUserId: String? get() = sessionManager.user?.id
    private val followingList: List<String> get() = sessionManager.user?.followingList ?: emptyList()

    fun isOwnProfile(u: User?): Boolean = u != null && u.id == currentUserId
    fun showRequestsTab(): Boolean {
        val u = _ui.value.profileUser ?: return false
        return isOwnProfile(u) && (u.isPrivate == true || _ui.value.pendingRequests.isNotEmpty())
    }

    /** Followers/following lists are hidden on a private account unless owner or follower. */
    fun canSeeLists(): Boolean {
        val u = _ui.value.profileUser ?: return false
        val isPrivate = u.isPrivate == true
        return !isPrivate || isOwnProfile(u) || followingList.contains(u.id)
    }

    private var loadedFor: String? = null

    fun load(username: String) {
        if (loadedFor == username) return
        loadedFor = username
        viewModelScope.launch {
            _ui.update { it.copy(loading = true, notFound = false) }
            val owner = runCatching { userRepository.byUsername(username) }.getOrNull()
            if (owner == null) {
                _ui.update { it.copy(loading = false, notFound = true) }
                return@launch
            }
            _ui.update { it.copy(profileUser = owner) }
            val ownProfile = isOwnProfile(owner)
            val isPrivate = owner.isPrivate == true
            val allowed = !isPrivate || ownProfile || followingList.contains(owner.id)
            if (allowed) {
                val f = async { runCatching { followRepository.followers(owner.id) }.getOrDefault(emptyList()) }
                val g = async { runCatching { followRepository.following(owner.id) }.getOrDefault(emptyList()) }
                _ui.update { it.copy(followers = f.await(), following = g.await()) }
            }
            if (ownProfile && isPrivate) {
                val reqs = runCatching { followRepository.pendingRequests() }.getOrDefault(emptyList())
                _ui.update { it.copy(pendingRequests = reqs) }
            }
            _ui.update { it.copy(loading = false) }
        }
    }

    fun accept(requester: User) {
        if (_ui.value.busy.contains(requester.id)) return
        _ui.update { it.copy(busy = it.busy + requester.id) }
        viewModelScope.launch {
            runCatching { followRepository.acceptRequest(requester.id) }
                .onSuccess {
                    _ui.update { it.copy(pendingRequests = it.pendingRequests.filter { r -> r.id != requester.id }) }
                    // The accepted user is now a follower — refresh that list.
                    _ui.value.profileUser?.let { owner ->
                        val refreshed = runCatching { followRepository.followers(owner.id) }.getOrNull()
                        if (refreshed != null) _ui.update { it.copy(followers = refreshed) }
                    }
                }
            _ui.update { it.copy(busy = it.busy - requester.id) }
        }
    }

    /** Drop a follower from MY followers list (owner-only affordance). */
    fun removeFollower(target: User) {
        if (_ui.value.busy.contains(target.id)) return
        _ui.update { it.copy(busy = it.busy + target.id, followers = it.followers.filter { u -> u.id != target.id }) }
        viewModelScope.launch {
            runCatching { followRepository.removeFollower(target.id) }
                .onFailure {
                    // Roll the row back if the server refused.
                    _ui.update { st -> st.copy(followers = (st.followers + target).sortedBy { u -> u.name }) }
                }
            _ui.update { it.copy(busy = it.busy - target.id) }
        }
    }

    /** Stop following someone from MY following list. */
    fun unfollow(target: User) {
        if (_ui.value.busy.contains(target.id)) return
        _ui.update { it.copy(busy = it.busy + target.id, following = it.following.filter { u -> u.id != target.id }) }
        viewModelScope.launch {
            runCatching { followRepository.unfollow(target.id) }
                .onFailure {
                    _ui.update { st -> st.copy(following = (st.following + target).sortedBy { u -> u.name }) }
                }
            _ui.update { it.copy(busy = it.busy - target.id) }
        }
    }

    fun decline(requester: User) {
        if (_ui.value.busy.contains(requester.id)) return
        _ui.update { it.copy(busy = it.busy + requester.id) }
        viewModelScope.launch {
            runCatching { followRepository.declineRequest(requester.id) }
                .onSuccess {
                    _ui.update { it.copy(pendingRequests = it.pendingRequests.filter { r -> r.id != requester.id }) }
                }
            _ui.update { it.copy(busy = it.busy - requester.id) }
        }
    }
}

/** Tabbed followers/following/requests list — port of web `FollowersFollowing.tsx`. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FollowersFollowingScreen(
    username: String,
    initialTab: FollowTab,
    onBack: () -> Unit,
    onOpenProfile: (String) -> Unit,
    viewModel: FollowersFollowingViewModel = hiltViewModel(),
) {
    LaunchedEffect(username) { viewModel.load(username) }
    val ui by viewModel.ui.collectAsStateWithLifecycle()
    FollowersFollowingContent(
        ui = ui,
        showRequests = viewModel.showRequestsTab(),
        canSee = viewModel.canSeeLists(),
        initialTab = initialTab,
        onBack = onBack,
        onOpenProfile = onOpenProfile,
        onAccept = viewModel::accept,
        onDecline = viewModel::decline,
        isSelf = viewModel.isOwnProfile(ui.profileUser),
        onRemoveFollower = viewModel::removeFollower,
        onUnfollow = viewModel::unfollow,
    )
}

/** Stateless followers/following/requests body — Roborazzi-renderable with a mock [FollowersFollowingViewModel.UiState]. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun FollowersFollowingContent(
    ui: FollowersFollowingViewModel.UiState,
    showRequests: Boolean,
    canSee: Boolean,
    initialTab: FollowTab,
    onBack: () -> Unit = {},
    onOpenProfile: (String) -> Unit = {},
    onAccept: (User) -> Unit = {},
    onDecline: (User) -> Unit = {},
    /** True when these are the viewer's OWN lists (enables Remove/Unfollow). */
    isSelf: Boolean = false,
    onRemoveFollower: (User) -> Unit = {},
    onUnfollow: (User) -> Unit = {},
) {
    val colors = LokipsTheme.colors
    val owner = ui.profileUser

    var tab by remember(initialTab) { mutableStateOf(initialTab) }
    // Fall back to Followers if the Requests tab isn't available.
    val activeTab = if (tab == FollowTab.REQUESTS && !showRequests) FollowTab.FOLLOWERS else tab

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = {
                if (owner != null) {
                    Column {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(owner.name, style = LokipsType.sans(17, FontWeight.Bold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                            BotBadge(owner.badgeLabel)
                        }
                        Text("@${owner.username}", style = LokipsType.sans(13), color = colors.muted, maxLines = 1)
                    }
                }
            },
            navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) } },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )

        when {
            ui.loading && owner == null -> Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator(color = colors.blue) }
            ui.notFound || owner == null -> EmptyStateView(
                icon = Icons.Outlined.People,
                title = "User not found",
                modifier = Modifier.padding(top = 40.dp),
            )
            else -> {
                val tabCount = if (showRequests) 3 else 2
                SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
                    SegmentedButton(selected = activeTab == FollowTab.FOLLOWERS, onClick = { tab = FollowTab.FOLLOWERS }, shape = SegmentedButtonDefaults.itemShape(0, tabCount)) {
                        Text("${owner.followers} Followers", maxLines = 1)
                    }
                    SegmentedButton(selected = activeTab == FollowTab.FOLLOWING, onClick = { tab = FollowTab.FOLLOWING }, shape = SegmentedButtonDefaults.itemShape(1, tabCount)) {
                        Text("${owner.following} Following", maxLines = 1)
                    }
                    if (showRequests) {
                        val n = ui.pendingRequests.size
                        SegmentedButton(selected = activeTab == FollowTab.REQUESTS, onClick = { tab = FollowTab.REQUESTS }, shape = SegmentedButtonDefaults.itemShape(2, tabCount)) {
                            Text(if (n > 0) "Requests · $n" else "Requests", maxLines = 1)
                        }
                    }
                }

                when (activeTab) {
                    FollowTab.FOLLOWERS -> when {
                        !canSee -> PrivateGate(owner.username)
                        ui.loading && ui.followers.isEmpty() -> Loader(colors.blue)
                        ui.followers.isEmpty() -> EmptyStateView(
                            icon = Icons.Outlined.People,
                            title = "No followers",
                            message = "When someone follows this account, they'll show up here.",
                            modifier = Modifier.padding(top = 40.dp),
                        )
                        else -> UserList(
                            ui.followers, onOpenProfile,
                            // On your OWN list you can drop a follower.
                            actionLabel = if (isSelf) "Remove" else null,
                            busy = ui.busy,
                            onAction = onRemoveFollower,
                        )
                    }
                    FollowTab.FOLLOWING -> when {
                        !canSee -> PrivateGate(owner.username)
                        ui.loading && ui.following.isEmpty() -> Loader(colors.blue)
                        ui.following.isEmpty() -> EmptyStateView(
                            icon = Icons.Outlined.People,
                            title = "Not following anyone",
                            message = "When this account follows someone, they'll show up here.",
                            modifier = Modifier.padding(top = 40.dp),
                        )
                        else -> UserList(
                            ui.following, onOpenProfile,
                            actionLabel = if (isSelf) "Unfollow" else null,
                            busy = ui.busy,
                            onAction = onUnfollow,
                        )
                    }
                    FollowTab.REQUESTS -> {
                        if (ui.pendingRequests.isEmpty()) {
                            EmptyStateView(
                                icon = Icons.Outlined.People,
                                title = "No pending requests",
                                message = "When someone asks to follow you, they'll show up here.",
                                modifier = Modifier.padding(top = 40.dp),
                            )
                        } else {
                            LazyColumn(Modifier.fillMaxSize()) {
                                items(ui.pendingRequests, key = { it.id }) { req ->
                                    UserRow(
                                        name = req.name, username = req.username, avatar = req.avatar,
                                        isVerified = req.isVerified, bio = req.bio, botLabel = req.badgeLabel,
                                        onClick = { onOpenProfile(req.username) },
                                        trailing = {
                                            RequestActions(
                                                busy = ui.busy.contains(req.id),
                                                onAccept = { onAccept(req) },
                                                onDecline = { onDecline(req) },
                                            )
                                        },
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun UserList(
    users: List<User>,
    onOpenProfile: (String) -> Unit,
    /** Label for the inline action ("Remove" / "Unfollow"); null = no action. */
    actionLabel: String? = null,
    busy: Set<String> = emptySet(),
    onAction: (User) -> Unit = {},
) {
    val colors = LokipsTheme.colors
    LazyColumn(Modifier.fillMaxSize()) {
        items(users, key = { it.id }) { user ->
            UserRow(
                name = user.name, username = user.username, avatar = user.avatar,
                isVerified = user.isVerified, bio = user.bio, botLabel = user.badgeLabel,
                onClick = { onOpenProfile(user.username) },
                trailing = actionLabel?.let {
                    {
                        val isBusy = user.id in busy
                        Text(
                            it,
                            style = LokipsType.sans(13, FontWeight.SemiBold),
                            color = if (isBusy) colors.muted else colors.ink,
                            modifier = Modifier
                                .clip(RoundedCornerShape(50))
                                .border(1.dp, colors.border, RoundedCornerShape(50))
                                .clickable(enabled = !isBusy) { onAction(user) }
                                .padding(horizontal = 14.dp, vertical = 6.dp),
                        )
                    }
                },
            )
        }
    }
}

@Composable
private fun Loader(color: Color) {
    Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator(color = color) }
}

@Composable
private fun PrivateGate(username: String) {
    val colors = LokipsTheme.colors
    Column(
        Modifier.fillMaxWidth().padding(vertical = 64.dp, horizontal = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(Icons.Filled.Lock, null, tint = colors.muted, modifier = Modifier.size(44.dp))
        Text("This account is private", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink)
        Text("Follow @$username to see their followers and following.", style = LokipsType.sans(14), color = colors.muted)
    }
}

@Composable
private fun RequestActions(busy: Boolean, onAccept: () -> Unit, onDecline: () -> Unit) {
    val colors = LokipsTheme.colors
    val alpha = if (busy) 0.5f else 1f
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = onAccept, enabled = !busy, modifier = Modifier.size(36.dp).clip(CircleShape).background(colors.blue.copy(alpha = alpha))) {
            Icon(Icons.Filled.Check, "Accept and follow back", tint = Color.White, modifier = Modifier.size(20.dp))
        }
        IconButton(onClick = onDecline, enabled = !busy, modifier = Modifier.size(36.dp).clip(CircleShape).background(colors.hover.copy(alpha = alpha))) {
            Icon(Icons.Filled.Close, "Decline", tint = colors.ink, modifier = Modifier.size(20.dp))
        }
    }
}
