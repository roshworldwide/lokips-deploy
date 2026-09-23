package com.lokips.android.ui.feature.feed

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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.outlined.Schedule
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.Post
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class ScheduledPostsViewModel @Inject constructor(
    private val postRepository: PostRepository,
) : ViewModel() {

    data class UiState(
        val posts: List<Post> = emptyList(),
        val isLoading: Boolean = false,
        val error: String? = null,
        val cancellingId: String? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = it.posts.isEmpty(), error = null) }
            runCatching { postRepository.scheduledPosts(cursor = null) }
                .onSuccess { page -> _ui.update { it.copy(posts = page.items, isLoading = false, error = null) } }
                .onFailure { e -> _ui.update { it.copy(isLoading = false, error = e.message ?: "Failed to load scheduled posts") } }
        }
    }

    /** Cancel a queued post before it publishes — DELETE /posts/:id, same endpoint a live post uses. */
    fun cancel(id: String, onDone: (Boolean) -> Unit) {
        viewModelScope.launch {
            _ui.update { it.copy(cancellingId = id) }
            val ok = runCatching { postRepository.delete(id) }.isSuccess
            if (ok) _ui.update { it.copy(posts = it.posts.filterNot { p -> p.id == id }, cancellingId = null) }
            else _ui.update { it.copy(cancellingId = null) }
            onDone(ok)
        }
    }
}

/**
 * The signed-in user's queued (not-yet-published) posts — reached from the nav
 * drawer. Exists so scheduling a post has a lasting confirmation instead of just
 * the one-time "Scheduled for ..." toast: composing a post correctly keeps a
 * queued post out of every feed until it's due (see [ComposePostViewModel]), which
 * without this screen reads as the post having vanished. Publishing it AT the
 * scheduled time is a backend job this screen doesn't control — this is a way to
 * verify what's queued and cancel it, not a way to force it live early.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ScheduledPostsScreen(
    onBack: () -> Unit,
    vm: ScheduledPostsViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val ui by vm.ui.collectAsStateWithLifecycle()

    LaunchedEffect(Unit) { vm.load() }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = {
                Column {
                    Text("Scheduled Posts", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink)
                    Text("Queued posts not published yet", style = LokipsType.sans(12), color = colors.muted)
                }
            },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        when {
            ui.isLoading && ui.posts.isEmpty() -> Box(Modifier.fillMaxSize().padding(40.dp), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }
            ui.error != null && ui.posts.isEmpty() -> Box(Modifier.fillMaxSize().padding(40.dp), Alignment.Center) {
                Text(ui.error ?: "Failed to load", style = LokipsType.sans(14), color = colors.error)
            }
            ui.posts.isEmpty() -> EmptyStateView(
                icon = Icons.Outlined.Schedule,
                title = "No scheduled posts",
                message = "Posts you schedule for later will appear here until they publish.",
            )
            else -> LazyColumn(Modifier.fillMaxSize()) {
                items(ui.posts, key = { it.id }) { post ->
                    ScheduledPostRow(
                        post = post,
                        isCancelling = ui.cancellingId == post.id,
                        onCancel = {
                            vm.cancel(post.id) { ok ->
                                toast.show(if (ok) "Scheduled post cancelled" else "Couldn't cancel. Try again.")
                            }
                        },
                    )
                    HorizontalDivider(color = colors.border)
                }
            }
        }
    }
}

@Composable
private fun ScheduledPostRow(post: Post, isCancelling: Boolean, onCancel: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            post.content.ifBlank { "(Media post)" },
            style = LokipsType.sans(15),
            color = colors.ink,
            maxLines = 4,
            overflow = TextOverflow.Ellipsis,
        )
        post.scheduledAt?.let { at ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Icon(Icons.Outlined.Schedule, null, tint = colors.blue, modifier = Modifier.size(14.dp))
                Text("Scheduled for ${formatScheduledAt(at)}", style = LokipsType.sans(12, FontWeight.Medium), color = colors.blue)
            }
        }
        Text(
            if (isCancelling) "Cancelling..." else "Cancel",
            style = LokipsType.sans(13, FontWeight.SemiBold),
            color = colors.error,
            modifier = Modifier
                .clip(LokipsShapes.pill)
                .border(1.dp, colors.error.copy(alpha = 0.4f), LokipsShapes.pill)
                .clickable(enabled = !isCancelling) { onCancel() }
                .padding(horizontal = 14.dp, vertical = 6.dp),
        )
    }
}
