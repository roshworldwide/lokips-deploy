package com.lokips.android.ui.feature.feed

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.interaction.MutableInteractionSource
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.Comment
import androidx.compose.material.icons.filled.Bookmark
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.core.common.ShareLinks
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.Reply
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.components.AuthorLine
import com.lokips.android.ui.components.BotBadge
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.HashtagText
import com.lokips.android.ui.components.SubscriptionBadge
import com.lokips.android.ui.components.UserAvatar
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
    /** Set = show only this reply + its subtree (X-style reply thread view). */
    focusReplyId: String? = null,
    /** Navigate to a reply's own thread; null disables tap-to-open. */
    onOpenReplyThread: ((String) -> Unit)? = null,
    /** Opens the reels player on this post's video (feed parity). */
    onOpenVideo: (String) -> Unit = {},
    /** Opens another post — used by the tapped continuations of this thread. */
    onOpenPost: (String) -> Unit = {},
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
    /** Opens another post — a tapped continuation of this post's thread. */
    onOpenPost: (String) -> Unit = {},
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
                        // Full-post view: the POST is the hero.
                        item { PostHeader(p, onOpenProfile, onOpenHashtag, onOpenVideo = { onOpenVideo(p.id) }) }
                        // …followed by the rest of the author's thread, in order,
                        // before any replies (client 2026-08-16, issue 4: the
                        // continuation posts had nowhere to appear, so a thread
                        // read as a single post here and as loose posts in the feed).
                        items(ui.threadPosts, key = { "thread-${it.id}" }) { part ->
                            ThreadContinuationRow(
                                post = part,
                                onOpenProfile = onOpenProfile,
                                onOpenHashtag = onOpenHashtag,
                                onOpen = { onOpenPost(part.id) },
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
                                botLabel = p.authorBadgeLabel,
                                content = p.content,
                                onOpenHashtag = onOpenHashtag,
                                onOpenProfile = onOpenProfile,
                                onClick = { onOpenReplyThread?.invoke("") },
                            )
                        }
                        items(ui.ancestors, key = { "anc-${it.id}" }) { anc ->
                            AncestorRow(
                                name = anc.authorName,
                                handle = anc.authorHandle,
                                avatar = anc.authorAvatar,
                                botLabel = anc.authorBadgeLabel,
                                content = anc.content,
                                onOpenHashtag = onOpenHashtag,
                                onOpenProfile = onOpenProfile,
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
private fun PostHeader(
    post: Post,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onOpenVideo: (() -> Unit)? = null,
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
            )
            Column {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        post.authorName,
                        style = LokipsType.sans(18, FontWeight.Bold),
                        color = colors.ink,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    SubscriptionBadge(post.authorSubscriptionTier, size = 16.dp)
                    BotBadge(post.authorBadgeLabel, fontSize = 11)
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
 * One continuation post of a thread, rendered under the post it continues.
 *
 * Anatomy mirrors [AncestorRow] — avatar with a rail running up to the previous
 * part — because that IS the thread look: one author, one continuous column.
 * Each part keeps its own action bar (it is a post in its own right) and opens
 * as its own page when tapped.
 */
@Composable
private fun ThreadContinuationRow(
    post: Post,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onOpen: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(
        Modifier
            .fillMaxWidth()
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { onOpen() },
    ) {
        Row(
            Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                UserAvatar(name = post.authorName, imageUrl = post.authorAvatar, size = 40.dp)
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                AuthorLine {
                    Text(
                        post.authorName,
                        style = LokipsType.sans(15, FontWeight.SemiBold),
                        color = colors.ink,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.shrinkable(),
                    )
                    SubscriptionBadge(post.authorSubscriptionTier, size = 14.dp)
                    BotBadge(post.authorBadgeLabel)
                    Text(
                        "@${post.authorHandle}",
                        style = LokipsType.sans(13), color = colors.muted,
                        maxLines = 1, overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.shrinkable(),
                    )
                    Text("·", color = colors.muted)
                    Text(RelativeTime.short(post.createdAt), style = LokipsType.sans(13), color = colors.muted)
                }
                HashtagText(
                    content = post.content,
                    fontSize = 15,
                    onHashtag = onOpenHashtag,
                    onMention = onOpenProfile,
                )
                if (post.media.isNotEmpty()) {
                    PostMediaGallery(
                        post.media,
                        isVideo = post.mediaType == com.lokips.android.data.model.PostMediaType.VIDEO,
                    )
                }
                PostActionsBar(post, compact = true, showImpressions = false, modifier = Modifier.padding(top = 2.dp))
            }
        }
        HorizontalDivider(color = colors.border, modifier = Modifier.padding(top = 10.dp))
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
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        reply.authorName,
                        style = LokipsType.sans(16, FontWeight.Bold),
                        color = colors.ink,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false).clickable { onOpenProfile(reply.authorHandle) },
                    )
                    BotBadge(reply.authorBadgeLabel)
                }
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
        // The hero rendered raw content, so a reply whose body is an attached
        // image showed the storage URL as text instead of the picture
        // (client 2026-08-16, issue 9). Same renderer as the reply list.
        ReplyRichContent(
            content = reply.content,
            onOpenHashtag = onOpenHashtag,
            onOpenProfile = onOpenProfile,
            modifier = Modifier.padding(horizontal = 16.dp),
            fontSize = 16,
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
                // Plain link only, same as PostActionsBar (client spec 2026-08-14).
                ShareLinks.send(heroContext, ShareLinks.post(reply.postId))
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
    botLabel: String?,
    content: String,
    onOpenHashtag: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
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
            AuthorLine {
                Text(name, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.shrinkable())
                BotBadge(botLabel)
                Text("@$handle", style = LokipsType.sans(15), color = colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.shrinkable())
            }
            // Rich, like every other rendering of a reply body — an ancestor
            // that attached an image used to show its storage URL as text.
            ReplyRichContent(
                content = content,
                onOpenHashtag = onOpenHashtag,
                onOpenProfile = onOpenProfile,
                fontSize = 15,
            )
        }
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

private fun replyAudienceLabel(permission: ReplyPermission): String = when (permission) {
    ReplyPermission.EVERYONE -> "Everyone can reply"
    ReplyPermission.FOLLOWING -> "People you follow can reply"
    ReplyPermission.MENTIONED -> "Mentioned users can reply"
    ReplyPermission.VERIFIED -> "Verified accounts can reply"
}

