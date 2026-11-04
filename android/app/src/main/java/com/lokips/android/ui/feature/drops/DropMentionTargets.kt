package com.lokips.android.ui.feature.drops

import android.net.Uri
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.roundToInt

/**
 * The tappable layer over a drop: the people it names, and the drop it carries
 * (item 3, A2.5).
 *
 * Why these are composables with their own tap handling rather than extra cases
 * in the viewer's gesture loop: a child consumes its own tap before the loop on
 * the root `Box` sees it, so "a tap inside a target doesn't go to the next or
 * previous drop" falls out for free and the 30/70 % tap zones keep working
 * untouched everywhere else. The loop only has to learn that a tap elsewhere
 * dismisses the chip.
 *
 * Mentions are **data, not pixels** — a drop carries a `mentions` list and the
 * viewer draws it, so one mention behaves the same on a photo and a video and
 * stays tappable on both. A reshared drop is the opposite: it is already baked
 * into the uploaded photo, so nothing is drawn for it, only somewhere to tap.
 */

/** Whose profile a chip would open, and where the finger landed (stage pixels). */
internal data class DropChipTarget(
    val handle: String,
    val name: String?,
    val avatarUrl: String?,
    val at: Offset,
    /** The account the chip opens. Only for tracking (`profile_viewed.viewed_user_id`); blank when unknown. */
    val userId: String = "",
    /** True for the reshared card's chip, false for a mention pill (`drop_tag_chip_shown.target`). */
    val reshare: Boolean = false,
)

/** Radians (the wire format, item 3 C1) → degrees (what `graphicsLayer` takes). */
private const val DEGREES_PER_RADIAN = 57.29578f

/**
 * A2.1's pill: white at 95 %, the handle in Lokips blue, semibold, with a soft
 * shadow. Sized to the **media** rather than the screen — 4.5 % of the frame's
 * width, times the mention's own scale — so a drop reads the same on a small
 * phone and on a tablet.
 */
@Composable
private fun MentionPill(handle: String, fontSizePx: Float, modifier: Modifier = Modifier) {
    val density = LocalDensity.current
    Text(
        "@$handle",
        color = DropsPalette.Blue,
        fontSize = with(density) { fontSizePx.toSp() },
        fontWeight = FontWeight.SemiBold,
        maxLines = 1,
        modifier = modifier
            .shadow(6.dp, RoundedCornerShape(percent = 50), clip = false)
            .clip(RoundedCornerShape(percent = 50))
            .background(DropsPalette.Paper.copy(alpha = 0.95f))
            // 0.6em / 0.35em, so the capsule grows with the text (A2.1).
            .padding(
                horizontal = with(density) { (fontSizePx * 0.6f).toDp() },
                vertical = with(density) { (fontSizePx * 0.35f).toDp() },
            ),
    )
}

/**
 * Draws and makes tappable every mention on [segment].
 *
 * Must fill the **media's own box**, not the screen: positions are fractions of
 * the frame, so a layer sized to anything else puts every pill in the wrong
 * place.
 *
 * A drop posted by an older build of this app carries its mentions as
 * [MentionSticker]s in `stickers` instead, and those still draw through
 * `StickerStage`. They are not tappable — the one thing that cannot be fixed
 * after the fact — and they are not drawn twice, because this layer reads only
 * `mentions`.
 */
@Composable
internal fun DropMentionLayer(
    segment: DropSegment,
    onTap: (DropChipTarget) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (segment.mentions.isEmpty()) return
    BoxWithConstraints(modifier) {
        val density = LocalDensity.current
        val stageW = with(density) { maxWidth.toPx() }
        val stageH = with(density) { maxHeight.toPx() }
        // A2.1: 4.5 % of the media's width, before the mention's own scale.
        val baseFont = stageW * 0.045f
        segment.mentions.forEach { mention ->
            key(mention.userId, mention.handle) {
                var size by remember { mutableStateOf(IntSize.Zero) }
                val cx = mention.x * stageW
                val cy = mention.y * stageH
                MentionPill(
                    handle = mention.handle,
                    fontSizePx = baseFont,
                    modifier = Modifier
                        .onSizeChanged { size = it }
                        // `offset` positions the top-left, and the scale and
                        // rotation in graphicsLayer happen about the box's own
                        // centre — which is what keeps the pill on its anchor.
                        .offset {
                            IntOffset(
                                (cx - size.width / 2f).roundToInt(),
                                (cy - size.height / 2f).roundToInt(),
                            )
                        }
                        .graphicsLayer(
                            scaleX = mention.scale,
                            scaleY = mention.scale,
                            rotationZ = mention.rotation * DEGREES_PER_RADIAN,
                        )
                        // B4: TalkBack reaches the pill and its click shows the chip.
                        .semantics {
                            contentDescription = "@${mention.handle}, mentioned"
                            onClick {
                                onTap(DropChipTarget(mention.handle, mention.name, mention.avatarUri, Offset(cx, cy), userId = mention.userId))
                                true
                            }
                        }
                        .pointerInput(mention.userId, cx, cy, size) {
                            detectTapGestures { local ->
                                // The finger in stage pixels: the pill's
                                // top-left plus where in the pill it landed.
                                onTap(
                                    DropChipTarget(
                                        handle = mention.handle,
                                        name = mention.name,
                                        avatarUrl = mention.avatarUri,
                                        at = Offset(
                                            cx - size.width / 2f + local.x,
                                            cy - size.height / 2f + local.y,
                                        ),
                                        userId = mention.userId,
                                    ),
                                )
                            }
                        },
                )
            }
        }
    }
}

/**
 * An invisible target over the reshared drop's card (A2.5), opening the
 * **original author's** chip.
 *
 * Place it *before* [DropMentionLayer] in the same parent, so a mention sitting
 * on top of the card wins the tap — A2.5's precedence rule, expressed as draw
 * order rather than as a comparison.
 */
@Composable
internal fun DropReshareTarget(
    segment: DropSegment,
    onTap: (DropChipTarget) -> Unit,
    modifier: Modifier = Modifier,
) {
    val reshare = segment.reshare ?: return
    BoxWithConstraints(modifier) {
        val density = LocalDensity.current
        val stageW = with(density) { maxWidth.toPx() }
        val stageH = with(density) { maxHeight.toPx() }
        val left = reshare.rect.x * stageW
        val top = reshare.rect.y * stageH
        Box(
            Modifier
                .offset { IntOffset(left.roundToInt(), top.roundToInt()) }
                .size(maxWidth * reshare.rect.w, maxHeight * reshare.rect.h)
                .graphicsLayer(rotationZ = reshare.rotation * DEGREES_PER_RADIAN)
                .semantics {
                    contentDescription = "Drop by @${reshare.handle}. Opens the drop."
                    onClick {
                        onTap(
                            DropChipTarget(
                                reshare.handle, reshare.name, reshare.avatarUri,
                                Offset(
                                    left + stageW * reshare.rect.w / 2f,
                                    top + stageH * reshare.rect.h / 2f,
                                ),
                                userId = reshare.authorId,
                                reshare = true,
                            ),
                        )
                        true
                    }
                }
                .pointerInput(reshare.dropId) {
                    detectTapGestures { local ->
                        onTap(
                            DropChipTarget(
                                handle = reshare.handle,
                                name = reshare.name,
                                avatarUrl = reshare.avatarUri,
                                at = Offset(left + local.x, top + local.y),
                                userId = reshare.authorId,
                                reshare = true,
                            ),
                        )
                    }
                },
        )
    }
}

/**
 * A2.5's chip: a capsule above the tap point, naming whose profile it opens.
 *
 * Kept 16 dp inside the edges and flipped below the finger when there is no
 * room above — a mention near the top of a drop would otherwise put its chip
 * off-screen, which is where a fixed offset always fails. It stays invisible
 * until measured, because its own width decides where it sits.
 */
@Composable
internal fun DropProfileChip(
    target: DropChipTarget,
    onOpenProfile: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    BoxWithConstraints(modifier) {
        val density = LocalDensity.current
        val stageW = with(density) { maxWidth.toPx() }
        val stageH = with(density) { maxHeight.toPx() }
        val margin = with(density) { 16.dp.toPx() }
        val gap = with(density) { 10.dp.toPx() }

        var size by remember { mutableStateOf(IntSize.Zero) }
        var shown by remember { mutableStateOf(false) }
        LaunchedEffect(Unit) { shown = true }
        val measured = size != IntSize.Zero
        val appear by animateFloatAsState(
            targetValue = if (shown && measured) 1f else 0f,
            animationSpec = tween(150),
            label = "dropChip",
        )

        val above = target.at.y - gap - size.height
        val top = (if (above >= margin) above else target.at.y + gap)
            .coerceIn(margin, (stageH - size.height - margin).coerceAtLeast(margin))
        val left = (target.at.x - size.width / 2f)
            .coerceIn(margin, (stageW - size.width - margin).coerceAtLeast(margin))

        Row(
            Modifier
                .onSizeChanged { size = it }
                .offset { IntOffset(left.roundToInt(), top.roundToInt()) }
                .graphicsLayer(
                    alpha = appear,
                    scaleX = 0.9f + 0.1f * appear,
                    scaleY = 0.9f + 0.1f * appear,
                )
                .height(40.dp)
                .shadow(8.dp, RoundedCornerShape(percent = 50), clip = false)
                .clip(RoundedCornerShape(percent = 50))
                // A2.5 asks for black at 72 % with a blur. Android has no cheap
                // backdrop blur, so this is the stage colour at 88 % — the same
                // substitution the composer's frosted tool panel makes.
                .background(DropsPalette.Stage.copy(alpha = 0.88f))
                .pointerInput(target.handle) {
                    detectTapGestures { onOpenProfile(target.handle) }
                }
                .padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            DropAvatar(
                target.avatarUrl?.let(Uri::parse),
                target.name ?: target.handle,
                Modifier.size(26.dp).clip(CircleShape),
                fontSize = 11.sp,
            )
            Text(
                "@${target.handle}",
                color = DropsPalette.Paper,
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
            )
            Icon(
                Icons.AutoMirrored.Filled.KeyboardArrowRight,
                contentDescription = "View @${target.handle}'s profile",
                tint = DropsPalette.Paper.copy(alpha = 0.8f),
                modifier = Modifier.size(18.dp),
            )
        }
    }
}
