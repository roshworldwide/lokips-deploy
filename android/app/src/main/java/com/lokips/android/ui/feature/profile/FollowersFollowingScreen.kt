package com.lokips.android.ui.feature.profile

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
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
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

enum class FollowTab { FOLLOWERS, FOLLOWING }

@HiltViewModel
class FollowersFollowingViewModel @Inject constructor(
    private val followRepository: FollowRepository,
) : ViewModel() {
    private val _followers = MutableStateFlow<List<User>>(emptyList())
    val followers: StateFlow<List<User>> = _followers.asStateFlow()
    private val _following = MutableStateFlow<List<User>>(emptyList())
    val following: StateFlow<List<User>> = _following.asStateFlow()
    private val _loading = MutableStateFlow(false)
    val loading: StateFlow<Boolean> = _loading.asStateFlow()
    private var loaded = false

    fun load(userId: String) {
        if (loaded) return
        loaded = true
        viewModelScope.launch {
            _loading.value = true
            val f = async { runCatching { followRepository.followers(userId) }.getOrDefault(emptyList()) }
            val g = async { runCatching { followRepository.following(userId) }.getOrDefault(emptyList()) }
            _followers.value = f.await()
            _following.value = g.await()
            _loading.value = false
        }
    }
}

/** Tabbed followers/following list — port of iOS `FollowersFollowingView`. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FollowersFollowingScreen(
    userId: String,
    initialTab: FollowTab,
    onBack: () -> Unit,
    onOpenProfile: (String) -> Unit,
    viewModel: FollowersFollowingViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    LaunchedEffect(userId) { viewModel.load(userId) }
    var tab by remember { mutableStateOf(initialTab) }
    val followers by viewModel.followers.collectAsStateWithLifecycle()
    val following by viewModel.following.collectAsStateWithLifecycle()
    val loading by viewModel.loading.collectAsStateWithLifecycle()
    val users = if (tab == FollowTab.FOLLOWERS) followers else following

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = {},
            navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) } },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
            SegmentedButton(selected = tab == FollowTab.FOLLOWERS, onClick = { tab = FollowTab.FOLLOWERS }, shape = SegmentedButtonDefaults.itemShape(0, 2)) { Text("Followers") }
            SegmentedButton(selected = tab == FollowTab.FOLLOWING, onClick = { tab = FollowTab.FOLLOWING }, shape = SegmentedButtonDefaults.itemShape(1, 2)) { Text("Following") }
        }
        when {
            loading && users.isEmpty() -> Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator(color = colors.blue) }
            users.isEmpty() -> EmptyStateView(
                icon = Icons.Outlined.People,
                title = if (tab == FollowTab.FOLLOWERS) "No followers yet" else "Not following anyone",
                modifier = Modifier.padding(top = 40.dp),
            )
            else -> LazyColumn(Modifier.fillMaxSize()) {
                items(users, key = { it.id }) { user ->
                    UserRow(user.name, user.username, user.avatar, onClick = { onOpenProfile(user.username) })
                }
            }
        }
    }
}
