package com.lokips.android.ui.feature.feed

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
import androidx.compose.material.icons.filled.Public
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
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.SpanStyle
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
import com.lokips.android.ui.components.HashtagText
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/** Full post + threaded replies — port of iOS `PostDetailView`. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PostDetailScreen(
    postId: String,
    onBack: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    viewModel: PostDetailViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    LaunchedEffect(postId) { viewModel.load(postId) }
    val post by viewModel.post.collectAsStateWithLifecycle()
    val ui by viewModel.ui.collectAsStateWithLifecycle()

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
        val flat = remember(ui.replies) { flattenTree(Reply.tree(ui.replies)) }
        LazyColumn(Modifier.weight(1f).fillMaxWidth()) {
            if (p != null) {
                item { PostHeader(p, onOpenProfile, onOpenHashtag) }
                when {
                    ui.isLoadingReplies && ui.replies.isEmpty() -> item {
                        Box(Modifier.fillMaxWidth().padding(20.dp), Alignment.Center) {
                            CircularProgressIndicator(color = colors.blue)
                        }
                    }
                    ui.replies.isEmpty() -> item {
                        com.lokips.android.ui.components.EmptyStateView(
                            icon = Icons.AutoMirrored.Outlined.Comment,
                            title = "No replies yet",
                            message = "Start the conversation.",
                        )
                    }
                    else -> items(flat, key = { it.first.id }) { (reply, depth) ->
                        ReplyRow(reply, depth, onOpenProfile, onOpenHashtag)
                    }
                }
            } else {
                item {
                    Box(Modifier.fillMaxWidth().padding(20.dp), Alignment.Center) {
                        CircularProgressIndicator(color = colors.blue)
                    }
                }
            }
        }

        ReplyComposer(
            authorHandle = p?.authorHandle,
            isSubmitting = ui.isSubmitting,
            onSubmit = { viewModel.submitReply(it) },
        )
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
            UserAvatar(post.authorName, post.authorAvatar, size = 46.dp)
            Column {
                Text(post.authorName, style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink, maxLines = 1)
                Text("@${post.authorHandle}", style = LokipsType.sans(14), color = colors.muted)
            }
        }

        HashtagText(
            content = post.content,
            fontSize = 23,
            onHashtag = onOpenHashtag,
            onMention = onOpenProfile,
            modifier = Modifier.padding(horizontal = 16.dp),
        )

        if (post.media.isNotEmpty()) {
            PostMediaGallery(post.media, isVideo = post.mediaType == com.lokips.android.data.model.PostMediaType.VIDEO)
        }

        Text(
            RelativeTime.fullDateTime(post.createdAt),
            style = LokipsType.sans(14),
            color = colors.muted,
            modifier = Modifier.padding(horizontal = 16.dp),
        )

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

        Row(
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            Stat("Replies", post.comments)
            Stat("Reposts", post.reposts)
            Stat("Likes", post.likes)
        }

        HorizontalDivider(color = colors.border)
        PostActionsBar(post, showImpressions = false, modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp))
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
private fun ReplyRow(reply: Reply, depth: Int, onOpenProfile: (String) -> Unit, onOpenHashtag: (String) -> Unit) {
    val colors = LokipsTheme.colors
    val indent = 16.dp + (depth * 28).dp
    Column {
        Row(
            modifier = Modifier.padding(start = indent, end = 16.dp).padding(vertical = 10.dp),
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            UserAvatar(reply.authorName, reply.authorAvatar, size = 32.dp)
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(reply.authorName, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink, maxLines = 1)
                    Text("@${reply.authorHandle}", style = LokipsType.sans(13), color = colors.muted, maxLines = 1)
                    Text("·", color = colors.muted)
                    Text(RelativeTime.short(reply.createdAt), style = LokipsType.sans(13), color = colors.muted)
                }
                HashtagText(content = reply.content, fontSize = 14, onHashtag = onOpenHashtag, onMention = onOpenProfile)
            }
        }
        HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = indent))
    }
}

@Composable
private fun ReplyComposer(authorHandle: String?, isSubmitting: Boolean, onSubmit: (String) -> Unit) {
    val colors = LokipsTheme.colors
    val currentUser = LocalCurrentUser.current
    var text by remember { mutableStateOf("") }
    val canReply = text.trim().isNotEmpty()

    Column(Modifier.fillMaxWidth().background(colors.surface)) {
        HorizontalDivider(color = colors.border)
        if (authorHandle != null) {
            Text(
                buildAnnotatedString {
                    withStyle(SpanStyle(color = colors.muted)) { append("Replying to ") }
                    withStyle(SpanStyle(color = colors.blue)) { append("@$authorHandle") }
                },
                style = TextStyle(fontFamily = InterFamily, fontSize = 14.sp),
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 4.dp),
            )
        }
        Row(
            modifier = Modifier.padding(horizontal = 16.dp).padding(bottom = 10.dp, top = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            UserAvatar(currentUser?.name ?: "?", currentUser?.avatar, size = 32.dp)
            Box(Modifier.weight(1f)) {
                if (text.isEmpty()) {
                    Text("Post your reply", style = LokipsType.sans(15), color = colors.muted)
                }
                BasicTextField(
                    value = text,
                    onValueChange = { text = it },
                    textStyle = TextStyle(fontFamily = InterFamily, fontSize = 15.sp, color = colors.ink),
                    cursorBrush = SolidColor(colors.blue),
                    maxLines = 4,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            Text(
                "Reply",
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

private fun replyAudienceLabel(permission: ReplyPermission): String = when (permission) {
    ReplyPermission.EVERYONE -> "Everyone can reply"
    ReplyPermission.FOLLOWING -> "People you follow can reply"
    ReplyPermission.MENTIONED -> "Mentioned users can reply"
    ReplyPermission.VERIFIED -> "Verified accounts can reply"
}

private fun flattenTree(nodes: List<Reply.Node>, depth: Int = 0): List<Pair<Reply, Int>> =
    nodes.flatMap { listOf(it.reply to depth) + flattenTree(it.children, depth + 1) }
