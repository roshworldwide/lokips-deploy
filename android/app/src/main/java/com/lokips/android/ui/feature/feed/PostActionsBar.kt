package com.lokips.android.ui.feature.feed

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Repeat
import androidx.compose.material.icons.outlined.BarChart
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.Share
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.core.common.ShareLinks
import com.lokips.android.data.model.Post
import com.lokips.android.ui.app.LocalFeedStore
import com.lokips.android.ui.app.LocalSendPost
import com.lokips.android.ui.components.LokipsIcons
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Engagement row under every post — port of iOS `PostActionsBar` (web's
 * UniversalPostActions): a justify-between row of reply · repost · like · share ·
 * views · save. State + mutations go through the SSOT [LocalFeedStore].
 */
@Composable
fun PostActionsBar(
    post: Post,
    modifier: Modifier = Modifier,
    onReplyTap: () -> Unit = {},
    compact: Boolean = false,
    showImpressions: Boolean = true,
) {
    val colors = LokipsTheme.colors
    val store = LocalFeedStore.current
    val context = LocalContext.current
    val sendPost = LocalSendPost.current
    val iconSize = if (compact) 15.dp else 18.dp
    val countSize = if (compact) 11 else 13

    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        // Label is "Reply" (a response to a post is a reply here); the underlying
        // `post.comments` wire field keeps its API name.
        Action(LokipsIcons.Reply, post.comments, colors.muted, iconSize, countSize, "Reply", onReplyTap)

        Action(
            icon = Icons.Filled.Repeat,
            count = post.reposts,
            tint = if (post.isReposted) colors.success else colors.muted,
            iconSize = iconSize, countSize = countSize,
            contentDescription = "Repost",
        ) { store.toggleRepost(post.id) }

        Action(
            icon = if (post.isLiked) Icons.Filled.Favorite else Icons.Outlined.FavoriteBorder,
            count = post.likes,
            tint = if (post.isLiked) colors.like else colors.muted,
            iconSize = iconSize, countSize = countSize,
            contentDescription = "Like",
        ) { store.toggleLike(post.id) }

        Action(Icons.Outlined.Share, null, colors.muted, iconSize, countSize, "Share") {
            // A post with media opens the in-app Send screen — the same one
            // Clips uses, with Copy link and WhatsApp in its header (Blank 67
            // B6 / P-c). Text-only posts keep the share sheet, with the plain
            // link only — the preview comes from the link's Open Graph unfurl,
            // not extra app-side text (client spec 2026-08-14).
            if (sendPost != null && post.media.isNotEmpty()) {
                sendPost(post)
            } else {
                ShareLinks.send(context, ShareLinks.post(post.id))
            }
        }

        if (showImpressions) {
            Action(Icons.Outlined.BarChart, post.impressions, colors.muted, iconSize, countSize, "Views") {}
        }

        Action(
            icon = if (post.isSaved) Icons.Filled.Bookmark else Icons.Outlined.BookmarkBorder,
            count = null,
            tint = if (post.isSaved) colors.blue else colors.muted,
            iconSize = iconSize, countSize = countSize,
            contentDescription = "Save",
        ) { store.toggleSave(post.id) }
    }
}

/**
 * One action atom. Shared with the REPLY action bar so a reply's row is
 * visually identical to a post's — a reply IS a post (client 2026-08-05).
 */
@Composable
internal fun Action(
    icon: ImageVector,
    count: Int?,
    tint: Color,
    iconSize: androidx.compose.ui.unit.Dp,
    countSize: Int,
    contentDescription: String? = null,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .clickable(interactionSource = MutableInteractionSource(), indication = null, onClick = onClick)
            .padding(horizontal = 6.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        androidx.compose.material3.Icon(icon, contentDescription = contentDescription, tint = tint, modifier = Modifier.size(iconSize))
        if (count != null) {
            androidx.compose.material3.Text(CompactNumber.format(count), style = LokipsType.sans(countSize), color = tint)
        }
    }
}
