package com.lokips.android.ui.feature.opinions

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.LTopic
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.components.VerifiedBadge
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * One L.Topic — shared by the Opinions list and the profile "L.Topics" tab so
 * both render identically (web `LTopicCard`). [onClick] null = the static
 * header on the topic's own page, with the description unclamped.
 */
@Composable
fun LTopicCard(topic: LTopic, onClick: (() -> Unit)?, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    val shape = RoundedCornerShape(16.dp)
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(shape)
            .border(1.dp, colors.border, shape)
            .let { if (onClick != null) it.clickable(onClick = onClick) else it }
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            UserAvatar(name = topic.creator.name, imageUrl = topic.creator.avatar, size = 36.dp)
            Column {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        topic.creator.name,
                        style = LokipsType.sans(14, FontWeight.SemiBold),
                        color = colors.ink,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (topic.creator.isVerified) VerifiedBadge(size = 13.dp)
                }
                Text("@${topic.creator.username}", style = LokipsType.sans(12), color = colors.muted, maxLines = 1)
            }
        }
        Text(topic.title, style = LokipsType.sans(17, FontWeight.Bold), color = colors.ink)
        topic.body?.takeIf { it.isNotBlank() }?.let {
            Text(
                it,
                style = LokipsType.sans(14),
                color = colors.muted,
                maxLines = if (onClick != null) 2 else Int.MAX_VALUE,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Icon(Icons.Outlined.ChatBubbleOutline, null, tint = colors.muted, modifier = Modifier.size(15.dp))
            val n = topic.opinionsCount
            Text(
                "$n ${if (n == 1) "opinion" else "opinions"} · ${RelativeTime.short(topic.createdAt)}",
                style = LokipsType.sans(13),
                color = colors.muted,
            )
        }
    }
}
