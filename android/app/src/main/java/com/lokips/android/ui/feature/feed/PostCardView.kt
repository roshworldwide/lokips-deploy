package com.lokips.android.ui.feature.feed

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Public
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.PostMediaType
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.ui.theme.InterFamily
import kotlinx.coroutines.delay
import com.lokips.android.store.BlockedAccount
import com.lokips.android.ui.app.LocalAccountBlockStore
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.app.LocalFeedStore
import com.lokips.android.ui.components.HashtagText
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.SubscriptionBadge
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

@Composable
fun PostCardView(
    post: Post,
    modifier: Modifier = Modifier,
    onOpenDetail: (Post) -> Unit = {},
    onOpenProfile: (String) -> Unit = {},
    onOpenHashtag: (String) -> Unit = {},
    onOpenVideo: (Post) -> Unit = {},
    inlineVideoPlayer: androidx.media3.common.Player? = null,
    showPinBadge: Boolean = false,
    actionsVm: PostCardActionsViewModel? =
        if (androidx.compose.ui.platform.LocalInspectionMode.current) null
        else androidx.hilt.navigation.compose.hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val store = LocalFeedStore.current
    var showFullText by remember { mutableStateOf(false) }
    var showReplyComposer by remember { mutableStateOf(false) }

    androidx.compose.runtime.LaunchedEffect(post.id) { store.recordImpression(post.id) }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {
                onOpenDetail(post)
            },
    ) {
        if (showPinBadge) {
            Text(
                "📌 Pinned",
                style = LokipsType.sans(12, FontWeight.SemiBold),
                color = colors.muted,
                modifier = Modifier.padding(start = 12.dp, top = 8.dp),
            )
        }

        Header(post, onOpenProfile, actionsVm, modifier = Modifier.padding(start = 12.dp, end = 12.dp, top = 10.dp))

        BodyText(
            post = post,
            showFullText = showFullText,
            onShowMore = { showFullText = true },
            onShowLess = { showFullText = false },
            onOpenHashtag = onOpenHashtag,
            onOpenProfile = onOpenProfile,
            modifier = Modifier.padding(start = 12.dp, end = 12.dp, top = 2.dp),
        )

        if (post.media.isNotEmpty()) {
            val isVideo = post.mediaType == com.lokips.android.data.model.PostMediaType.VIDEO
            PostMediaGallery(
                media = post.media,
                isVideo = isVideo,
                modifier = Modifier.padding(top = 12.dp),
                onVideoClick = if (isVideo) ({ onOpenVideo(post) }) else null,
                inlinePlayer = if (isVideo) inlineVideoPlayer else null,
            )
        }

        PostActionsBar(
            post = post,
            onReplyTap = { showReplyComposer = true },
            modifier = Modifier.padding(start = 12.dp, end = 12.dp, top = 16.dp, bottom = 8.dp),
        )

        HorizontalDivider(thickness = 1.dp, color = colors.border.copy(alpha = 0.5f))
    }

    if (showReplyComposer) {
        ReplyComposerSheet(post = post, actionsVm = actionsVm, onDismiss = { showReplyComposer = false })
    }
}

@Composable
private fun Header(
    post: Post,
    onOpenProfile: (String) -> Unit,
    actionsVm: PostCardActionsViewModel?,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    val noRipple = remember { MutableInteractionSource() }
    Row(modifier = modifier, verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        UserAvatar(
            name = post.authorName,
            imageUrl = post.authorAvatar,
            size = 40.dp,
            modifier = Modifier.clickable(noRipple, null) { onOpenProfile(post.authorHandle) },
        )
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    text = post.authorName,
                    style = LokipsType.sans(15, FontWeight.Bold),
                    color = colors.ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false).clickable(noRipple, null) { onOpenProfile(post.authorHandle) },
                )
                SubscriptionBadge(post.authorSubscriptionTier, size = 15.dp)
                Text("@${post.authorHandle}", style = LokipsType.sans(14), color = colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text("·", color = colors.muted.copy(alpha = 0.5f))
                Text(RelativeTime.short(post.createdAt), style = LokipsType.sans(13), color = colors.muted, maxLines = 1)
            }
        }
        MeatballMenu(post, actionsVm)
    }
}

@Composable
private fun MeatballMenu(post: Post, actionsVm: PostCardActionsViewModel?) {
    val colors = LokipsTheme.colors
    val store = LocalFeedStore.current
    val blockStore = LocalAccountBlockStore.current
    val toast = LocalToastController.current
    val currentUser = LocalCurrentUser.current
    val isOwn = currentUser?.id == post.userId
    var open by remember { mutableStateOf(false) }
    var pinned by remember(currentUser?.pinnedPostId) { mutableStateOf(currentUser?.pinnedPostId == post.id) }
    var showReportDialog by remember { mutableStateOf(false) }
    var following by remember { mutableStateOf(currentUser?.followingList?.contains(post.userId) == true) }
    var showImpressions by remember { mutableStateOf(false) }
    var showReplySettings by remember { mutableStateOf(false) }

    Box {
        Icon(
            imageVector = Icons.Filled.MoreHoriz,
            contentDescription = "Post actions",
            tint = colors.muted,
            modifier = Modifier
                .size(28.dp)
                .clickable(remember { MutableInteractionSource() }, null) { open = true }
                .padding(4.dp),
        )
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            if (isOwn) {
                DropdownMenuItem(
                    text = { Text("Delete post", color = colors.error) },
                    onClick = {
                        open = false
                        store.deletePost(post.id) { ok ->
                            toast.show(if (ok) "Post deleted" else "Couldn't delete post")
                        }
                    },
                )
                DropdownMenuItem(
                    text = { Text("View post impressions", color = colors.ink) },
                    onClick = { open = false; showImpressions = true },
                )
                DropdownMenuItem(
                    text = { Text(if (pinned) "Unpin from profile" else "Pin to profile", color = colors.ink) },
                    onClick = {
                        open = false
                        actionsVm?.togglePin(post.id, pinned) { nowPinned ->
                            pinned = nowPinned
                            toast.show(if (nowPinned) "Pinned to your profile" else "Unpinned from profile")
                        } ?: toast.show("Couldn't update pin")
                    },
                )
                DropdownMenuItem(
                    text = { Text("Change who can reply", color = colors.ink) },
                    onClick = { open = false; showReplySettings = true },
                )
            } else {
                DropdownMenuItem(
                    text = { Text("Not interested", color = colors.ink) },
                    onClick = { open = false; store.remove(post.id); toast.show("Got it. We'll show you less of this.") },
                )
                DropdownMenuItem(
                    text = { Text("Report post", color = colors.error) },
                    onClick = { open = false; showReportDialog = true },
                )
                DropdownMenuItem(
                    text = { Text("Request fact check", color = colors.ink) },
                    onClick = { open = false; toast.show("Fact check requested. Our team will review.") },
                )
                DropdownMenuItem(
                    text = {
                        Text(
                            if (following) "Unfollow @${post.authorHandle}" else "Follow @${post.authorHandle}",
                            color = colors.ink,
                        )
                    },
                    onClick = {
                        open = false
                        val wasFollowing = following
                        following = !wasFollowing
                        toast.show(if (wasFollowing) "Unfollowed @${post.authorHandle}" else "Following @${post.authorHandle}")
                        actionsVm?.toggleFollow(post.userId, wasFollowing) { following = it }
                    },
                )
                DropdownMenuItem(
                    text = { Text("Mute @${post.authorHandle}", color = colors.ink) },
                    onClick = {
                        open = false
                        actionsVm?.muteUser(post.userId)
                        blockStore.mute(BlockedAccount(post.userId, post.authorName, post.authorHandle, post.authorAvatar))
                        store.remove(post.id)
                        toast.show("You won't see posts from @${post.authorHandle}")
                    },
                )
                DropdownMenuItem(
                    text = { Text("Block @${post.authorHandle}", color = colors.error) },
                    onClick = {
                        open = false
                        actionsVm?.blockUser(post.userId)
                        blockStore.block(BlockedAccount(post.userId, post.authorName, post.authorHandle, post.authorAvatar))
                        store.remove(post.id)
                        toast.show("Blocked @${post.authorHandle}")
                    },
                )
            }
        }
    }

    if (showImpressions) {
        ImpressionsDialog(post = post, onDismiss = { showImpressions = false })
    }
    if (showReportDialog) {
        ReportPostDialog(
            onSelect = { reason, label ->
                showReportDialog = false
                actionsVm?.reportPost(post.id, reason) { ok ->
                    toast.show(if (ok) "Report submitted. We'll review it." else "Couldn't submit report. Try again.")
                } ?: toast.show("Couldn't submit report. Try again.")
                store.remove(post.id)
            },
            onDismiss = { showReportDialog = false },
        )
    }
    if (showReplySettings) {
        ReplySettingsDialog(
            current = post.replySettings.permission,
            onSelect = { permission, label ->
                showReplySettings = false
                actionsVm?.setReplyPermission(post.id, permission)
                toast.show("Replies set to: $label")
            },
            onDismiss = { showReplySettings = false },
        )
    }
}

@Composable
private fun ReportPostDialog(onSelect: (reason: String, label: String) -> Unit, onDismiss: () -> Unit) {
    val colors = LokipsTheme.colors
    val reasons = listOf(
        "spam" to "Spam",
        "abuse" to "Abuse & Harassment",
        "harmful" to "Harmful or dangerous",
        "misleading" to "Misleading information",
        "privacy" to "Privacy violation",
        "ip" to "Intellectual property",
        "adult" to "Adult content",
        "hate" to "Hate speech",
        "impersonation" to "Impersonation",
        "other" to "Something else",
    )
    androidx.compose.material3.AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            Text(
                "Cancel",
                style = LokipsType.sans(15, FontWeight.Bold),
                color = colors.blue,
                modifier = Modifier
                    .clickable(remember { MutableInteractionSource() }, null) { onDismiss() }
                    .padding(8.dp),
            )
        },
        title = { Text("Report post", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink) },
        text = {
            Column(
                verticalArrangement = Arrangement.spacedBy(4.dp),
                modifier = Modifier.verticalScroll(rememberScrollState()),
            ) {
                Text(
                    "Help us understand the problem. What's going on with this post?",
                    style = LokipsType.sans(14),
                    color = colors.muted,
                )
                reasons.forEach { (id, label) ->
                    Text(
                        label,
                        style = LokipsType.sans(15, FontWeight.SemiBold),
                        color = colors.ink,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable(remember { MutableInteractionSource() }, null) { onSelect(id, label) }
                            .padding(vertical = 10.dp),
                    )
                }
            }
        },
    )
}

@Composable
private fun ImpressionsDialog(post: Post, onDismiss: () -> Unit) {
    val colors = LokipsTheme.colors
    val engagements = post.likes + post.reposts + post.comments
    androidx.compose.material3.AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            Text(
                "Done",
                style = LokipsType.sans(15, FontWeight.Bold),
                color = colors.blue,
                modifier = Modifier
                    .clickable(remember { MutableInteractionSource() }, null) { onDismiss() }
                    .padding(8.dp),
            )
        },
        title = { Text("Post Impressions", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                StatLine("Impressions", post.impressions)
                StatLine("Engagements", engagements)
                StatLine("Likes", post.likes)
                StatLine("Reposts", post.reposts)
            }
        },
        containerColor = colors.surface,
    )
}

@Composable
private fun StatLine(label: String, value: Int) {
    val colors = LokipsTheme.colors
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = LokipsType.sans(15), color = colors.muted)
        Text(com.lokips.android.core.common.CompactNumber.format(value), style = LokipsType.sans(17, FontWeight.Bold), color = colors.ink)
    }
}

@Composable
private fun ReplySettingsDialog(
    current: com.lokips.android.data.model.ReplyPermission,
    onSelect: (com.lokips.android.data.model.ReplyPermission, String) -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val options = listOf(
        com.lokips.android.data.model.ReplyPermission.EVERYONE to "Everyone",
        com.lokips.android.data.model.ReplyPermission.FOLLOWING to "People you follow",
        com.lokips.android.data.model.ReplyPermission.MENTIONED to "Only people you mention",
    )
    androidx.compose.material3.AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = {},
        title = { Text("Who can reply?", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                options.forEach { (permission, label) ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .clickable { onSelect(permission, label) }
                            .padding(vertical = 12.dp, horizontal = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(label, style = LokipsType.sans(15), color = colors.ink)
                        if (permission == current) {
                            Text("✓", style = LokipsType.sans(15, FontWeight.Bold), color = colors.blue)
                        }
                    }
                }
            }
        },
        containerColor = colors.surface,
    )
}

private const val REPLY_CHARACTER_LIMIT = 280

@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
private fun ReplyComposerSheet(post: Post, actionsVm: PostCardActionsViewModel?, onDismiss: () -> Unit) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val store = LocalFeedStore.current
    val currentUser = LocalCurrentUser.current

    var text by remember { mutableStateOf("") }
    var submitting by remember { mutableStateOf(false) }
    val draft = remember { ReplyDraftAttachments() }
    var replyPermission by remember { mutableStateOf(ReplyPermission.EVERYONE) }

    val remainingChars = REPLY_CHARACTER_LIMIT - text.length
    val isOverLimit = remainingChars < 0
    val charFraction = text.length.toFloat() / REPLY_CHARACTER_LIMIT

    val canReply = (text.trim().isNotEmpty() || draft.hasAny) &&
        !isOverLimit && !submitting && !draft.uploading

    var pendingImage by remember { mutableStateOf<Pair<() -> Unit, (String?, String?) -> Unit>?>(null) }
    var pendingVideo by remember { mutableStateOf<Pair<() -> Unit, (String?, String?) -> Unit>?>(null) }
    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        val cbs = pendingImage
        pendingImage = null
        if (uri != null && cbs != null) {
            cbs.first()
            actionsVm?.uploadReplyImage(uri) { url, err -> cbs.second(url, err) }
                ?: cbs.second(null, "Upload unavailable")
        }
    }
    val videoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        val cbs = pendingVideo
        pendingVideo = null
        if (uri != null && cbs != null) {
            cbs.first()
            actionsVm?.uploadReplyVideo(uri) { url, err -> cbs.second(url, err) }
                ?: cbs.second(null, "Upload unavailable")
        }
    }
    val attach = remember {
        ReplyAttachController(
            onPickImage = { onPicked, onDone ->
                pendingImage = onPicked to onDone
                imagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            },
            onPickVideo = { onPicked, onDone ->
                pendingVideo = onPicked to onDone
                videoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly))
            },
        )
    }

    val focusRequester = remember { FocusRequester() }

    androidx.compose.material3.ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = androidx.compose.material3.rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = colors.background,
        dragHandle = null,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .fillMaxHeight()
                .imePadding(),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    imageVector = Icons.Filled.Close,
                    contentDescription = "Close",
                    tint = colors.ink,
                    modifier = Modifier
                        .size(32.dp)
                        .clip(RoundedCornerShape(50))
                        .clickable(remember { MutableInteractionSource() }, null) { onDismiss() }
                        .padding(7.dp),
                )
            }
            HorizontalDivider(color = colors.border)

            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp)
                    .padding(top = 16.dp),
            ) {
                QuotedOriginalPost(post)
                ReplySheetComposerRow(
                    ownName = currentUser?.name ?: "You",
                    ownAvatar = currentUser?.avatar,
                    text = text,
                    onTextChange = { text = it },
                    focusRequester = focusRequester,
                    draft = draft,
                )
            }

            HorizontalDivider(color = colors.border)
            Column(Modifier.fillMaxWidth().background(colors.background)) {
                var showPermissionMenu by remember { mutableStateOf(false) }
                Box(Modifier.padding(start = 16.dp, end = 16.dp, top = 8.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.clickable(remember { MutableInteractionSource() }, null) {
                            showPermissionMenu = true
                        },
                    ) {
                        Icon(
                            Icons.Filled.Public,
                            contentDescription = null,
                            tint = colors.blue,
                            modifier = Modifier.size(14.dp),
                        )
                        Text(
                            when (replyPermission) {
                                ReplyPermission.EVERYONE -> "Everyone can reply"
                                ReplyPermission.FOLLOWING -> "People you follow can reply"
                                else -> "Only people you mention can reply"
                            },
                            style = LokipsType.sans(13, FontWeight.Medium),
                            color = colors.blue,
                        )
                    }
                    DropdownMenu(expanded = showPermissionMenu, onDismissRequest = { showPermissionMenu = false }) {
                        listOf(
                            ReplyPermission.EVERYONE to "Everyone",
                            ReplyPermission.FOLLOWING to "People you follow",
                            ReplyPermission.MENTIONED to "Only people you mention",
                        ).forEach { (permission, label) ->
                            DropdownMenuItem(
                                text = { Text(label, color = colors.ink) },
                                onClick = { replyPermission = permission; showPermissionMenu = false },
                            )
                        }
                    }
                }

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    ReplyToolbar(draft = draft, attach = attach, onEmoji = { text += it })
                    Box(Modifier.weight(1f))
                    if (text.isNotEmpty()) {
                        ReplyCharRing(
                            fraction = charFraction,
                            remaining = remainingChars,
                        )
                    }
                    Text(
                        when {
                            submitting -> "Replying…"
                            draft.uploading -> "Uploading…"
                            else -> "Reply"
                        },
                        style = LokipsType.sans(15, FontWeight.Bold),
                        color = colors.onBrand,
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .background(if (canReply) colors.blue else colors.blueDisabled)
                            .clickable(enabled = canReply) {
                                val content = draft.buildContent(text.trim())
                                if (content.isEmpty()) return@clickable
                                submitting = true
                                actionsVm?.submitReply(post.id, content) { ok ->
                                    submitting = false
                                    toast.show(if (ok) "Reply posted" else "Couldn't post reply")
                                    if (ok) {
                                        store.bumpComments(post.id, 1)
                                        draft.clear()
                                        onDismiss()
                                    }
                                } ?: run {
                                    submitting = false
                                    toast.show("Couldn't post reply")
                                }
                            }
                            .padding(horizontal = 20.dp, vertical = 9.dp),
                    )
                }
            }
        }
    }

    LaunchedEffect(Unit) {
        delay(100)
        runCatching { focusRequester.requestFocus() }
    }
}

@Composable
private fun QuotedOriginalPost(post: Post) {
    val colors = LokipsTheme.colors
    Box {
        Box(
            Modifier
                .matchParentSize()
                .padding(start = 19.dp, top = 44.dp, bottom = 4.dp),
        ) {
            Box(
                Modifier
                    .width(2.dp)
                    .fillMaxHeight()
                    .background(colors.border),
            )
        }

        Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            UserAvatar(name = post.authorName, imageUrl = post.authorAvatar, size = 40.dp)
            Column(
                modifier = Modifier.weight(1f).padding(bottom = 12.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        post.authorName,
                        style = LokipsType.sans(14, FontWeight.SemiBold),
                        color = colors.ink,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    SubscriptionBadge(post.authorSubscriptionTier, size = 14.dp)
                    Text("@${post.authorHandle}", style = LokipsType.sans(12), color = colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("·", style = LokipsType.sans(12), color = colors.muted)
                    Text(RelativeTime.short(post.createdAt), style = LokipsType.sans(12), color = colors.muted, maxLines = 1)
                }

                if (post.content.isNotEmpty()) {
                    Text(post.content, style = LokipsType.sans(15), color = colors.ink)
                }

                post.media.firstOrNull()?.let { first ->
                    QuotedMediaPreview(
                        url = first,
                        isVideo = post.mediaType == PostMediaType.VIDEO,
                        modifier = Modifier.padding(top = 4.dp),
                    )
                }

                Text(
                    buildAnnotatedString {
                        append("Replying to ")
                        withStyle(SpanStyle(color = colors.blue)) {
                            append("@${post.authorHandle}")
                        }
                    },
                    style = LokipsType.sans(13),
                    color = colors.muted,
                    modifier = Modifier.padding(top = 4.dp),
                )
            }
        }
    }
}

@Composable
private fun QuotedMediaPreview(url: String, isVideo: Boolean, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    if (isVideo) {
        Box(
            modifier = modifier
                .fillMaxWidth()
                .height(140.dp)
                .clip(RoundedCornerShape(16.dp))
                .background(Color.Black),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                Icons.Filled.PlayArrow,
                contentDescription = "Post video",
                tint = Color.White,
                modifier = Modifier.size(28.dp),
            )
        }
    } else {
        AsyncImage(
            model = url,
            contentDescription = "Post media",
            contentScale = ContentScale.Crop,
            modifier = modifier
                .fillMaxWidth()
                .height(140.dp)
                .clip(RoundedCornerShape(16.dp))
                .border(1.dp, colors.border, RoundedCornerShape(16.dp)),
        )
    }
}

@Composable
private fun ReplySheetComposerRow(
    ownName: String,
    ownAvatar: String?,
    text: String,
    onTextChange: (String) -> Unit,
    focusRequester: FocusRequester,
    draft: ReplyDraftAttachments,
) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().padding(bottom = 16.dp),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        UserAvatar(name = ownName, imageUrl = ownAvatar, size = 40.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.fillMaxWidth().heightIn(min = 60.dp)) {
                if (text.isEmpty()) {
                    Text(
                        "Post your reply",
                        style = LokipsType.sans(15),
                        color = colors.muted.copy(alpha = 0.6f),
                    )
                }
                BasicTextField(
                    value = text,
                    onValueChange = onTextChange,
                    textStyle = TextStyle(fontFamily = InterFamily, fontSize = 15.sp, color = colors.ink),
                    cursorBrush = SolidColor(colors.blue),
                    modifier = Modifier
                        .fillMaxWidth()
                        .focusRequester(focusRequester),
                )
            }
            ReplyDraftPreviews(draft)
        }
    }
}

@Composable
private fun ReplyCharRing(fraction: Float, remaining: Int) {
    val colors = LokipsTheme.colors
    val warnRing = Color(0xFFEAB308)
    val warnText = Color(0xFFCA8A04)
    val ringColor = when {
        fraction >= 1f -> colors.error
        fraction >= 0.8f -> warnRing
        else -> colors.blue
    }
    val trackColor = colors.muted.copy(alpha = 0.2f)
    Box(contentAlignment = Alignment.Center, modifier = Modifier.size(26.dp)) {
        Canvas(Modifier.size(26.dp)) {
            val stroke = 3.dp.toPx()
            val inset = stroke / 2
            val arcSize = Size(size.width - stroke, size.height - stroke)
            drawCircle(
                color = trackColor,
                radius = (size.minDimension - stroke) / 2,
                style = Stroke(width = stroke),
            )
            drawArc(
                color = ringColor,
                startAngle = -90f,
                sweepAngle = 360f * fraction.coerceIn(0f, 1f),
                useCenter = false,
                topLeft = Offset(inset, inset),
                size = arcSize,
                style = Stroke(width = stroke, cap = StrokeCap.Round),
            )
        }
        if (fraction >= 0.8f) {
            Text(
                "$remaining",
                style = LokipsType.sans(10, FontWeight.SemiBold),
                color = if (remaining < 0) colors.error else warnText,
            )
        }
    }
}

@Composable
private fun BodyText(
    post: Post,
    showFullText: Boolean,
    onShowMore: () -> Unit,
    onShowLess: () -> Unit,
    onOpenHashtag: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    val segments = remember(post.content) { parseContentSegments(post.content) }

    if (segments.any { it.isCode }) {
        Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            segments.forEach { seg ->
                if (seg.isCode) {
                    CodeBlock(seg)
                } else if (seg.text.isNotBlank()) {
                    HashtagText(content = seg.text, onHashtag = onOpenHashtag, onMention = onOpenProfile, modifier = Modifier.fillMaxWidth())
                }
            }
        }
    } else {
        val isLong = post.content.length > 140
        val shown = if (isLong && !showFullText) post.content.take(140) + "…" else post.content
        Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            HashtagText(content = shown, onHashtag = onOpenHashtag, onMention = onOpenProfile, modifier = Modifier.fillMaxWidth())
            if (isLong) {
                Text(
                    if (showFullText) "Show less" else "Show more",
                    style = LokipsType.sans(15, FontWeight.Medium),
                    color = colors.blue,
                    modifier = Modifier.clickable(remember { MutableInteractionSource() }, null) {
                        if (showFullText) onShowLess() else onShowMore()
                    },
                )
            }
        }
    }
}

@Composable
private fun CodeBlock(segment: ContentSegment) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(colors.hover)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        if (segment.language.isNotEmpty()) {
            Text(segment.language.uppercase(), style = LokipsType.sans(10, FontWeight.SemiBold), color = colors.muted)
        }
        Row(modifier = Modifier.horizontalScroll(rememberScrollState())) {
            Text(segment.text, style = LokipsType.mono(13), color = colors.ink)
        }
    }
}

private data class ContentSegment(val text: String, val isCode: Boolean, val language: String)

private fun parseContentSegments(content: String): List<ContentSegment> {
    if (!content.contains("```")) return listOf(ContentSegment(content, false, ""))
    val segments = mutableListOf<ContentSegment>()
    content.split("```").forEachIndexed { i, part ->
        if (i % 2 == 0) {
            segments.add(ContentSegment(part, false, ""))
        } else {
            var code = part
            var lang = ""
            val nl = part.indexOf('\n')
            if (nl >= 0) {
                val first = part.substring(0, nl).trim()
                if (first.length <= 16 && !first.contains(" ")) {
                    lang = first
                    code = part.substring(nl + 1)
                }
            }
            segments.add(ContentSegment(code.trim('\n'), true, lang))
        }
    }
    return segments
}
