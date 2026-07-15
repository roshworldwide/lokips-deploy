package com.lokips.android.ui.feature.feed

import android.content.Intent
import androidx.compose.foundation.background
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.Comment
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.Repeat
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.RemoveRedEye
import androidx.compose.material.icons.outlined.Share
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.Reply
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.HashtagText
import com.lokips.android.ui.components.SubscriptionBadge
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/** Full post + threaded replies — port of iOS `PostDetailView` / web `SinglePostPage`. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PostDetailScreen(
    postId: String,
    onBack: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    viewModel: PostDetailViewModel = hiltViewModel(),
) {
    LaunchedEffect(postId) { viewModel.load(postId) }
    val post by viewModel.post.collectAsStateWithLifecycle()
    val ui by viewModel.ui.collectAsStateWithLifecycle()

    PostDetailContent(
        post = post,
        ui = ui,
        onBack = onBack,
        onOpenProfile = onOpenProfile,
        onOpenHashtag = onOpenHashtag,
        onRetry = viewModel::retry,
        onRetryReplies = viewModel::retryReplies,
        onLoadMoreReplies = viewModel::loadMoreReplies,
        onSubmitReply = { viewModel.submitReply(it) },
        onSubmitNestedReply = { text, parentId -> viewModel.submitReply(text, parentReplyId = parentId) },
        onToggleReplyLike = viewModel::toggleReplyLike,
        onToggleReplyRepost = viewModel::toggleReplyRepost,
        onToggleReplySave = viewModel::toggleReplySave,
        onDeleteReply = viewModel::deleteReply,
    )
}

/** Stateless body of [PostDetailScreen] — full post + threaded replies + composer. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PostDetailContent(
    post: Post?,
    ui: PostDetailViewModel.UiState,
    onBack: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onRetry: () -> Unit,
    onRetryReplies: () -> Unit,
    onLoadMoreReplies: () -> Unit,
    onSubmitReply: (String) -> Unit,
    onSubmitNestedReply: (String, String) -> Unit,
    onToggleReplyLike: (String) -> Unit,
    onToggleReplyRepost: (String) -> Unit,
    onToggleReplySave: (String) -> Unit,
    onDeleteReply: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    val currentUserId = LocalCurrentUser.current?.id

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Post", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink)
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        val p = post
        when {
            p != null -> {
                val flat = remember(ui.replies) { flattenTree(Reply.tree(ui.replies)) }
                LazyColumn(Modifier.weight(1f).fillMaxWidth()) {
                    item { PostHeader(p, onOpenProfile, onOpenHashtag) }
                    when {
                        ui.isLoadingReplies && ui.replies.isEmpty() -> item {
                            Box(Modifier.fillMaxWidth().padding(20.dp), Alignment.Center) {
                                CircularProgressIndicator(color = colors.blue)
                            }
                        }
                        ui.repliesError != null && ui.replies.isEmpty() -> item {
                            FeedErrorView(
                                message = ui.repliesError!!,
                                onRetry = onRetryReplies,
                                modifier = Modifier.padding(16.dp),
                            )
                        }
                        ui.replies.isEmpty() -> item {
                            EmptyStateView(
                                icon = Icons.AutoMirrored.Outlined.Comment,
                                title = "Be the first to reply.",
                            )
                        }
                        else -> {
                            items(flat, key = { it.first.id }) { (reply, depth) ->
                                ReplyRow(
                                    reply = reply,
                                    depth = depth,
                                    isPending = reply.id in ui.pendingReplyIds,
                                    isFailed = reply.id in ui.failedReplyIds,
                                    isAuthor = reply.userId == p.userId,
                                    canDelete = currentUserId != null &&
                                        (currentUserId == reply.userId || currentUserId == p.userId),
                                    onOpenProfile = onOpenProfile,
                                    onOpenHashtag = onOpenHashtag,
                                    onLike = { onToggleReplyLike(reply.id) },
                                    onRepost = { onToggleReplyRepost(reply.id) },
                                    onSave = { onToggleReplySave(reply.id) },
                                    onDelete = { onDeleteReply(reply.id) },
                                    onSubmitNested = { onSubmitNestedReply(it, reply.id) },
                                )
                            }
                            if (ui.hasMoreReplies) {
                                item {
                                    LoadMoreRepliesRow(
                                        isLoading = ui.isLoadingMoreReplies,
                                        onClick = onLoadMoreReplies,
                                    )
                                }
                            }
                        }
                    }
                }

                ReplyComposer(
                    isSubmitting = ui.isSubmitting,
                    onSubmit = onSubmitReply,
                )
            }

            ui.notFound -> Box(Modifier.weight(1f).fillMaxWidth().padding(24.dp), Alignment.Center) {
                Text(
                    "This post doesn't exist or has been deleted.",
                    style = LokipsType.sans(15),
                    color = colors.muted,
                )
            }

            ui.loadError != null -> Box(Modifier.weight(1f).fillMaxWidth(), Alignment.Center) {
                FeedErrorView(
                    message = ui.loadError!!,
                    onRetry = onRetry,
                    modifier = Modifier.padding(16.dp),
                )
            }

            else -> Box(Modifier.weight(1f).fillMaxWidth(), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }
        }
    }
}

/** Retry card — port of web `FeedErrorState` (AlertTriangle + message + "Tap to retry"). */
@Composable
private fun FeedErrorView(message: String, onRetry: () -> Unit, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(colors.error.copy(alpha = 0.1f))
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(Icons.Filled.Warning, null, tint = colors.error, modifier = Modifier.size(26.dp))
        Text(message, style = LokipsType.sans(14), color = colors.error)
        Text(
            "Tap to retry",
            style = LokipsType.sans(14, FontWeight.Medium),
            color = colors.onBrand,
            modifier = Modifier
                .clip(RoundedCornerShape(50))
                .background(colors.error)
                .clickable { onRetry() }
                .padding(horizontal = 18.dp, vertical = 9.dp),
        )
    }
}

@Composable
private fun LoadMoreRepliesRow(isLoading: Boolean, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxWidth().padding(vertical = 12.dp), Alignment.Center) {
        if (isLoading) {
            CircularProgressIndicator(color = colors.blue, modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
        } else {
            Text(
                "Load more replies",
                style = LokipsType.sans(14, FontWeight.SemiBold),
                color = colors.ink,
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(colors.hover)
                    .clickable { onClick() }
                    .padding(horizontal = 20.dp, vertical = 9.dp),
            )
        }
    }
}

@Composable
private fun PostHeader(post: Post, onOpenProfile: (String) -> Unit, onOpenHashtag: (String) -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(
            modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp),
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            UserAvatar(post.authorName, post.authorAvatar, size = 48.dp)
            Column {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(post.authorName, style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink, maxLines = 1)
                    SubscriptionBadge(post.authorSubscriptionTier, size = 16.dp)
                }
                Text("@${post.authorHandle}", style = LokipsType.sans(14), color = colors.muted)
            }
        }

        HashtagText(
            content = post.content,
            fontSize = 16,
            onHashtag = onOpenHashtag,
            onMention = onOpenProfile,
            modifier = Modifier.padding(horizontal = 16.dp),
        )

        if (post.media.isNotEmpty()) {
            PostMediaGallery(post.media, isVideo = post.mediaType == com.lokips.android.data.model.PostMediaType.VIDEO)
        }

        // Timestamp + views
        Row(
            modifier = Modifier.padding(horizontal = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text(RelativeTime.fullDateTime(post.createdAt), style = LokipsType.sans(14), color = colors.muted)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Icon(Icons.Outlined.RemoveRedEye, null, tint = colors.muted, modifier = Modifier.size(16.dp))
                Text("${CompactNumber.format(post.impressions)} views", style = LokipsType.sans(14), color = colors.muted)
            }
        }

        Row(
            modifier = Modifier
                .padding(horizontal = 16.dp)
                .clip(RoundedCornerShape(50))
                .background(colors.success.copy(alpha = 0.1f))
                .padding(horizontal = 10.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(Icons.Filled.Public, null, tint = colors.success, modifier = Modifier.size(15.dp))
            Text(replyAudienceLabel(post.replySettings.permission), style = LokipsType.sans(13, FontWeight.Medium), color = colors.success)
        }

        HorizontalDivider(color = colors.border, modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp))

        // Engagement stats — order matches web: Reposts, Likes, Comments.
        Row(
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(24.dp),
        ) {
            Stat("Reposts", post.reposts)
            Stat("Likes", post.likes)
            Stat("Comments", post.comments)
        }

        HorizontalDivider(color = colors.border)
        PostActionsBar(post, showImpressions = false, modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp))
        HorizontalDivider(color = colors.border)
    }
}

@Composable
private fun Stat(label: String, value: Int) {
    val colors = LokipsTheme.colors
    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(CompactNumber.format(value), style = LokipsType.sans(14, FontWeight.Bold), color = colors.ink)
        Text(label, style = LokipsType.sans(14), color = colors.muted)
    }
}

@Composable
private fun ReplyRow(
    reply: Reply,
    depth: Int,
    isPending: Boolean,
    isFailed: Boolean,
    isAuthor: Boolean,
    canDelete: Boolean,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onLike: () -> Unit,
    onRepost: () -> Unit,
    onSave: () -> Unit,
    onDelete: () -> Unit,
    onSubmitNested: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    val context = LocalContext.current
    val indent = 16.dp + (depth * 32).dp
    var showReplyBox by remember(reply.id) { mutableStateOf(false) }
    var nestedText by remember(reply.id) { mutableStateOf("") }
    val canReplyHere = !isPending && !isFailed && depth < 4

    Column {
        Row(
            modifier = Modifier.padding(start = indent, end = 16.dp).padding(vertical = 12.dp),
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            UserAvatar(reply.authorName, reply.authorAvatar, size = 36.dp)
            Column(verticalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(reply.authorName, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink, maxLines = 1)
                    if (isAuthor) {
                        Text(
                            "Author",
                            style = LokipsType.sans(10, FontWeight.SemiBold),
                            color = colors.muted,
                            modifier = Modifier
                                .clip(RoundedCornerShape(4.dp))
                                .background(colors.hover)
                                .padding(horizontal = 6.dp, vertical = 0.dp),
                        )
                    }
                    Text("@${reply.authorHandle}", style = LokipsType.sans(12), color = colors.muted, maxLines = 1)
                    Text("·", color = colors.muted)
                    Text(RelativeTime.short(reply.createdAt), style = LokipsType.sans(12), color = colors.muted)
                    if (isPending) {
                        Text("· sending…", style = LokipsType.sans(12), color = colors.muted)
                    }
                    if (isFailed) {
                        Text("· failed", style = LokipsType.sans(12), color = colors.error)
                    }
                }
                HashtagText(content = reply.content, fontSize = 14, onHashtag = onOpenHashtag, onMention = onOpenProfile)

                // Full first-class post action bar for every reply — mirrors the
                // post's own PostActionsBar (web UniversalPostActions): comment ·
                // repost · like · share · save · (delete). Compact icons + counts.
                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = 6.dp, end = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    // Comment / reply — toggles the inline nested reply box.
                    // (Reply has no reply-count field, so it renders icon-only.)
                    ReplyAction(
                        icon = Icons.AutoMirrored.Outlined.Comment,
                        count = null,
                        tint = colors.muted,
                        contentDescription = "Reply",
                        enabled = canReplyHere,
                        onClick = { showReplyBox = !showReplyBox },
                    )
                    // Repost — backend-backed (POST /replies/:id/repost).
                    ReplyAction(
                        icon = Icons.Filled.Repeat,
                        count = reply.reposts,
                        tint = if (reply.isReposted) colors.success else colors.muted,
                        contentDescription = "Repost",
                        enabled = !isPending,
                        onClick = onRepost,
                    )
                    // Like — backend-backed (POST /replies/:id/like).
                    ReplyAction(
                        icon = if (reply.isLiked) Icons.Filled.Favorite else Icons.Outlined.FavoriteBorder,
                        count = reply.likes,
                        tint = if (reply.isLiked) colors.like else colors.muted,
                        contentDescription = "Like",
                        enabled = !isPending,
                        onClick = onLike,
                    )
                    // Share — local Android share sheet with a deep link to the
                    // parent post (mirrors VideosScreen); no per-reply web route.
                    ReplyAction(
                        icon = Icons.Outlined.Share,
                        count = null,
                        tint = colors.muted,
                        contentDescription = "Share",
                        onClick = {
                            val shareUrl = "https://lokips.com/#/social?post=${reply.postId}"
                            val send = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_TEXT, shareUrl)
                            }
                            context.startActivity(Intent.createChooser(send, null))
                        },
                    )
                    // Save / bookmark — backend-backed (POST/DELETE /replies/:id/save).
                    ReplyAction(
                        icon = if (reply.isSaved) Icons.Filled.Bookmark else Icons.Outlined.BookmarkBorder,
                        count = null,
                        tint = if (reply.isSaved) colors.blue else colors.muted,
                        contentDescription = "Save",
                        enabled = !isPending,
                        onClick = onSave,
                    )
                    // Delete — reply owner or post author only (existing affordance).
                    if (canDelete && !isPending) {
                        ReplyAction(
                            icon = Icons.Filled.Delete,
                            count = null,
                            tint = colors.muted,
                            contentDescription = "Delete",
                            onClick = onDelete,
                        )
                    }
                }

                if (showReplyBox) {
                    NestedReplyBox(
                        authorName = reply.authorName,
                        text = nestedText,
                        onTextChange = { nestedText = it },
                        onCancel = { showReplyBox = false; nestedText = "" },
                        onSubmit = {
                            if (nestedText.trim().isNotEmpty()) {
                                onSubmitNested(nestedText.trim())
                                nestedText = ""
                                showReplyBox = false
                            }
                        },
                    )
                }
            }
        }
        HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = indent))
    }
}

/** One compact icon(+count) action in a reply's action bar — reply-scale port of
 *  PostActionsBar's private `Action`. */
@Composable
private fun ReplyAction(
    icon: ImageVector,
    count: Int?,
    tint: Color,
    contentDescription: String?,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 4.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Icon(icon, contentDescription, tint = tint, modifier = Modifier.size(14.dp))
        if (count != null) {
            Text(CompactNumber.format(count), style = LokipsType.sans(12), color = tint)
        }
    }
}

@Composable
private fun NestedReplyBox(
    authorName: String,
    text: String,
    onTextChange: (String) -> Unit,
    onCancel: () -> Unit,
    onSubmit: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(10.dp))
                .background(colors.hover)
                .padding(10.dp),
        ) {
            if (text.isEmpty()) {
                Text("Reply to $authorName…", style = LokipsType.sans(14), color = colors.muted)
            }
            BasicTextField(
                value = text,
                onValueChange = onTextChange,
                textStyle = TextStyle(fontFamily = InterFamily, fontSize = 14.sp, color = colors.ink),
                cursorBrush = SolidColor(colors.blue),
                maxLines = 4,
                modifier = Modifier.fillMaxWidth(),
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.align(Alignment.End)) {
            Text(
                "Cancel",
                style = LokipsType.sans(13, FontWeight.Medium),
                color = colors.muted,
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .clickable { onCancel() }
                    .padding(horizontal = 12.dp, vertical = 6.dp),
            )
            Text(
                "Reply",
                style = LokipsType.sans(13, FontWeight.Bold),
                color = colors.onBrand,
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(if (text.trim().isNotEmpty()) colors.blue else colors.blueDisabled)
                    .clickable(enabled = text.trim().isNotEmpty()) { onSubmit() }
                    .padding(horizontal = 14.dp, vertical = 6.dp),
            )
        }
    }
}

@Composable
private fun ReplyComposer(isSubmitting: Boolean, onSubmit: (String) -> Unit) {
    val colors = LokipsTheme.colors
    val currentUser = LocalCurrentUser.current
    var text by remember { mutableStateOf("") }
    val canReply = text.trim().isNotEmpty()

    Column(Modifier.fillMaxWidth().background(colors.surface)) {
        HorizontalDivider(color = colors.border)
        Row(
            modifier = Modifier.padding(horizontal = 16.dp).padding(top = 8.dp),
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            UserAvatar(currentUser?.name ?: "?", currentUser?.avatar, size = 40.dp)
            Column(Modifier.weight(1f)) {
                Box(Modifier.fillMaxWidth()) {
                    if (text.isEmpty()) {
                        Text("Write a comment...", style = LokipsType.sans(14), color = colors.muted)
                    }
                    BasicTextField(
                        value = text,
                        onValueChange = { text = it },
                        textStyle = TextStyle(fontFamily = InterFamily, fontSize = 14.sp, color = colors.ink),
                        cursorBrush = SolidColor(colors.blue),
                        maxLines = 4,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "Press ⌘/Ctrl+Enter to post",
                        style = LokipsType.sans(12),
                        color = colors.muted,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        "Comment",
                        style = LokipsType.sans(14, FontWeight.Bold),
                        color = colors.onBrand,
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .background(if (canReply && !isSubmitting) colors.blue else colors.blueDisabled)
                            .clickable(enabled = canReply && !isSubmitting) { onSubmit(text); text = "" }
                            .padding(horizontal = 18.dp, vertical = 8.dp),
                    )
                }
            }
        }
    }
}

private fun replyAudienceLabel(permission: ReplyPermission): String = when (permission) {
    ReplyPermission.EVERYONE -> "Everyone can reply"
    ReplyPermission.FOLLOWING -> "People you follow can reply"
    ReplyPermission.MENTIONED -> "Mentioned users can reply"
    ReplyPermission.VERIFIED -> "Verified accounts can reply"
}

private fun flattenTree(nodes: List<Reply.Node>, depth: Int = 0): List<Pair<Reply, Int>> =
    nodes.flatMap { listOf(it.reply to depth) + flattenTree(it.children, depth + 1) }
