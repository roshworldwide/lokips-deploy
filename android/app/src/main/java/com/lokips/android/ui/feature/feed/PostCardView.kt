package com.lokips.android.ui.feature.feed

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.findRootCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.PostPoll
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
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Single feed-row post — port of iOS `PostCardView`. The most-seen surface, so
 * layout/spacing/colors mirror iOS exactly. The card receives a [Post] resolved
 * from the SSOT [LocalFeedStore], so optimistic engagement anywhere reflects here.
 *
 * Tap opens the post; DOUBLE-tap likes it (client 2026-08-16), with a heart
 * over the card confirming the gesture.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun PostCardView(
    post: Post,
    modifier: Modifier = Modifier,
    onOpenDetail: (Post) -> Unit = {},
    onOpenProfile: (String) -> Unit = {},
    onOpenHashtag: (String) -> Unit = {},
    // Tapping a video's media area opens the reels player on that video.
    onOpenVideo: (Post) -> Unit = {},
    // Feed autoplay: the feed's shared inline player, non-null only while this
    // post is the active (predominantly visible) video. Default keeps previews,
    // screenshot tests and non-feed hosts on the static poster.
    inlineVideoPlayer: androidx.media3.common.Player? = null,
    // Profile-only: draws the "📌 Pinned" marker above the post header.
    showPinBadge: Boolean = false,
    // Actions needing a repo (follow / reply-permission / reply-submit). Null under
    // inspection/screenshot rendering so the card renders without a Hilt host.
    actionsVm: PostCardActionsViewModel? =
        if (androidx.compose.ui.platform.LocalInspectionMode.current) null
        else androidx.hilt.navigation.compose.hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val store = LocalFeedStore.current
    var showFullText by remember { mutableStateOf(false) }
    var showReplyComposer by remember { mutableStateOf(false) }
    // Incremented per double-tap; `key()` on it restarts the heart animation so
    // a second double-tap replays rather than being swallowed mid-flight.
    var likeBurst by remember { mutableIntStateOf(0) }

    // An impression tells the server this post was SEEN, which keeps it out of
    // the viewer's next social feed — so it must mean on screen, not merely
    // composed (a LazyColumn also composes the upcoming row ahead of scrolling).
    // FeedStore logs each post once per feed. Reported as the card COMES on
    // screen, not on every scroll frame: a failed report is forgotten so it
    // can be retried, and that retry waits for the card's next appearance
    // instead of firing a request per frame while the network is down.
    val impression = remember(post.id) { ImpressionLatch() }
    Box(modifier.fillMaxWidth().onGloballyPositioned { coords ->
        val onScreen = isMostlyOnScreen(coords)
        if (onScreen && !impression.onScreen) store.recordImpression(post.id)
        impression.onScreen = onScreen
    }) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .combinedClickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onDoubleClick = {
                    // Double-tap LIKES, and only ever likes. Toggling here would
                    // mean a second double-tap silently undoes the first, which
                    // is not what the gesture means anywhere it's used.
                    if (!post.isLiked) store.toggleLike(post.id)
                    likeBurst++
                },
                onClick = { onOpenDetail(post) },
            ),
    ) {
        if (showPinBadge) {
            Text(
                "📌 Pinned",
                style = LokipsType.sans(12, FontWeight.SemiBold),
                color = colors.muted,
                modifier = Modifier.padding(start = 12.dp, top = 8.dp),
            )
        }

        // Web CardHeader mobile override: padding 10px 12px 0 12px.
        Header(post, onOpenProfile, actionsVm, modifier = Modifier.padding(start = 12.dp, end = 12.dp, top = 10.dp))

        // Web CardContent mobile override: padding 2px 12px 8px 12px (text hugs author row).
        BodyText(
            post = post,
            showFullText = showFullText,
            onShowMore = { showFullText = true },
            onShowLess = { showFullText = false },
            onOpenHashtag = onOpenHashtag,
            onOpenProfile = onOpenProfile,
            modifier = Modifier.padding(start = 12.dp, end = 12.dp, top = 2.dp),
        )

        post.poll?.let { initial ->
            PollBlock(
                postId = post.id,
                initial = initial,
                actionsVm = actionsVm,
                modifier = Modifier.padding(start = 12.dp, end = 12.dp, top = 10.dp),
            )
        }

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

        // Web: CardContent pb (8) + CardFooter px-3 py-2 (top 8, bottom 8) → 16 above, 8 below.
        PostActionsBar(
            post = post,
            onReplyTap = { showReplyComposer = true },
            modifier = Modifier.padding(start = 12.dp, end = 12.dp, top = 16.dp, bottom = 8.dp),
        )

        // Web card is border-b border-border/50.
        HorizontalDivider(thickness = 1.dp, color = colors.border.copy(alpha = 0.5f))
    }

        if (likeBurst > 0) {
            key(likeBurst) { LikeBurst(Modifier.align(Alignment.Center)) }
        }
    }

    // A reply that fails after the modal has closed still gets reported — once,
    // as a sentence (web parity: the modal closes immediately on submit).
    val toast = LocalToastController.current
    val replyError = actionsVm?.replyError?.collectAsStateWithLifecycle()?.value
    LaunchedEffect(replyError) {
        val message = replyError ?: return@LaunchedEffect
        toast.show(message)
        actionsVm?.clearReplyError()
    }

    if (showReplyComposer) {
        // The X-style reply composer (web XReplyModal) — replies are READ on the
        // post page; the card's reply button only writes.
        XReplyModal(
            post = post,
            actionsVm = actionsVm,
            onDismiss = { showReplyComposer = false },
        )
    }
}

/**
 * A post's poll. Buttons until this account votes, then a result bar per
 * option with the tally the server just returned — voting again moves the
 * existing vote rather than adding one, so the buttons stay live afterwards.
 *
 * Posts carrying a poll rendered as bare text before this existed: the field
 * was simply absent from the client's model, so a poll created on web looked
 * like an empty post in the app.
 */
@Composable
private fun PollBlock(
    postId: String,
    initial: PostPoll,
    actionsVm: PostCardActionsViewModel?,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    val scope = rememberCoroutineScope()
    // Seeded from the post and replaced by whatever the vote call returns, so
    // the tally on screen is the server's and never a local guess.
    var poll by remember(postId, initial) { mutableStateOf(initial) }
    var voting by remember(postId) { mutableStateOf(false) }

    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        poll.options.forEachIndexed { index, label ->
            val isMine = poll.myVote == index
            val percent = poll.percentAt(index)
            Box(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(8.dp))
                    .background(colors.surface)
                    .border(
                        1.dp,
                        if (isMine) colors.blue else colors.border,
                        RoundedCornerShape(8.dp),
                    )
                    .clickable(enabled = !voting && actionsVm != null) {
                        voting = true
                        scope.launch {
                            actionsVm?.votePoll(postId, index)?.let { poll = it }
                            voting = false
                        }
                    },
            ) {
                // The filled portion sits behind the label rather than beside
                // it, so a long option never squeezes the bar out of view.
                if (poll.hasVoted) {
                    Box(
                        Modifier
                            .matchParentSize()
                            .fillMaxWidth(percent / 100f)
                            .background(colors.blue.copy(alpha = if (isMine) 0.22f else 0.10f)),
                    )
                }
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        label,
                        style = LokipsType.sans(14, if (isMine) FontWeight.SemiBold else FontWeight.Normal),
                        color = colors.ink,
                        modifier = Modifier.weight(1f),
                    )
                    if (poll.hasVoted) {
                        Text(
                            "$percent%",
                            style = LokipsType.sans(13, FontWeight.SemiBold),
                            color = if (isMine) colors.blue else colors.muted,
                        )
                    }
                }
            }
        }
        Text(
            when (poll.totalVotes) {
                0 -> "No votes yet"
                1 -> "1 vote"
                else -> "${poll.totalVotes} votes"
            },
            style = LokipsType.sans(12, FontWeight.Normal),
            color = colors.muted,
        )
    }
}

/**
 * The heart that pops over a post on double-tap. Purely feedback — the like
 * itself is already optimistic in [com.lokips.android.store.FeedStore], so this
 * only has to confirm the gesture registered.
 *
 * Rendered inside `key(burstCount)`, so each double-tap composes a fresh copy
 * and replays from the start instead of joining an animation already running.
 */
@Composable
private fun LikeBurst(modifier: Modifier = Modifier) {
    val scale = remember { Animatable(0.4f) }
    val alpha = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        launch {
            alpha.animateTo(1f, tween(90))
            delay(280)
            alpha.animateTo(0f, tween(240))
        }
        // Overshoot on the way in, then drift out as it fades.
        scale.animateTo(1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessLow))
        scale.animateTo(1.25f, tween(280))
    }
    Icon(
        Icons.Filled.Favorite,
        null,
        tint = LokipsTheme.colors.like,
        modifier = modifier
            .size(92.dp)
            .scale(scale.value)
            .alpha(alpha.value),
    )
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
                        // Server-side pin (users.pinned_post_id) — the profile lifts it to the top.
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

/** "Post Impressions" dialog — port of MeatballMenu's impressions modal. */
/** Web-parity report modal: same reason list, sent to `POST /posts/:id/report`. */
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

/** "Who can reply?" dialog — port of MeatballMenu's reply-settings modal. */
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

/**
 * Whether the card counts as seen: its window bounds (already clipped to the
 * scrolling list's viewport) cover at least half of it — or, for a card taller
 * than the screen, at least half the screen.
 */
private fun isMostlyOnScreen(coords: LayoutCoordinates): Boolean {
    val visible = coords.boundsInWindow()
    return isMostlyVisible(visible.width, visible.height, coords.size.height, coords.findRootCoordinates().size.height)
}

/** Whether the card was on screen at its last layout pass (not state: layout-only). */
private class ImpressionLatch {
    var onScreen = false
}

/** The pure half-visible rule behind [isMostlyOnScreen] (sizes in px). */
internal fun isMostlyVisible(visibleWidth: Float, visibleHeight: Float, height: Int, screenHeight: Int): Boolean {
    if (height <= 0 || screenHeight <= 0 || visibleWidth <= 0f || visibleHeight <= 0f) return false
    return visibleHeight >= 0.5f * minOf(height, screenHeight)
}

private data class ContentSegment(val text: String, val isCode: Boolean, val language: String)

/** Splits ```fenced``` code blocks out of the body — port of iOS parseContentSegments. */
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
