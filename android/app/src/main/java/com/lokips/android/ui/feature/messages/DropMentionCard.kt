package com.lokips.android.ui.feature.messages

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.lokips.android.data.model.Message
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Item 3, A2.3: "Mentioned you in their drop", as a card in the 1:1 conversation
 * with the author — Instagram's "Mentioned you in their story".
 *
 * Three states, and the middle one is the reason the block carries `available`
 * separately from the thumbnail:
 *  - **live** — the drop's thumbnail, and "Add to your drop" when the viewer may
 *    reshare it;
 *  - **gone** — a short rectangle reading "This drop is no longer available.",
 *    not tappable. Drops expire in 24 hours, so this is the state most of these
 *    messages end up in, and the message deliberately stays;
 *  - **in a pending request** — no thumbnail and no button, only the label, so a
 *    stranger cannot put an image into someone's Requests.
 *
 * The label sits above the card rather than inside it, as A2.3 draws it, and it
 * is computed per viewer: the mentioned person reads "Mentioned you in their
 * drop", the author reads "You mentioned @riya in your drop".
 */
@Composable
internal fun DropMentionCard(
    block: Message.DropMentionBlock,
    isMine: Boolean,
    /** A pending message request: the label only, per A2.3. */
    isRequest: Boolean,
    onOpenDrop: (String) -> Unit,
    onAddToYourDrop: (String) -> Unit,
    /** Item 3, D3: the "Add to your drop" button is behind `drops_reshare_v1`. */
    reshareEnabled: Boolean,
) {
    val colors = LokipsTheme.colors
    val label = dropMentionLabel(block, isMine)

    Column(
        horizontalAlignment = if (isMine) Alignment.End else Alignment.Start,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(
            label,
            style = LokipsType.sans(13),
            color = colors.muted,
            maxLines = 2,
            modifier = Modifier.widthIn(max = 200.dp),
        )

        when {
            // Nothing to show but the label (A2.3).
            !block.available || isRequest -> UnavailableDropRect(
                text = if (isRequest) label else "This drop is no longer available.",
                showText = !isRequest,
            )

            else -> Box(
                Modifier
                    .size(width = 200.dp, height = 356.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(Color.Black)
                    .border(1.dp, colors.border, RoundedCornerShape(16.dp))
                    .clickable(role = Role.Button, onClickLabel = "Open the drop") {
                        com.lokips.android.core.analytics.Analytics.track(
                            "drop_mention_card_opened", "drop_id" to block.dropId, "available" to block.available,
                        )
                        onOpenDrop(block.dropId)
                    },
            ) {
                AsyncImage(
                    model = block.thumbnailUrl,
                    contentDescription = null,
                    // The thumbnail is already a 9:16 frame; filling it keeps the
                    // card from letterboxing a portrait drop against black.
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
                if (block.kind == "video") {
                    Icon(
                        Icons.Filled.PlayArrow,
                        contentDescription = "Video",
                        tint = Color.White,
                        modifier = Modifier.align(Alignment.Center).size(40.dp),
                    )
                }
                // A2.3: only to the mentioned person, only while the drop is
                // live, only when the author's account is public. The server
                // decides all three and answers with `canReshare`.
                if (block.canReshare && reshareEnabled) {
                    Text(
                        "Add to your drop",
                        style = LokipsType.sans(15, FontWeight.SemiBold),
                        color = colors.ink,
                        textAlign = TextAlign.Center,
                        maxLines = 1,
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .padding(12.dp)
                            .fillMaxWidth()
                            .heightIn(min = 36.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(Color.White)
                            .clickable(role = Role.Button) { onAddToYourDrop(block.dropId) }
                            .padding(vertical = 8.dp),
                    )
                }
            }
        }
    }
}

/** A2.3's 200 x 120 rectangle, for a drop that has gone or a pending request. */
@Composable
private fun UnavailableDropRect(text: String, showText: Boolean) {
    val colors = LokipsTheme.colors
    Box(
        Modifier
            .size(width = 200.dp, height = 120.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(colors.hover),
        contentAlignment = Alignment.Center,
    ) {
        if (showText) {
            Text(
                text,
                style = LokipsType.sans(13),
                color = colors.muted,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(horizontal = 16.dp),
            )
        }
    }
}

/**
 * A2.3 / A4's label, per viewer. Pure, so the wording is checkable without a
 * composition — the kind of copy that is easy to get backwards between the
 * author's side and the recipient's.
 */
internal fun dropMentionLabel(block: Message.DropMentionBlock, isMine: Boolean): String {
    if (isMine) return "You mentioned @${block.mentionedHandle} in your drop"
    val event = block.eventName?.takeIf { it.isNotBlank() }
    return if (event != null) "Mentioned you in their drop in $event" else "Mentioned you in their drop"
}
