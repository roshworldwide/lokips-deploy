package com.lokips.android.ui.feature.messages

import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Reply
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Poll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.draw.drawWithContent
import com.lokips.android.data.model.Message
import com.lokips.android.ui.feature.search.cssText
import com.lokips.android.ui.theme.LokipsTheme
import kotlinx.coroutines.launch
import java.io.File

/**
 * Messages v2 callbacks and flags, bundled so [ConversationContent]'s screenshot
 * tests can take the no-op default. Flags are read once by [ConversationScreen].
 */
internal class MessageV2Handlers(
    val onVote: (Message, List<String>) -> Unit = { _, _ -> },
    val loadVoters: suspend (Message, String) -> List<Message.Voter> = { _, _ -> emptyList() },
    val onOpenFile: (Message) -> Unit = {},
    val voiceFile: suspend (Message) -> File? = { null },
    val onReact: (Message, String) -> Unit = { _, _ -> },
    val onClosePoll: (Message) -> Unit = {},
    /** `messages_actions_v2`: the WhatsApp-style overlay instead of the bottom sheet. */
    val actionsOverlay: Boolean = false,
    /** `messages_reactions`: the quick reaction bar inside that overlay. */
    val reactions: Boolean = false,
    /** Item 3, A2.3: a `drop_mention` card was tapped — open the viewer on it. */
    val onOpenDrop: (String) -> Unit = {},
    /** Item 3, A2.4: "Add to your drop" — open the composer in reshare mode. */
    val onAddToYourDrop: (String) -> Unit = {},
    /** `drops_reshare_v1`: whether that button is offered at all. */
    val reshare: Boolean = false,
    /**
     * A pending message request. The card then shows its label only — no
     * thumbnail and no button (item 3, A2.3), so a stranger cannot put an image
     * into someone's Requests.
     */
    val isRequest: Boolean = false,
    /** A10: "Not sent. Tap to retry." — sends again with the same `clientId`, so it never lands twice. */
    val onRetry: (Message) -> Unit = {},
    /** A10: "Cancel" on a message that is still sending or failed. */
    val onCancelSend: (Message) -> Unit = {},
)

/** A row of the long-press menu (item 4, A5), in menu order. */
internal enum class MessageAction(val label: String, val destructive: Boolean) {
    REPLY("Reply", false),
    COPY("Copy", false),
    END_POLL("End poll", false),
    /** A message still sending (A10): stops the upload and removes the bubble. */
    CANCEL("Cancel", false),
    DELETE_FOR_ME("Delete for me", true),
    DELETE_FOR_EVERYONE("Delete for everyone", true),
}

/** Where the overlay's three pieces go, in the overlay's own pixels. */
internal data class ActionsLayout(
    val barX: Int,
    val barY: Int,
    val bubbleY: Int,
    /** The lifted message's height on screen: its own, or less when it's cut to fit (A3). */
    val bubbleHeight: Int,
    val menuX: Int,
    val menuY: Int,
)

/**
 * Item 4, A3: bar, 8 gap, message, 8 gap, menu, lined up with the bubble's side
 * and kept [edge] in from the screen; the whole stack shifts to fit between the
 * safe area's top and bottom, and a message too tall for what's left is cut.
 * [barHeight] is 0 when there's no reaction bar.
 */
internal fun layoutActions(
    bubble: Rect,
    isMine: Boolean,
    barWidth: Int,
    barHeight: Int,
    menuWidth: Int,
    menuHeight: Int,
    screenWidth: Int,
    safeTop: Int,
    safeBottom: Int,
    edge: Int,
    gap: Int,
): ActionsLayout {
    val above = if (barHeight > 0) barHeight + gap else 0
    val fixed = above + gap + menuHeight
    val bubbleHeight = minOf(bubble.height.toInt(), safeBottom - safeTop - 2 * edge - fixed).coerceAtLeast(0)
    val stack = fixed + bubbleHeight
    val lowest = safeBottom - edge - stack
    val top = (bubble.top.toInt() - above).coerceAtMost(lowest).coerceAtLeast(safeTop + edge)
    fun x(width: Int): Int {
        val wanted = if (isMine) bubble.right.toInt() - width else bubble.left.toInt()
        return wanted.coerceAtMost(screenWidth - edge - width).coerceAtLeast(edge)
    }
    val bubbleY = top + above
    return ActionsLayout(x(barWidth), top, bubbleY, bubbleHeight, x(menuWidth), bubbleY + bubbleHeight + gap)
}

/**
 * Item 4: the chat blurs (done by the caller, API 31+) under a scrim; the pressed
 * bubble is drawn again at [bubbleBounds], lifted to 1.02, with the quick
 * reactions above it and the menu below. Tap outside (or on the message), back
 * or a swipe down on the menu closes it; an action runs once it has gone (A2).
 */
@Composable
internal fun MessageActionsOverlay(
    /** The bubble (plus its reaction pill's overhang), in this overlay's coordinates, unclipped. */
    bubbleBounds: Rect,
    /** This overlay's bounds in the window, to take the system bars out of it. */
    area: Rect,
    isMine: Boolean,
    /** The viewer's current reaction, or null. */
    mine: String?,
    showReactions: Boolean,
    actions: List<MessageAction>,
    onReact: (String) -> Unit,
    onAction: (MessageAction) -> Unit,
    onDismiss: () -> Unit,
    bubble: @Composable () -> Unit,
) {
    val colors = LokipsTheme.colors
    val haptic = LocalHapticFeedback.current
    val keyboard = LocalSoftwareKeyboardController.current
    val windowHeight = LocalView.current.rootView.height
    val scope = rememberCoroutineScope()
    val shown = remember { Animatable(0f) }
    val cut = remember { BooleanArray(1) }
    val safe = WindowInsets.safeDrawing

    LaunchedEffect(Unit) {
        keyboard?.hide()
        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
        shown.animateTo(1f, spring(dampingRatio = 0.75f, stiffness = Spring.StiffnessMediumLow))
    }
    // Close first (180 ms), then act — so a confirmation opens over the chat, not the overlay.
    fun close(then: () -> Unit = {}) {
        scope.launch {
            shown.animateTo(0f, tween(180))
            onDismiss()
            then()
        }
    }
    BackHandler { close() }

    val p = shown.value
    val scrim = when {
        Build.VERSION.SDK_INT < 31 -> 0.45f
        colors.isDark -> 0.35f
        else -> 0.10f
    }
    Layout(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = scrim * p.coerceIn(0f, 1f)))
            .clickable(remember { MutableInteractionSource() }, indication = null) { close() },
        content = {
            if (showReactions) {
                ReactionBar(mine, p, isMine) { emoji ->
                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    close { onReact(emoji) }
                }
            }
            LiftedBubble(p, isMine, cut, onTap = { close() }, bubble = bubble)
            ActionMenu(actions, p, isMine, onPick = { action -> close { onAction(action) } }, onSwipeDown = { close() })
        },
    ) { measurables, constraints ->
        val loose = Constraints(maxWidth = constraints.maxWidth, maxHeight = constraints.maxHeight)
        val bar = if (showReactions) measurables.first().measure(loose) else null
        val menu = measurables.last().measure(loose)
        val spot = layoutActions(
            bubble = bubbleBounds,
            isMine = isMine,
            barWidth = bar?.width ?: 0,
            barHeight = bar?.height ?: 0,
            menuWidth = menu.width,
            menuHeight = menu.height,
            screenWidth = constraints.maxWidth,
            safeTop = (safe.getTop(this) - area.top.toInt()).coerceAtLeast(0),
            safeBottom = constraints.maxHeight - (safe.getBottom(this) - (windowHeight - area.bottom.toInt())).coerceAtLeast(0),
            edge = 12.dp.roundToPx(),
            gap = 8.dp.roundToPx(),
        )
        cut[0] = spot.bubbleHeight < bubbleBounds.height.toInt()
        val lifted = measurables[if (showReactions) 1 else 0]
            .measure(Constraints.fixed(bubbleBounds.width.toInt().coerceAtLeast(0), spot.bubbleHeight))
        layout(constraints.maxWidth, constraints.maxHeight) {
            bar?.place(spot.barX, spot.barY)
            // Shifted to fit (A3), easing from (and back to) where it sat in the list.
            val fromY = bubbleBounds.top.toInt()
            lifted.place(bubbleBounds.left.toInt(), fromY + ((spot.bubbleY - fromY) * p).toInt())
            menu.place(spot.menuX, spot.menuY)
        }
    }
}

/**
 * The same bubble, 1.02 with a soft shadow, not interactive (a tap closes). A
 * message cut to fit ([cut], set at measure time) fades out over its last 40 dp.
 */
@Composable
private fun LiftedBubble(progress: Float, isMine: Boolean, cut: BooleanArray, onTap: () -> Unit, bubble: @Composable () -> Unit) {
    Box(
        Modifier
            .graphicsLayer {
                val s = 1f + 0.02f * progress
                scaleX = s
                scaleY = s
                shadowElevation = 16.dp.toPx() * progress.coerceIn(0f, 1f)
                shape = RoundedCornerShape(20.dp)
                transformOrigin = TransformOrigin(if (isMine) 1f else 0f, 0.5f)
                // Offscreen so the fade below can erase, and so a cut message stops at its box.
                compositingStrategy = CompositingStrategy.Offscreen
            }
            .drawWithContent {
                drawContent()
                if (cut[0]) {
                    val fade = 40.dp.toPx()
                    drawRect(
                        Brush.verticalGradient(listOf(Color.Black, Color.Transparent), startY = size.height - fade, endY = size.height),
                        topLeft = Offset(0f, size.height - fade),
                        blendMode = BlendMode.DstIn,
                    )
                }
            },
        contentAlignment = if (isMine) Alignment.TopEnd else Alignment.TopStart,
    ) {
        Box(Modifier.wrapContentHeight(Alignment.Top, unbounded = true)) { bubble() }
        Box(Modifier.matchParentSize().clickable(remember { MutableInteractionSource() }, indication = null, onClick = onTap))
    }
}

/** 52 dp capsule of [QUICK_REACTIONS]: 30 sp emoji in 44 dp cells, yours on a 40 dp circle (A4). */
@Composable
private fun ReactionBar(mine: String?, progress: Float, isMine: Boolean, onPick: (String) -> Unit) {
    val colors = LokipsTheme.colors
    Surface(
        shape = RoundedCornerShape(26.dp),
        color = colors.surface.copy(alpha = 0.96f),
        shadowElevation = 6.dp,
        modifier = Modifier.graphicsLayer {
            val s = 0.6f + 0.4f * progress
            scaleX = s
            scaleY = s
            alpha = progress.coerceIn(0f, 1f)
            transformOrigin = TransformOrigin(if (isMine) 1f else 0f, 1f)
        },
    ) {
        Row(
            Modifier.heightIn(min = 52.dp).padding(horizontal = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            QUICK_REACTIONS.forEachIndexed { i, (emoji, name) ->
                val current = mine != null && sameEmoji(mine, emoji)
                // Left to right, 15 ms apart (≈ 0.06 of the ~250 ms spring each).
                val pop = ((progress - i * 0.06f) / (1f - 4 * 0.06f)).coerceIn(0f, 1f)
                Box(
                    Modifier
                        .size(44.dp)
                        .graphicsLayer { scaleX = pop; scaleY = pop }
                        .clickable(role = Role.Button) { onPick(emoji) }
                        .semantics { contentDescription = if (current) "Remove reaction ($name)" else "React with $name" },
                    contentAlignment = Alignment.Center,
                ) {
                    if (current) Box(Modifier.size(40.dp).background(colors.hover, CircleShape))
                    Text(emoji, fontSize = 30.sp)
                }
            }
        }
    }
}

/** 240 dp menu: today's actions, a divider before the deletes (A5). A swipe down of 40 dp closes it. */
@Composable
private fun ActionMenu(
    actions: List<MessageAction>,
    progress: Float,
    isMine: Boolean,
    onPick: (MessageAction) -> Unit,
    onSwipeDown: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val threshold = with(LocalDensity.current) { 40.dp.toPx() }
    val drag = remember { floatArrayOf(0f) }
    Surface(
        shape = RoundedCornerShape(16.dp),
        color = colors.surface.copy(alpha = 0.96f),
        shadowElevation = 8.dp,
        modifier = Modifier
            .width(240.dp)
            .graphicsLayer {
                val s = 0.9f + 0.1f * progress
                scaleX = s
                scaleY = s
                alpha = progress.coerceIn(0f, 1f)
                transformOrigin = TransformOrigin(if (isMine) 1f else 0f, 0f)
            }
            .draggable(
                rememberDraggableState { drag[0] += it },
                Orientation.Vertical,
                onDragStarted = { drag[0] = 0f },
                onDragStopped = { if (drag[0] > threshold) onSwipeDown() },
            ),
    ) {
        Column {
            val (plain, destructive) = actions.partition { !it.destructive }
            plain.forEach { MenuRow(it, colors.ink, onPick) }
            if (plain.isNotEmpty() && destructive.isNotEmpty()) HorizontalDivider(thickness = 0.5.dp, color = colors.border)
            destructive.forEach { MenuRow(it, colors.error, onPick) }
        }
    }
}

@Composable
private fun MenuRow(action: MessageAction, tint: Color, onPick: (MessageAction) -> Unit) {
    val icon: ImageVector = when (action) {
        MessageAction.REPLY -> Icons.AutoMirrored.Outlined.Reply
        MessageAction.COPY -> Icons.Outlined.ContentCopy
        MessageAction.END_POLL -> Icons.Outlined.Poll
        MessageAction.CANCEL -> Icons.Outlined.Close
        MessageAction.DELETE_FOR_ME, MessageAction.DELETE_FOR_EVERYONE -> Icons.Outlined.Delete
    }
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clickable(role = Role.Button) { onPick(action) }
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(20.dp))
        Spacer(Modifier.width(14.dp))
        Text(action.label, style = cssText(17, 22f, FontWeight.Normal), color = tint)
    }
}
