package com.lokips.android.ui.feature.profile

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.outlined.RemoveRedEye
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.ProfileVisit
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class ProfileViewsViewModel @Inject constructor(
    private val userRepository: UserRepository,
) : ViewModel() {
    private val _views = MutableStateFlow<List<ProfileVisit>>(emptyList())
    val views: StateFlow<List<ProfileVisit>> = _views.asStateFlow()
    private val _loading = MutableStateFlow(false)
    val loading: StateFlow<Boolean> = _loading.asStateFlow()
    private var loaded = false

    fun load(userId: String) {
        if (loaded) return
        loaded = true
        viewModelScope.launch {
            _loading.value = true
            _views.value = runCatching { userRepository.profileViews(userId) }.getOrDefault(emptyList())
            _loading.value = false
        }
    }
}

/** Recent profile visitors — port of iOS `ProfileViewsView`. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileViewsScreen(
    userId: String,
    onBack: () -> Unit,
    onOpenProfile: (String) -> Unit,
    viewModel: ProfileViewsViewModel = hiltViewModel(),
) {
    LaunchedEffect(userId) { viewModel.load(userId) }
    val views by viewModel.views.collectAsStateWithLifecycle()
    val loading by viewModel.loading.collectAsStateWithLifecycle()
    ProfileViewsContent(views = views, loading = loading, onBack = onBack, onOpenProfile = onOpenProfile)
}

/** Stateless profile-views body — Roborazzi-renderable with mock visits. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ProfileViewsContent(
    views: List<ProfileVisit>,
    loading: Boolean,
    onBack: () -> Unit = {},
    onOpenProfile: (String) -> Unit = {},
) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Profile views", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) } },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)
        when {
            loading && views.isEmpty() -> Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator(color = colors.blue) }
            views.none { it.viewer != null } -> EmptyStateView(
                icon = Icons.Outlined.RemoveRedEye,
                title = "No profile views yet",
                message = "People who view your profile will show up here.",
                modifier = Modifier.padding(top = 50.dp),
            )
            else -> LazyColumn(Modifier.fillMaxSize()) {
                items(views.filter { it.viewer != null }, key = { it.viewer!!.id + it.ts }) { visit ->
                    val viewer = visit.viewer!!
                    UserRow(
                        name = viewer.name, username = viewer.username, avatar = viewer.avatar,
                        isVerified = viewer.isVerified, tier = viewer.subscriptionTier,
                        onClick = { onOpenProfile(viewer.username) },
                        trailing = { Text(RelativeTime.short(visit.ts), style = LokipsType.sans(13), color = colors.muted) },
                    )
                }
            }
        }
    }
}
