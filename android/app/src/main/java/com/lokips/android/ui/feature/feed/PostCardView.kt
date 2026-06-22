package com.lokips.android.ui.feature.feed

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.Post
import com.lokips.android.store.BlockedAccount
import com.lokips.android.ui.app.LocalAccountBlockStore
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.app.LocalFeedStore
import com.lokips.android.ui.components.HashtagText
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Single feed-row post — port of iOS `PostCardView`. The most-seen surface, so
 * layout/spacing/colors mirror iOS exactly. The card receives a [Post] resolved
 * from the SSOT [LocalFeedStore], so optimistic engagement anywhere reflects here.
 */
@Composable
fun PostCardView(
    post: Post,
    modifier: Modifier = Modifier,
    onOpenDetail: (Post) -> Unit = {},
    onOpenProfile: (String) -> Unit = {},
    onOpenHashtag: (String) -> Unit = {},
) {
    val colors = LokipsTheme.colors
    val store = LocalFeedStore.current
    var showFullText by remember { mutableStateOf(false) }

    androidx.compose.runtime.LaunchedEffect(post.id) { store.recordImpression(post.id) }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {
                onOpenDetail(post)
            },
    ) {
        Header(post, onOpenProfile, modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp))

        BodyText(
            post = post,
            showFullText = showFullText,
            onShowMore = { showFullText = true },
            onOpenHashtag = onOpenHashtag,
            onOpenProfile = onOpenProfile,
            modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 6.dp),
        )

        if (post.media.isNotEmpty()) {
            PostMediaGallery(
                media = post.media,
                isVideo = post.mediaType == com.lokips.android.data.model.PostMediaType.VIDEO,
                modifier = Modifier.padding(top = 10.dp),
            )
        }

        PostActionsBar(
            post = post,
            onReplyTap = { onOpenDetail(post) },
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
        )

        HorizontalDivider(thickness = 1.dp, color = colors.border)
    }
}

@Composable
private fun Header(
    post: Post,
    onOpenProfile: (String) -> Unit,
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
                Text("@${post.authorHandle}", style = LokipsType.sans(14), color = colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text("·", color = colors.muted.copy(alpha = 0.5f))
                Text(RelativeTime.short(post.createdAt), style = LokipsType.sans(13), color = colors.muted, maxLines = 1)
            }
        }
        MeatballMenu(post)
    }
}

@Composable
private fun MeatballMenu(post: Post) {
    val colors = LokipsTheme.colors
    val store = LocalFeedStore.current
    val blockStore = LocalAccountBlockStore.current
    val toast = LocalToastController.current
    val currentUser = LocalCurrentUser.current
    val isOwn = currentUser?.id == post.userId
    var open by remember { mutableStateOf(false) }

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
            } else {
                DropdownMenuItem(
                    text = { Text("Hide this post", color = colors.ink) },
                    onClick = { open = false; store.remove(post.id); toast.show("Post hidden") },
                )
                DropdownMenuItem(
                    text = { Text("Mute @${post.authorHandle}", color = colors.ink) },
                    onClick = {
                        open = false
                        blockStore.mute(BlockedAccount(post.userId, post.authorName, post.authorHandle, post.authorAvatar))
                        store.remove(post.id)
                        toast.show("You won't see posts from @${post.authorHandle}")
                    },
                )
                DropdownMenuItem(
                    text = { Text("Block @${post.authorHandle}", color = colors.error) },
                    onClick = {
                        open = false
                        blockStore.block(BlockedAccount(post.userId, post.authorName, post.authorHandle, post.authorAvatar))
                        store.remove(post.id)
                        toast.show("Blocked @${post.authorHandle}")
                    },
                )
                DropdownMenuItem(
                    text = { Text("Report post", color = colors.error) },
                    onClick = { open = false; store.remove(post.id); toast.show("Reported — thanks, we'll review this.") },
                )
            }
        }
    }
}

@Composable
private fun BodyText(
    post: Post,
    showFullText: Boolean,
    onShowMore: () -> Unit,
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
            if (isLong && !showFullText) {
                Text(
                    "Show more",
                    style = LokipsType.sans(15, FontWeight.Medium),
                    color = colors.blue,
                    modifier = Modifier.clickable(remember { MutableInteractionSource() }, null) { onShowMore() },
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
