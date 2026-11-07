package com.lokips.android.ui.feature.messages

import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.lokips.android.ui.feature.drops.DropsDialog
import com.lokips.android.ui.feature.drops.SegmentVideo
import com.lokips.android.ui.feature.search.cssText
import kotlinx.coroutines.launch

/** One picked photo or video, waiting in the preview. */
internal data class PickedItem(val uri: Uri, val isVideo: Boolean)

/**
 * A6: after the picker, a full-screen preview before anything is sent. The items are a
 * pager, a thumbnail strip along the bottom with a remove (✕) on each, one caption (it
 * goes with the first item) and the send circle with "To {first name}" above it. The
 * canvas is black and the glyphs white, as over any photo; everything else is the app's tokens.
 */
@Composable
internal fun MediaPreviewScreen(
    items: List<PickedItem>,
    recipientFirstName: String,
    onSend: (items: List<PickedItem>, caption: String) -> Unit,
    onDismiss: () -> Unit,
) {
    val list = remember { mutableStateListOf<PickedItem>().apply { addAll(items) } }
    var caption by remember { mutableStateOf("") }
    val pager = rememberPagerState(pageCount = { list.size })
    val scope = rememberCoroutineScope()
    // Removing the last one closes the preview.
    LaunchedEffect(list.size) { if (list.isEmpty()) onDismiss() }

    DropsDialog(onDismiss) {
        Column(Modifier.fillMaxSize().background(Color.Black).windowInsetsPadding(WindowInsets.safeDrawing)) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(
                    Modifier.size(48.dp).clip(CircleShape).clickable(role = Role.Button, onClick = onDismiss).semantics { contentDescription = "Close" },
                    contentAlignment = Alignment.Center,
                ) { Icon(Icons.Outlined.Close, null, tint = Color.White, modifier = Modifier.size(24.dp)) }
                if (list.size > 1) {
                    Text(
                        "${pager.currentPage + 1} of ${list.size}",
                        style = cssText(15, 20f, FontWeight.SemiBold),
                        color = Color.White,
                        modifier = Modifier.padding(start = 8.dp),
                    )
                }
            }
            HorizontalPager(state = pager, modifier = Modifier.weight(1f).fillMaxWidth(), key = { list.getOrNull(it)?.uri.toString() }) { page ->
                val item = list.getOrNull(page)
                if (item != null) {
                    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        if (item.isVideo) {
                            // Loops with sound, only on the page you're looking at.
                            SegmentVideo(
                                uri = item.uri,
                                startMs = 0,
                                playing = pager.currentPage == page,
                                onReady = {},
                                onEnded = {},
                                loop = true,
                                modifier = Modifier.fillMaxSize(),
                            )
                        } else {
                            AsyncImage(model = item.uri, contentDescription = "Photo", contentScale = ContentScale.Fit, modifier = Modifier.fillMaxSize())
                        }
                    }
                }
            }
            LazyRow(
                Modifier.fillMaxWidth().padding(top = 8.dp),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 16.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                itemsIndexed(list, key = { _, picked -> picked.uri.toString() }) { index, item ->
                    val selected = pager.currentPage == index
                    Box(Modifier.padding(top = 6.dp, end = 6.dp)) {
                        Box(
                            Modifier
                                .size(56.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .border(2.dp, if (selected) Color.White else Color.Transparent, RoundedCornerShape(12.dp))
                                .clickable { scope.launch { pager.animateScrollToPage(index) } },
                            contentAlignment = Alignment.Center,
                        ) {
                            AsyncImage(model = item.uri, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                            if (item.isVideo) Icon(Icons.Filled.PlayArrow, null, tint = Color.White, modifier = Modifier.size(22.dp))
                        }
                        Box(
                            Modifier
                                .align(Alignment.TopEnd)
                                .size(22.dp)
                                .clip(CircleShape)
                                .background(Color.Black.copy(alpha = 0.7f))
                                .clickable(role = Role.Button) { list.remove(item) }
                                .semantics { contentDescription = "Remove" },
                            contentAlignment = Alignment.Center,
                        ) { Icon(Icons.Outlined.Close, null, tint = Color.White, modifier = Modifier.size(14.dp)) }
                    }
                }
            }
            CaptionBar(
                caption = caption,
                onCaption = { caption = it.take(MessageLimits.CAPTION_MAX) },
                recipientFirstName = recipientFirstName,
                onSend = { onSend(list.toList(), caption.trim()) },
            )
        }
    }
}

/** "Add a caption" and the blue send circle with "To {first name}" above it (A5, A6). */
@Composable
internal fun CaptionBar(caption: String, onCaption: (String) -> Unit, recipientFirstName: String, onSend: () -> Unit) {
    val style = cssText(15, 20f)
    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 12.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.Bottom) {
        Box(
            Modifier
                .weight(1f)
                .padding(bottom = 4.dp)
                .clip(RoundedCornerShape(20.dp))
                .background(Color.White.copy(alpha = 0.16f))
                .padding(horizontal = 14.dp, vertical = 11.dp),
        ) {
            if (caption.isEmpty()) Text("Add a caption", style = style, color = Color.White.copy(alpha = 0.7f), maxLines = 1)
            BasicTextField(
                value = caption,
                onValueChange = onCaption,
                textStyle = style.copy(color = Color.White),
                cursorBrush = SolidColor(Color.White),
                maxLines = 4,
                modifier = Modifier.fillMaxWidth(),
            )
        }
        Column(horizontalAlignment = Alignment.End, modifier = Modifier.padding(start = 8.dp)) {
            Text("To $recipientFirstName", style = cssText(12, 16f), color = Color.White.copy(alpha = 0.8f), modifier = Modifier.padding(end = 4.dp))
            BlueCircle(Icons.AutoMirrored.Filled.Send, "Send", onClick = onSend)
        }
    }
}
