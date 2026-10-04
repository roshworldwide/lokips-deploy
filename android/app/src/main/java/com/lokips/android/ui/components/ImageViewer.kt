package com.lokips.android.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import coil3.compose.AsyncImage

/**
 * Full-screen look at one image — the "tap to view, like Instagram" users
 * expected on a photo in a DM and on a profile picture. Nothing in the app had
 * a viewer before; post images still don't open one.
 *
 * A [Dialog] rather than an overlay inside the screen: it covers the shell's
 * top bar and the chat composer, and back closes it for free
 * (`dismissOnBackPress`). Tapping anywhere closes it too.
 *
 *  - Default (chat photo): black backdrop, the image FIT — never cropped, the
 *    media rule in `core/common/MediaAspect.kt` — plus a close button.
 *  - [circular] (profile picture, as instagram.com does it): a large round
 *    photo centred over a dim backdrop, no chrome. Cropped to the circle like
 *    every other avatar.
 *
 * ponytail: no pinch-zoom — add `Modifier.transformable` on the image here if
 * it's asked for; both callers get it at once.
 */
@Composable
fun ImageViewer(imageUrl: String, onDismiss: () -> Unit, circular: Boolean = false) {
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Box(
            Modifier
                .fillMaxSize()
                .background(if (circular) Color.Black.copy(alpha = 0.85f) else Color.Black)
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClickLabel = "Close",
                    onClick = onDismiss,
                ),
            contentAlignment = Alignment.Center,
        ) {
            if (circular) {
                AsyncImage(
                    model = imageUrl,
                    contentDescription = "Profile photo",
                    contentScale = ContentScale.Crop,
                    // Square that fits both ways (landscape too), capped so a
                    // tablet doesn't get a wall-sized face.
                    modifier = Modifier.padding(40.dp).widthIn(max = 360.dp).aspectRatio(1f).clip(CircleShape),
                )
            } else {
                AsyncImage(
                    model = imageUrl,
                    contentDescription = "Photo",
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxSize(),
                )
                Icon(
                    Icons.Filled.Close,
                    contentDescription = "Close",
                    tint = Color.White,
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(12.dp)
                        .size(40.dp)
                        .clip(CircleShape)
                        .background(Color.Black.copy(alpha = 0.5f))
                        .clickable(onClick = onDismiss)
                        .padding(8.dp),
                )
            }
        }
    }
}
