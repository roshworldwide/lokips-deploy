package com.lokips.android.ui.feature.feed

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.data.model.User
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Compact "Who to follow" card — a few suggested users with a Follow action.
 * Port of the iOS `SocialDiscoverSection` who-to-follow card.
 *
 * In the Android Social feed this is interleaved after every 10th post (see
 * `FeedScreen`), not shown once at the top. Trending is intentionally NOT part of
 * the feed — it lives only in the Search section.
 */
@Composable
fun WhoToFollowCard(
    onOpenProfile: (String) -> Unit,
    modifier: Modifier = Modifier,
    // Null under inspection/screenshot rendering so the card renders without a Hilt host.
    viewModel: DiscoverViewModel? =
        if (androidx.compose.ui.platform.LocalInspectionMode.current) null
        else hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val suggested = viewModel?.suggested?.collectAsStateWithLifecycle()?.value ?: emptyList()
    val followed = viewModel?.followed?.collectAsStateWithLifecycle()?.value ?: emptySet()
    val requested = viewModel?.requested?.collectAsStateWithLifecycle()?.value ?: emptySet()

    Column(
        modifier = modifier.padding(start = 12.dp, end = 12.dp, top = 8.dp, bottom = 4.dp),
    ) {
        DiscoverCard("Who to follow") {
            if (suggested.isEmpty()) {
                Text("No suggestions right now", style = LokipsType.sans(14), color = colors.muted)
            } else {
                suggested.forEach { user ->
                    SuggestionRow(
                        user = user,
                        isFollowing = user.id in followed,
                        isRequested = user.id in requested,
                        onOpenProfile = { onOpenProfile(user.username) },
                        onToggleFollow = { viewModel?.toggleFollow(user) },
                    )
                }
            }
        }
    }
}

@Composable
private fun DiscoverCard(title: String, content: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(colors.surface)
            .border(1.dp, colors.border, RoundedCornerShape(14.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(title, style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
        content()
    }
}

@Composable
private fun SuggestionRow(
    user: User,
    isFollowing: Boolean,
    isRequested: Boolean,
    onOpenProfile: () -> Unit,
    onToggleFollow: () -> Unit,
) {
    val colors = LokipsTheme.colors
    // A pending request to a private account is outlined like "Following".
    val outlined = isFollowing || isRequested
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(
            modifier = Modifier.weight(1f).clickable { onOpenProfile() },
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            UserAvatar(user.name, user.avatar, size = 40.dp)
            Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(user.name, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink, maxLines = 1)
                Text("@${user.username}", style = LokipsType.sans(12), color = colors.muted, maxLines = 1)
            }
        }
        Text(
            text = when {
                isFollowing -> "Following"
                isRequested -> "Requested"
                else -> "Follow"
            },
            style = LokipsType.sans(13, FontWeight.Bold),
            color = if (outlined) colors.ink else colors.onBrand,
            modifier = Modifier
                .clip(RoundedCornerShape(50))
                .background(if (outlined) Color.Transparent else colors.blue)
                .border(1.dp, if (outlined) colors.border else Color.Transparent, RoundedCornerShape(50))
                .clickable { onToggleFollow() }
                .padding(horizontal = 14.dp, vertical = 6.dp),
        )
    }
}
