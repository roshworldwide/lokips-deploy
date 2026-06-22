package com.lokips.android.ui.feature.feed

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Tag
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.foundation.layout.Column
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.PostCardSkeleton
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/** Posts filtered by hashtag — port of iOS `HashtagFeedView`. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HashtagFeedScreen(
    tag: String,
    onBack: () -> Unit,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    viewModel: HashtagFeedViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    LaunchedEffect(tag) { viewModel.load(tag) }
    val posts by viewModel.posts.collectAsStateWithLifecycle()
    val isLoading by viewModel.isLoading.collectAsStateWithLifecycle()

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("#$tag", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink)
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        PullToRefreshBox(
            isRefreshing = isLoading && posts.isNotEmpty(),
            onRefresh = { viewModel.load(tag, force = true) },
            modifier = Modifier.fillMaxSize(),
        ) {
            LazyColumn(Modifier.fillMaxSize()) {
                when {
                    isLoading && posts.isEmpty() -> items(4) {
                        PostCardSkeleton()
                        HorizontalDivider(color = colors.border)
                    }
                    posts.isEmpty() -> item {
                        EmptyStateView(
                            icon = Icons.Filled.Tag,
                            title = "No posts for #$tag",
                            message = "Be the first to use this hashtag.",
                            modifier = Modifier.padding(top = 40.dp),
                        )
                    }
                    else -> items(posts, key = { it.id }) { post ->
                        PostCardView(
                            post = post,
                            onOpenDetail = { onOpenPost(it.id) },
                            onOpenProfile = onOpenProfile,
                            onOpenHashtag = onOpenHashtag,
                        )
                    }
                }
            }
        }
    }
}
