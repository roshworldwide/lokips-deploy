package com.lokips.android.ui.feature.feed

import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.Comment
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.Repeat
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.Code
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.Mood
import androidx.compose.material.icons.outlined.RemoveRedEye
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.core.common.ReplyContent
import com.lokips.android.core.common.ShareLinks
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.Reply
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.HashtagText
import com.lokips.android.ui.components.SubscriptionBadge
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.components.workRingColor
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Bridges a reply composer's attach buttons to the system media picker + the
 * upload pipeline. [pickImage]/[pickVideo] take (onPicked, onDone): onPicked
 * fires once the user has chosen something (start the spinner), onDone gets
 * (hosted url, error message) — exactly one is non-null.
 */
internal class ReplyAttachController(
    private val onPickImage: (onPicked: () -> Unit, onDone: (String?, String?) -> Unit) -> Unit,
    private val onPickVideo: (onPicked: () -> Unit, onDone: (String?, String?) -> Unit) -> Unit,
) {
    fun pickImage(onPicked: () -> Unit, onDone: (String?, String?) -> Unit) = onPickImage(onPicked, onDone)
    fun pickVideo(onPicked: () -> Unit, onDone: (String?, String?) -> Unit) = onPickVideo(onPicked, onDone)
}

/** Full post + threaded replies — port of iOS `PostDetailView` / web `SinglePostPage`. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PostDetailScreen(
    postId: String,
    onBack: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    /** Set = show only this reply + its subtree (X-style reply thread view). */
    focusReplyId: String? = null,
    /** Navigate to a reply's own thread; null disables tap-to-open. */
    onOpenReplyThread: ((String) -> Unit)? = null,
    /** Opens the reels player on this post's video (feed parity). */
    onOpenVideo: (String) -> Unit = {},
    /** Opens another post's detail page (thread segments); null = not tappable. */
    onOpenPost: ((String) -> Unit)? = null,
    viewModel: PostDetailViewModel = hiltViewModel(),
) {
    LaunchedEffect(postId, focusReplyId) { viewModel.load(postId, focusReplyId) }
    val post by viewModel.post.collectAsStateWithLifecycle()
    val ui by viewModel.ui.collectAsStateWithLifecycle()

    // Media pickers live HERE (not in the stateless content) so headless
    // renders don't need an ActivityResultRegistry. The pending pair routes the
    // single picker result to whichever composer (bottom or nested) asked.
    var pendingImage by remember { mutableStateOf<Pair<() -> Unit, (String?, String?) -> Unit>?>(null) }
    var pendingVideo by remember { mutableStateOf<Pair<() -> Unit, (String?, String?) -> Unit>?>(null) }
    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        val cbs = pendingImage
        pendingImage = null
        if (uri != null && cbs != null) {
            cbs.first()
            viewModel.uploadReplyImage(uri) { url, err -> cbs.second(url, err) }
        }
    }
    val videoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        val cbs = pendingVideo
        pendingVideo = null
        if (uri != null && cbs != null) {
            cbs.first()
            viewModel.uploadReplyVideo(uri) { url, err -> cbs.second(url, err) }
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

    PostDetailContent(
        post = post,
        ui = ui,
        onBack = onBack,
        onOpenProfile = onOpenProfile,
        onOpenHashtag = onOpenHashtag,
        focusReplyId = focusReplyId,
        onOpenReplyThread = onOpenReplyThread,
        onOpenVideo = onOpenVideo,
        onOpenPost = onOpenPost,
        onRetry = viewModel::retry,
        onRetryReplies = viewModel::retryReplies,
        onLoadMoreReplies = viewModel::loadMoreReplies,
        // In a focused thread the bottom composer replies to the focused reply.
        onSubmitReply = { viewModel.submitReply(it, parentReplyId = focusReplyId) },
        onSubmitNestedReply = { text, parentId -> viewModel.submitReply(text, parentReplyId = parentId) },
        onToggleReplyLike = viewModel::toggleReplyLike,
        onToggleReplyRepost = viewModel::toggleReplyRepost,
        onToggleReplySave = viewModel::toggleReplySave,
        onDeleteReply = viewModel::deleteReply,
        attach = attach,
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
    focusReplyId: String? = null,
    onOpenReplyThread: ((String) -> Unit)? = null,
    onOpenVideo: (String) -> Unit = {},
    onOpenPost: ((String) -> Unit)? = null,
    onRetry: () -> Unit,
    onRetryReplies: () -> Unit,
    onLoadMoreReplies: () -> Unit,
    onSubmitReply: (String) -> Unit,
    onSubmitNestedReply: (String, String) -> Unit,
    onToggleReplyLike: (String) -> Unit,
    onToggleReplyRepost: (String) -> Unit,
    onToggleReplySave: (String) -> Unit,
    onDeleteReply: (String) -> Unit,
    // Null under headless/screenshot rendering — attach buttons become no-ops.
    attach: ReplyAttachController? = null,
) {
    val colors = LokipsTheme.colors
    val currentUserId = LocalCurrentUser.current?.id

    // Lift the whole screen (incl. the bottom ReplyComposer) above the soft
    // keyboard AND, when the keyboard is closed, above the gesture/navigation bar.
    // With enableEdgeToEdge() the manifest's adjustResize no longer insets Compose
    // content, so both insets must be applied here (parity with ConversationScreen).
    // union() takes the MAX per side, so ime + navigationBars never double-pad.
    Column(
        Modifier
            .fillMaxSize()
            .background(colors.background)
            .windowInsetsPadding(WindowInsets.ime.union(WindowInsets.navigationBars)),
    ) {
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
                // Pure X.com threading: this screen lists exactly ONE level.
                // Full-post view → the post's direct replies. Reply-as-post
                // view (focusReplyId set) → the focused reply rendered like a
                // post, with ITS direct children below. Going deeper is always
                // a tap that opens the next reply as its own post — no
                // "Show/Hide replies", no nesting lines.
                LazyColumn(Modifier.weight(1f).fillMaxWidth()) {
                    if (focusReplyId == null) {
                        // Full-post view: the POST is the hero, followed by any
                        // thread continuations (stats + replies come after the
                        // last segment, inside PostHeader).
                        item {
                            PostHeader(
                                p,
                                onOpenProfile,
                                onOpenHashtag,
                                onOpenVideo = { onOpenVideo(p.id) },
                                thread = ui.threadPosts,
                                onOpenPost = onOpenPost,
                            )
                        }
                    } else {
                        // REPLY-AS-POST view (X model, client 2026-08-05): the
                        // focused REPLY is the hero, with the conversation that
                        // led to it above as tappable context. Previously the
                        // original post stayed the hero and the reply was just
                        // another row, so a reply-to-a-reply had nowhere to live.
                        item(key = "ancestor-post") {
                            AncestorRow(
                                name = p.authorName,
                                handle = p.authorHandle,
                                avatar = p.authorAvatar,
                                content = p.content,
                                onClick = { onOpenReplyThread?.invoke("") },
                            )
                        }
                        items(ui.ancestors, key = { "anc-${it.id}" }) { anc ->
                            AncestorRow(
                                name = anc.authorName,
                                handle = anc.authorHandle,
                                avatar = anc.authorAvatar,
                                content = anc.content,
                                onClick = { onOpenReplyThread?.invoke(anc.id) },
                            )
                        }
                        ui.focusedReply?.let { focused ->
                            item(key = "focused-hero") {
                                ReplyHero(
                                    reply = focused,
                                    onOpenProfile = onOpenProfile,
                                    onOpenHashtag = onOpenHashtag,
                                    onLike = { onToggleReplyLike(focused.id) },
                                    onRepost = { onToggleReplyRepost(focused.id) },
                                    onSave = { onToggleReplySave(focused.id) },
                                )
                            }
                        }
                    }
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
                            items(ui.replies, key = { it.id }) { reply ->
                                ReplyRow(
                                    reply = reply,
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
                                    onOpenThread = onOpenReplyThread?.let { open -> { open(reply.id) } },
                                    isFocused = false,
                                    attach = attach,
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
                    replyToHandle = if (focusReplyId != null) {
                        ui.focusedReply?.authorHandle ?: p.authorHandle
                    } else p.authorHandle,
                    isSubmitting = ui.isSubmitting,
                    onSubmit = onSubmitReply,
                    attach = attach,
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
private fun PostHeader(
    post: Post,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onOpenVideo: (() -> Unit)? = null,
    /** Thread continuations below this post, in order (client 2026-08-18, issue 4). */
    thread: List<Post> = emptyList(),
    /** Opens a thread segment as its own post page; null = segments not tappable. */
    onOpenPost: ((String) -> Unit)? = null,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(
            modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp),
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            UserAvatar(
                post.authorName, post.authorAvatar, size = 48.dp,
                ringColor = workRingColor(post.authorOpenToWork, post.authorIsHiring),
            )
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
            // Feed parity on the detail page: the video AUTOPLAYS (mute toggle
            // lower-right, inside PostMediaGallery) and tapping it opens the
            // reels player; back returns here.
            val isVideo = post.mediaType == com.lokips.android.data.model.PostMediaType.VIDEO
            val detailPlayer = if (isVideo) rememberFeedVideoPlayer(post.media[0]) else null
            PostMediaGallery(
                post.media,
                isVideo = isVideo,
                onVideoClick = if (isVideo && onOpenVideo != null) onOpenVideo else null,
                inlinePlayer = detailPlayer,
            )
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

        if (thread.isNotEmpty()) {
            // The rest of the thread (client 2026-08-18, issue 4) — continuations
            // used to appear only as separate feed posts, never on the post page.
            // X.com anatomy: connected segments directly under the head, with the
            // stats row and replies following the LAST segment. No spacing
            // between segments so each rail meets the next avatar.
            Column(Modifier.padding(top = 2.dp)) {
                thread.forEachIndexed { index, segment ->
                    ThreadSegmentRow(
                        post = segment,
                        isLast = index == thread.lastIndex,
                        onOpenProfile = onOpenProfile,
                        onOpenHashtag = onOpenHashtag,
                        onOpenPost = onOpenPost,
                    )
                }
            }
        }

        HorizontalDivider(color = colors.border, modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp))

        // Engagement stats — order matches web: Reposts, Likes, Replies.
        Row(
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(24.dp),
        ) {
            Stat(if (post.reposts == 1) "Repost" else "Reposts", post.reposts)
            Stat(if (post.likes == 1) "Like" else "Likes", post.likes)
            // Wire field stays `comments`; the LABEL is "Replies" — a response to a
            // post is a reply in this product.
            Stat(if (post.comments == 1) "Reply" else "Replies", post.comments)
        }

        HorizontalDivider(color = colors.border)
        PostActionsBar(post, showImpressions = false, modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp))
        HorizontalDivider(color = colors.border)
    }
}

/**
 * One thread-continuation segment under the post header (client 2026-08-18,
 * issue 4) — x.com anatomy: avatar column with a thin vertical rail running
 * down to the next segment's avatar (same author all the way down), author +
 * timestamp line, then the rich body — fenced code and embedded media URLs via
 * [ReplyRichContent], plus the post's own media gallery. Tapping the row opens
 * the segment as its own post page.
 */
@Composable
private fun ThreadSegmentRow(
    post: Post,
    isLast: Boolean,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onOpenPost: ((String) -> Unit)?,
) {
    val colors = LokipsTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .height(IntrinsicSize.Min)
            .then(
                if (onOpenPost != null) {
                    Modifier.clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                    ) { onOpenPost(post.id) }
                } else Modifier,
            )
            .padding(horizontal = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier.fillMaxHeight(),
        ) {
            UserAvatar(post.authorName, post.authorAvatar, size = 40.dp)
            if (!isLast) {
                Box(
                    Modifier
                        .padding(top = 4.dp)
                        .width(2.dp)
                        .weight(1f)
                        .heightIn(min = 12.dp)
                        .background(colors.border),
                )
            }
        }
        Column(
            modifier = Modifier.weight(1f).padding(bottom = if (isLast) 0.dp else 14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(post.authorName, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink, maxLines = 1)
                SubscriptionBadge(post.authorSubscriptionTier, size = 14.dp)
                Text(
                    "@${post.authorHandle}",
                    style = LokipsType.sans(13),
                    color = colors.muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text("·", color = colors.muted)
                Text(RelativeTime.short(post.createdAt), style = LokipsType.sans(13), color = colors.muted)
            }
            // Rich body: fenced code and embedded media URLs render as real
            // blocks; plain prose passes through unchanged (parse is tolerant).
            ReplyRichContent(
                content = post.content,
                onOpenHashtag = onOpenHashtag,
                onOpenProfile = onOpenProfile,
                fontSize = 15,
            )
            if (post.media.isNotEmpty()) {
                PostMediaGallery(
                    post.media,
                    isVideo = post.mediaType == com.lokips.android.data.model.PostMediaType.VIDEO,
                )
            }
        }
    }
}

/**
 * A REPLY RENDERED AS A POST — the hero of the reply-as-post view (X model).
 * Same anatomy as [PostHeader]: large avatar, name/handle, body, timestamp,
 * an engagement row and an action bar — because a reply IS a post.
 */
@Composable
private fun ReplyHero(
    reply: Reply,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onLike: () -> Unit,
    onRepost: () -> Unit,
    onSave: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val heroContext = androidx.compose.ui.platform.LocalContext.current
    Column(Modifier.fillMaxWidth().padding(top = 12.dp)) {
        Row(
            modifier = Modifier.padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            UserAvatar(
                name = reply.authorName,
                imageUrl = reply.authorAvatar,
                size = 48.dp,
                modifier = Modifier.clickable { onOpenProfile(reply.authorHandle) },
            )
            Column(Modifier.weight(1f)) {
                Text(
                    reply.authorName,
                    style = LokipsType.sans(16, FontWeight.Bold),
                    color = colors.ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.clickable { onOpenProfile(reply.authorHandle) },
                )
                Text(
                    "@${reply.authorHandle}",
                    style = LokipsType.sans(14),
                    color = colors.muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        Spacer(Modifier.height(12.dp))
        // Rich rendering (ReplyContent.parse) — a media reply's embedded upload
        // URL renders as the image/video/code block itself, exactly like reply
        // rows. Rendering `reply.content` raw here showed the storage URL as
        // text (client 2026-08-16, issue 9).
        ReplyRichContent(
            content = reply.content,
            onOpenHashtag = onOpenHashtag,
            onOpenProfile = onOpenProfile,
            fontSize = 16,
            modifier = Modifier.padding(horizontal = 16.dp),
        )

        Spacer(Modifier.height(12.dp))
        Text(
            RelativeTime.absolute(reply.createdAt),
            style = LokipsType.sans(13),
            color = colors.muted,
            modifier = Modifier.padding(horizontal = 16.dp),
        )

        Spacer(Modifier.height(12.dp))
        HorizontalDivider(color = colors.border)
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            Stat(if (reply.reposts == 1) "Repost" else "Reposts", reply.reposts)
            Stat(if (reply.likes == 1) "Like" else "Likes", reply.likes)
            Stat(if (reply.repliesCount == 1) "Reply" else "Replies", reply.repliesCount)
        }
        HorizontalDivider(color = colors.border)

        // Identical atoms, order and sizing to PostActionsBar — reply, repost,
        // like, share, save, each WITH its count (the reply bar used to be
        // three bare icons with no numbers).
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Action(Icons.AutoMirrored.Outlined.Comment, reply.repliesCount, colors.muted, 18.dp, 13, "Reply") {}
            Action(
                icon = Icons.Filled.Repeat,
                count = reply.reposts,
                tint = if (reply.isReposted) colors.success else colors.muted,
                iconSize = 18.dp, countSize = 13, contentDescription = "Repost",
                onClick = onRepost,
            )
            Action(
                icon = if (reply.isLiked) Icons.Filled.Favorite else Icons.Outlined.FavoriteBorder,
                count = reply.likes,
                tint = if (reply.isLiked) colors.like else colors.muted,
                iconSize = 18.dp, countSize = 13, contentDescription = "Like",
                onClick = onLike,
            )
            Action(Icons.Outlined.Share, null, colors.muted, 18.dp, 13, "Share") {
                // Share the canonical thread URL, not the raw content (which
                // for a media reply is a storage URL — issue 9 / issue 7).
                val send = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_SUBJECT, "Reply by @${reply.authorHandle} on Lokips")
                    putExtra(Intent.EXTRA_TEXT, ShareLinks.replyThread(reply.postId, reply.id))
                }
                heroContext.startActivity(Intent.createChooser(send, null))
            }
            Action(
                icon = if (reply.isSaved) Icons.Filled.Bookmark else Icons.Outlined.BookmarkBorder,
                count = null,
                tint = if (reply.isSaved) colors.blue else colors.muted,
                iconSize = 18.dp, countSize = 13, contentDescription = "Save",
                onClick = onSave,
            )
        }
        HorizontalDivider(color = colors.border)
    }
}

/**
 * One compact row of the conversation ABOVE the focused reply (the root post or
 * an ancestor reply). Tapping it opens that node as the hero.
 */
@Composable
private fun AncestorRow(
    name: String,
    handle: String,
    avatar: String?,
    content: String,
    onClick: () -> Unit,
) {
    val colors = LokipsTheme.colors
    // Mirrors the web ancestor strip: full-size avatar with a rail running down
    // to the next node, name + handle, then the full body in ink — so the
    // context above the hero reads as the same conversation, not a footnote.
    Row(
        Modifier
            .fillMaxWidth()
            .clickable { onClick() }
            .padding(start = 16.dp, end = 16.dp, top = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier.fillMaxHeight(),
        ) {
            UserAvatar(name = name, imageUrl = avatar, size = 40.dp)
            Box(
                Modifier
                    .padding(top = 4.dp)
                    .width(2.dp)
                    .weight(1f)
                    .heightIn(min = 12.dp)
                    .background(colors.border),
            )
        }
        Column(Modifier.weight(1f).padding(bottom = 12.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(name, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink, maxLines = 1)
                Text("@$handle", style = LokipsType.sans(15), color = colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Text(ancestorSnippet(content), style = LokipsType.sans(15), color = colors.ink)
        }
    }
}

/**
 * Compact context text for an ancestor row: the parsed prose with any
 * attachments reduced to compact markers instead of raw URLs/fences — a media
 * reply used to print its embedded upload URL as text (client 2026-08-16,
 * issue 9). Unparseable/plain content round-trips unchanged (parse is tolerant).
 */
private fun ancestorSnippet(content: String): String {
    val parsed = ReplyContent.parse(content)
    val parts = buildList {
        val prose = parsed.text.trim()
        if (prose.isNotEmpty()) add(prose)
        if (parsed.images.isNotEmpty()) add("📷 Photo")
        if (parsed.videos.isNotEmpty()) add("🎬 Video")
        if (parsed.codeSnippets.isNotEmpty()) add("💻 Code")
    }
    return if (parts.isEmpty()) content else parts.joinToString("  ")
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
    /** Opens this reply as its own thread (X.com behaviour); null = disabled. */
    onOpenThread: (() -> Unit)? = null,
    /** True when this reply IS the one opened as a post (header row). */
    isFocused: Boolean = false,
    attach: ReplyAttachController? = null,
) {
    val colors = LokipsTheme.colors
    val context = LocalContext.current
    var showReplyBox by remember(reply.id) { mutableStateOf(false) }
    var nestedText by remember(reply.id) { mutableStateOf("") }
    // Any reply can be replied to at any depth — every reply is an
    // independent post (X.com threading; the old depth<4 cap is gone).
    val canReplyHere = !isPending && !isFailed
    val canOpenThread = onOpenThread != null && !isPending && !isFailed && !isFocused

    Column {
        // Flat, single-level row (pure X.com model — no nesting rails). Going
        // deeper into the conversation = tapping the row, which opens this
        // reply as its own post.
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
            Spacer(Modifier.width(16.dp))
        Row(
            modifier = Modifier
                .weight(1f)
                .then(
                    if (canOpenThread) {
                        Modifier.clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                        ) { onOpenThread?.invoke() }
                    } else Modifier,
                )
                .padding(end = 16.dp)
                .padding(vertical = 12.dp),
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
                ReplyRichContent(content = reply.content, onOpenHashtag = onOpenHashtag, onOpenProfile = onOpenProfile)

                // Full first-class post action bar for every reply — mirrors the
                // post's own PostActionsBar (web UniversalPostActions): comment ·
                // repost · like · share · save · (delete). Compact icons + counts.
                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = 6.dp, end = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    // Comment — shows this reply's OWN direct-reply count (a
                    // reply is a full post) and toggles the inline composer.
                    ReplyAction(
                        icon = Icons.AutoMirrored.Outlined.Comment,
                        count = reply.repliesCount,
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
                    // Share — canonical web thread URL for THIS reply
                    // (ShareLinks; the old hash-route link dumped recipients on
                    // the generic social feed — issue 7).
                    ReplyAction(
                        icon = Icons.Outlined.Share,
                        count = null,
                        tint = colors.muted,
                        contentDescription = "Share",
                        onClick = {
                            val send = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_SUBJECT, "Reply by @${reply.authorHandle} on Lokips")
                                putExtra(Intent.EXTRA_TEXT, ShareLinks.replyThread(reply.postId, reply.id))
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

                // No "View N replies" link: the whole row already opens this
                // reply as its own post, and its reply count sits in the action
                // row above (client 2026-07-29 — removed on web then, Android
                // kept it until 2026-08-05).

                if (showReplyBox) {
                    NestedReplyBox(
                        replyId = reply.id,
                        authorName = reply.authorName,
                        text = nestedText,
                        onTextChange = { nestedText = it },
                        onCancel = { showReplyBox = false; nestedText = "" },
                        // Receives the FULL content (prose + fenced code + media
                        // URLs, web format) built inside the box.
                        onSubmit = { content ->
                            onSubmitNested(content)
                            nestedText = ""
                            showReplyBox = false
                        },
                        attach = attach,
                    )
                }
            }
        }
        }
        HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 16.dp))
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
    replyId: String,
    authorName: String,
    text: String,
    onTextChange: (String) -> Unit,
    onCancel: () -> Unit,
    // Receives the FULL built content (prose + code + media, web format).
    onSubmit: (String) -> Unit,
    attach: ReplyAttachController?,
) {
    val colors = LokipsTheme.colors
    val draft = remember(replyId) { ReplyDraftAttachments() }
    val canReply = (text.trim().isNotEmpty() || draft.hasAny) && !draft.uploading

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

        ReplyDraftPreviews(draft)

        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
            ReplyToolbar(draft = draft, attach = attach, onEmoji = { onTextChange(text + it) })
            Box(Modifier.weight(1f))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    "Cancel",
                    style = LokipsType.sans(13, FontWeight.Medium),
                    color = colors.muted,
                    modifier = Modifier
                        .clip(RoundedCornerShape(50))
                        .clickable { draft.clear(); onCancel() }
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                )
                Text(
                    "Reply",
                    style = LokipsType.sans(13, FontWeight.Bold),
                    color = colors.onBrand,
                    modifier = Modifier
                        .clip(RoundedCornerShape(50))
                        .background(if (canReply) colors.blue else colors.blueDisabled)
                        .clickable(enabled = canReply) {
                            onSubmit(draft.buildContent(text))
                            draft.clear()
                        }
                        .padding(horizontal = 14.dp, vertical = 6.dp),
                )
            }
        }
    }
}

@Composable
private fun ReplyComposer(
    replyToHandle: String,
    isSubmitting: Boolean,
    onSubmit: (String) -> Unit,
    attach: ReplyAttachController? = null,
) {
    val colors = LokipsTheme.colors
    val currentUser = LocalCurrentUser.current
    var text by remember { mutableStateOf("") }
    val draft = remember { ReplyDraftAttachments() }
    val canReply = (text.trim().isNotEmpty() || draft.hasAny) && !draft.uploading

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
                        Text("Reply to @$replyToHandle", style = LokipsType.sans(14), color = colors.muted)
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

                ReplyDraftPreviews(draft, modifier = Modifier.padding(top = 8.dp))

                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    ReplyToolbar(draft = draft, attach = attach, onEmoji = { text += it })
                    Box(Modifier.weight(1f))
                    Text(
                        "Reply",
                        style = LokipsType.sans(14, FontWeight.Bold),
                        color = colors.onBrand,
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .background(if (canReply && !isSubmitting) colors.blue else colors.blueDisabled)
                            .clickable(enabled = canReply && !isSubmitting) {
                                onSubmit(draft.buildContent(text))
                                text = ""
                                draft.clear()
                            }
                            .padding(horizontal = 18.dp, vertical = 8.dp),
                    )
                }
            }
        }
    }
}

// ── Rich-reply machinery (web-format attachments — see core/common/ReplyContent) ──

/**
 * Per-composer attachment draft: one image, one video, any number of code
 * snippets. Internal: shared with the feed's X-style reply modal
 * ([PostCardView]'s ReplyComposerSheet) so both composers use one machinery.
 */
internal class ReplyDraftAttachments {
    var imageUrl by mutableStateOf<String?>(null)
    var videoUrl by mutableStateOf<String?>(null)
    var uploading by mutableStateOf(false)
    var error by mutableStateOf<String?>(null)
    var codeSnippets by mutableStateOf(listOf<ReplyContent.CodeSnippet>())

    val hasAny: Boolean get() = imageUrl != null || videoUrl != null || codeSnippets.isNotEmpty()

    /** Prose + fenced code + media URLs joined by blank lines — the web's exact format. */
    fun buildContent(text: String): String = ReplyContent.build(
        text = text,
        images = listOfNotNull(imageUrl),
        videos = listOfNotNull(videoUrl),
        codeSnippets = codeSnippets,
    )

    fun clear() {
        imageUrl = null
        videoUrl = null
        uploading = false
        error = null
        codeSnippets = emptyList()
    }
}

/** Attach toolbar — image · video · code snippet · emoji. */
@Composable
internal fun ReplyToolbar(
    draft: ReplyDraftAttachments,
    attach: ReplyAttachController?,
    onEmoji: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    var showCode by remember { mutableStateOf(false) }
    var showEmoji by remember { mutableStateOf(false) }

    Row(verticalAlignment = Alignment.CenterVertically) {
        ReplyToolbarIcon(Icons.Outlined.Image, "Attach image", enabled = !draft.uploading) {
            attach?.pickImage(
                { draft.uploading = true; draft.error = null },
                { url, err ->
                    draft.uploading = false
                    if (url != null) draft.imageUrl = url else draft.error = err
                },
            )
        }
        ReplyToolbarIcon(Icons.Outlined.Videocam, "Attach video", enabled = !draft.uploading) {
            attach?.pickVideo(
                { draft.uploading = true; draft.error = null },
                { url, err ->
                    draft.uploading = false
                    if (url != null) draft.videoUrl = url else draft.error = err
                },
            )
        }
        ReplyToolbarIcon(Icons.Outlined.Code, "Insert code snippet") { showCode = true }
        Box {
            ReplyToolbarIcon(Icons.Outlined.Mood, "Insert emoji") { showEmoji = true }
            DropdownMenu(expanded = showEmoji, onDismissRequest = { showEmoji = false }) {
                COMMON_EMOJIS.chunked(5).forEach { row ->
                    Row {
                        row.forEach { e ->
                            Text(
                                e,
                                fontSize = 20.sp,
                                modifier = Modifier.clickable { onEmoji(e) }.padding(6.dp),
                            )
                        }
                    }
                }
            }
        }
        if (draft.uploading) {
            CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.padding(start = 4.dp).size(14.dp))
        }
    }

    if (showCode) {
        CodeEditorDialog(
            onDismiss = { showCode = false },
            onAdd = { lang, code ->
                draft.codeSnippets = draft.codeSnippets + ReplyContent.CodeSnippet(lang, code)
                showCode = false
            },
        )
    }
}

@Composable
private fun ReplyToolbarIcon(
    icon: ImageVector,
    contentDescription: String,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    Icon(
        icon,
        contentDescription,
        tint = if (enabled) LokipsTheme.colors.blue else LokipsTheme.colors.muted,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .clickable(enabled = enabled) { onClick() }
            .padding(6.dp)
            .size(18.dp),
    )
}

/** Draft previews — attached image/video thumbnails, code chips, upload error. */
@Composable
internal fun ReplyDraftPreviews(draft: ReplyDraftAttachments, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    if (draft.imageUrl == null && draft.videoUrl == null && draft.codeSnippets.isEmpty() && draft.error == null) return

    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        draft.imageUrl?.let { url ->
            Box {
                AsyncImage(
                    model = url,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.size(96.dp).clip(RoundedCornerShape(10.dp)),
                )
                DraftRemoveBadge(Modifier.align(Alignment.TopEnd)) { draft.imageUrl = null }
            }
        }
        draft.videoUrl?.let {
            Box(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(Color.Black)
                    .heightIn(min = 72.dp),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.PlayArrow, "Attached video", tint = Color.White, modifier = Modifier.size(32.dp))
                DraftRemoveBadge(Modifier.align(Alignment.TopEnd)) { draft.videoUrl = null }
            }
        }
        draft.codeSnippets.forEachIndexed { index, snippet ->
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .background(colors.hover)
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(Icons.Outlined.Code, null, tint = colors.muted, modifier = Modifier.size(14.dp))
                Text(
                    snippet.language.ifBlank { "code" },
                    style = LokipsType.mono(12),
                    color = colors.ink,
                )
                Icon(
                    Icons.Filled.Close, "Remove snippet", tint = colors.muted,
                    modifier = Modifier
                        .size(14.dp)
                        .clickable { draft.codeSnippets = draft.codeSnippets.filterIndexed { i, _ -> i != index } },
                )
            }
        }
        draft.error?.let { Text(it, style = LokipsType.sans(12), color = colors.error) }
    }
}

@Composable
private fun DraftRemoveBadge(modifier: Modifier = Modifier, onClick: () -> Unit) {
    Box(
        modifier = modifier
            .padding(4.dp)
            .clip(RoundedCornerShape(50))
            .background(Color.Black.copy(alpha = 0.6f))
            .clickable { onClick() }
            .padding(4.dp),
    ) {
        Icon(Icons.Filled.Close, "Remove", tint = Color.White, modifier = Modifier.size(12.dp))
    }
}

/**
 * Renders a reply's content in the web's rich format: fenced code → monospace
 * blocks, image URLs → inline images, video URLs → tappable dark placeholders,
 * remaining prose → the usual hashtag/mention text. Unparseable content simply
 * renders as text ([ReplyContent.parse] is tolerant).
 *
 * [fontSize] is the prose size — 14 in reply rows, 16 when a reply is the hero.
 */
@Composable
private fun ReplyRichContent(
    content: String,
    onOpenHashtag: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    modifier: Modifier = Modifier,
    fontSize: Int = 14,
) {
    val colors = LokipsTheme.colors
    val context = LocalContext.current
    val parsed = remember(content) { ReplyContent.parse(content) }

    if (!parsed.hasAttachments) {
        HashtagText(content = content, fontSize = fontSize, onHashtag = onOpenHashtag, onMention = onOpenProfile, modifier = modifier)
        return
    }

    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (parsed.text.isNotBlank()) {
            HashtagText(content = parsed.text, fontSize = fontSize, onHashtag = onOpenHashtag, onMention = onOpenProfile)
        }
        parsed.codeSnippets.forEach { snippet ->
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(colors.hover)
                    .padding(10.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                if (snippet.language.isNotEmpty() && snippet.language != "text") {
                    Text(snippet.language.uppercase(), style = LokipsType.sans(10, FontWeight.SemiBold), color = colors.muted)
                }
                Row(Modifier.horizontalScroll(rememberScrollState())) {
                    Text(snippet.code, style = LokipsType.mono(12), color = colors.ink)
                }
            }
        }
        parsed.images.forEach { url ->
            AsyncImage(
                model = url,
                contentDescription = null,
                contentScale = ContentScale.FillWidth,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 280.dp)
                    .clip(RoundedCornerShape(10.dp)),
            )
        }
        parsed.videos.forEach { url ->
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(16f / 9f)
                    .clip(RoundedCornerShape(10.dp))
                    .background(Color.Black)
                    .clickable {
                        runCatching {
                            context.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url)))
                        }
                    },
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.PlayArrow, "Play video", tint = Color.White, modifier = Modifier.size(40.dp))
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

