package com.lokips.android.ui.components

import androidx.compose.animation.core.animate
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroidSize
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import coil3.compose.AsyncImage
import kotlinx.coroutines.launch
import kotlin.math.abs

/** Pinch / double-tap zoom limits for a chat photo. */
private const val MAX_ZOOM = 5f
private const val DOUBLE_TAP_ZOOM = 2.5f

/**
 * Full-screen look at one image — the "tap to view, like Instagram" users
 * expected on a photo in a DM and on a profile picture.
 *
 * A [Dialog] rather than an overlay inside the screen: it covers the shell's
 * top bar and the chat composer, and back closes it for free
 * (`dismissOnBackPress`). Its window runs edge to edge
 * ([FullScreenDialogWindow]), so the black reaches right under the status and
 * navigation bars — a default Dialog window stops at them, and the dimmed chat
 * showed through there — and the close button keeps clear of them by the real
 * insets.
 *
 *  - Default (chat photo, Blank 67 B8 / P-m): black, the image FIT — never
 *    cropped, the media rule in `core/common/MediaAspect.kt` — with pinch to
 *    zoom, double-tap to zoom in / back out, drag to pan while zoomed, and
 *    swipe down (at normal size) or the close button to dismiss.
 *  - [circular] (profile picture, as instagram.com does it, B9): a large
 *    round photo centred on a dim backdrop; tapping outside it or the close
 *    button dismisses it. Cropped to the circle like every other avatar.
 */
@Composable
fun ImageViewer(imageUrl: String, onDismiss: () -> Unit, circular: Boolean = false) {
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = true, decorFitsSystemWindows = false),
    ) {
        // White status / navigation icons: both looks are dark.
        FullScreenDialogWindow(lightBars = false)
        if (circular) AvatarViewer(imageUrl, onDismiss) else PhotoViewer(imageUrl, onDismiss)
    }
}

@Composable
private fun AvatarViewer(imageUrl: String, onDismiss: () -> Unit) {
    Box(
        Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = 0.85f))
            // The backdrop is "outside": a tap there closes.
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClickLabel = "Close",
                onClick = onDismiss,
            )
            .testTag("avatar-viewer"),
        contentAlignment = Alignment.Center,
    ) {
        AsyncImage(
            model = imageUrl,
            contentDescription = "Profile photo",
            contentScale = ContentScale.Crop,
            // Square that fits both ways (landscape too), capped so a tablet
            // doesn't get a wall-sized face. Taps on the photo itself are
            // swallowed — only the backdrop closes — by a bare tap detector
            // rather than an empty `clickable {}`, which TalkBack announced as
            // a button that does nothing.
            modifier = Modifier
                .padding(40.dp)
                .widthIn(max = 360.dp)
                .aspectRatio(1f)
                .clip(CircleShape)
                .pointerInput(Unit) { detectTapGestures { } }
                .testTag("avatar-viewer-photo"),
        )
        CloseButton(onDismiss, Modifier.align(Alignment.TopEnd))
    }
}

@Composable
private fun PhotoViewer(imageUrl: String, onDismiss: () -> Unit) {
    val scope = rememberCoroutineScope()
    var scale by remember { mutableFloatStateOf(1f) }
    var offset by remember { mutableStateOf(Offset.Zero) }
    // Vertical travel of a swipe-to-dismiss at normal size.
    var dragY by remember { mutableFloatStateOf(0f) }
    var boxSize by remember { mutableStateOf(IntSize.Zero) }

    fun clamp(o: Offset, s: Float): Offset {
        val maxX = boxSize.width * (s - 1f) / 2f
        val maxY = boxSize.height * (s - 1f) / 2f
        return Offset(o.x.coerceIn(-maxX, maxX), o.y.coerceIn(-maxY, maxY))
    }

    val dismissProgress = if (boxSize.height > 0) (abs(dragY) / (boxSize.height / 3f)).coerceIn(0f, 1f) else 0f
    Box(
        Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = 1f - 0.6f * dismissProgress))
            .testTag("photo-viewer"),
    ) {
        AsyncImage(
            model = imageUrl,
            contentDescription = "Photo",
            contentScale = ContentScale.Fit,
            modifier = Modifier
                .fillMaxSize()
                // Double tap: zoom in around the finger, or back out. This
                // detector sits OUTSIDE the drag/pinch handler below, so it
                // only sees a tap that handler left unconsumed.
                .pointerInput(Unit) {
                    boxSize = size
                    detectTapGestures(
                        onDoubleTap = { tap ->
                            if (scale > 1f) {
                                scale = 1f
                                offset = Offset.Zero
                            } else {
                                // Zoom in around the tapped point.
                                val center = Offset(boxSize.width / 2f, boxSize.height / 2f)
                                scale = DOUBLE_TAP_ZOOM
                                offset = clamp((center - tap) * (DOUBLE_TAP_ZOOM - 1f), DOUBLE_TAP_ZOOM)
                            }
                        },
                    )
                }
                .pointerInput(Unit) {
                    boxSize = size
                    val touchSlop = viewConfiguration.touchSlop
                    awaitEachGesture {
                        awaitFirstDown(requireUnconsumed = false)
                        // Until the fingers travel past the touch slop this may
                        // still be a tap — half of a double tap — so nothing is
                        // moved or consumed. A real finger always drifts a pixel
                        // or two while tapping; consuming that drift cancelled
                        // the tap above, and double-tap zoom almost never worked
                        // on a device. The slop is measured the way
                        // detectTransformGestures measures it: pan travel, or
                        // the pinch's change in spread.
                        var pastSlop = false
                        var pendingZoom = 1f
                        var pendingPan = Offset.Zero
                        var pinched = false
                        do {
                            val event = awaitPointerEvent()
                            val fingers = event.changes.count { it.pressed }
                            val zoomChange = event.calculateZoom()
                            val panChange = event.calculatePan()
                            if (!pastSlop) {
                                pendingZoom *= zoomChange
                                pendingPan += panChange
                                val zoomMotion = abs(1f - pendingZoom) * event.calculateCentroidSize(useCurrent = false)
                                pastSlop = zoomMotion > touchSlop || pendingPan.getDistance() > touchSlop
                            }
                            if (pastSlop) {
                                if (fingers > 1 || scale > 1f) {
                                    // Pinch to zoom, drag to pan while zoomed.
                                    pinched = pinched || fingers > 1
                                    scale = (scale * zoomChange).coerceIn(1f, MAX_ZOOM)
                                    offset = if (scale > 1f) clamp(offset + panChange, scale) else Offset.Zero
                                } else if (!pinched) {
                                    // Normal size, one finger: swipe down to dismiss.
                                    dragY += panChange.y
                                }
                                event.changes.forEach { if (it.positionChanged()) it.consume() }
                            }
                        } while (event.changes.any { it.pressed })
                        if (scale <= 1f && dragY != 0f) {
                            if (dragY > boxSize.height / 6f) {
                                onDismiss()
                            } else {
                                val from = dragY
                                scope.launch { animate(from, 0f) { value, _ -> dragY = value } }
                            }
                        }
                    }
                }
                .graphicsLayer {
                    scaleX = scale
                    scaleY = scale
                    translationX = offset.x
                    translationY = offset.y + dragY
                },
        )
        CloseButton(onDismiss, Modifier.align(Alignment.TopEnd))
    }
}

@Composable
private fun CloseButton(onDismiss: () -> Unit, modifier: Modifier = Modifier) {
    Icon(
        Icons.Filled.Close,
        contentDescription = "Close",
        tint = Color.White,
        modifier = modifier
            // The window runs under the bars: clear the status bar, and a
            // cutout on that side in landscape.
            .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.End))
            .padding(12.dp)
            .size(40.dp)
            .clip(CircleShape)
            .background(Color.Black.copy(alpha = 0.5f))
            .clickable(onClick = onDismiss)
            .padding(8.dp),
    )
}
