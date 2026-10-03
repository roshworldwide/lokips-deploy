package com.lokips.android.ui.feature.opinions

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.IosShare
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.lokips.android.data.model.LTopic
import com.lokips.android.ui.theme.LokipsColors
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import java.text.NumberFormat
import java.util.Locale

/*
 * Opinions building blocks — a Compose port of the web Opinions UI
 * (src/components/opinions/OpinionsUI.tsx), itself a 1:1 port of the Opinions
 * prototype. The Lokips palette already is the prototype's X palette; only
 * the hairline and the blue wash need picking per theme.
 */

internal val LokipsColors.line: Color get() = if (isDark) border else hover
internal val LokipsColors.blueWash: Color get() = if (isDark) blue.copy(alpha = 0.14f) else Color(0xFFE8F5FD)
private val MarkEnd = Color(0xFF8ECDF8)

internal val CardShape = RoundedCornerShape(16.dp)
internal val AvatarShape = RoundedCornerShape(12.dp)
internal val PillShape = RoundedCornerShape(50)

internal fun formatCount(n: Int): String = NumberFormat.getIntegerInstance(Locale.US).format(n)

internal fun formatAgo(ts: Long, now: Long = System.currentTimeMillis()): String {
    val min = ((now - ts).coerceAtLeast(0) / 60_000).toInt()
    if (min < 1) return "Just now"
    if (min < 60) return if (min == 1) "1 minute ago" else "$min minutes ago"
    val hr = min / 60
    if (hr < 24) return if (hr == 1) "1 hour ago" else "$hr hours ago"
    val day = hr / 24
    if (day < 7) return if (day == 1) "1 day ago" else "$day days ago"
    val week = day / 7
    if (week < 5) return if (week == 1) "1 week ago" else "$week weeks ago"
    val month = day / 30
    return if (month <= 1) "1 month ago" else "$month months ago"
}

internal fun topicCreatedLabel(ts: Long): String = "Created ${formatAgo(ts)}"

internal fun topicLetter(name: String): String = (name.removePrefix("L.").firstOrNull() ?: 'L').uppercase()

private fun decodeDataUrl(url: String): ImageBitmap? = runCatching {
    val bytes = Base64.decode(url.substringAfter("base64,", ""), Base64.DEFAULT)
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
}.getOrNull()

/**
 * Up / down vote triangle — the reference design's SF Symbols
 * `arrowtriangle.up` / `arrowtriangle.down`, drawn on a 24-unit grid with
 * round joins (SF's soft corners). The vote buttons always use the OUTLINE and
 * show the vote by colour; [filled] is the `.fill` variant, used for the
 * thread header's small ▲▼ pair.
 */
@Composable
internal fun VoteTriangle(up: Boolean, tint: Color, size: Dp = 18.dp, filled: Boolean = false) {
    Canvas(Modifier.size(size)) {
        val s = this.size.width / 24f
        val path = Path().apply {
            if (up) {
                moveTo(12f * s, 4.5f * s)
                lineTo(20.5f * s, 18.5f * s)
                lineTo(3.5f * s, 18.5f * s)
            } else {
                moveTo(12f * s, 19.5f * s)
                lineTo(3.5f * s, 5.5f * s)
                lineTo(20.5f * s, 5.5f * s)
            }
            close()
        }
        if (filled) drawPath(path, tint)
        drawPath(path, tint, style = Stroke(width = 2f * s, join = StrokeJoin.Round))
    }
}

/** Topic logo, or the blue gradient letter mark when there's none. */
@Composable
internal fun TopicMark(name: String, logo: String?, size: Dp = 40.dp) {
    val colors = LokipsTheme.colors
    // The logo is a ~10 KB 160px `data:` URL — decode it inline rather than through the image loader.
    val bitmap = remember(logo) { logo?.let(::decodeDataUrl) }
    if (bitmap != null) {
        Image(
            bitmap = bitmap,
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier.size(size).clip(AvatarShape),
        )
        return
    }
    Box(
        modifier = Modifier
            .size(size)
            .clip(AvatarShape)
            .background(Brush.linearGradient(listOf(colors.blue, MarkEnd), start = Offset.Zero, end = Offset(0f, Float.POSITIVE_INFINITY))),
        contentAlignment = Alignment.Center,
    ) {
        Text(topicLetter(name), style = LokipsType.sans(if (size > 48.dp) 18 else 16, FontWeight.Bold), color = Color.White)
    }
}

private val Palette = listOf(
    Color(0xFF1D9BF0), Color(0xFFF91880), Color(0xFF00BA7C), Color(0xFFFFD400),
    Color(0xFF7856FF), Color(0xFFFF7A00), Color(0xFFF4212E),
)

/** Deterministic solid / 2- / 3-stop fill for the anonymous "bt" avatar (FNV-1a, same as web). */
internal fun avatarBrush(seed: String): Brush {
    var h = 2166136261L.toInt()
    for (ch in seed) {
        h = h xor ch.code
        h *= 16777619
    }
    val u = h.toLong() and 0xFFFFFFFFL
    fun at(shift: Int) = Palette[((u ushr shift) % Palette.size).toInt()]
    val a = at(0)
    var b = at(3)
    if (b == a) b = Palette[(Palette.indexOf(a) + 1) % Palette.size]
    var c = at(6)
    if (c == a || c == b) c = Palette[(Palette.indexOf(b) + 2) % Palette.size]
    val start = Offset(0f, Float.POSITIVE_INFINITY)
    val end = Offset(Float.POSITIVE_INFINITY, 0f)
    return when ((u % 3).toInt()) {
        0 -> Brush.linearGradient(listOf(a, a))
        1 -> Brush.linearGradient(listOf(a, b), start = start, end = end)
        else -> Brush.linearGradient(listOf(a, b, c), start = start, end = end)
    }
}

@Composable
internal fun BtAvatar(seed: String) {
    Box(
        modifier = Modifier.size(40.dp).clip(AvatarShape).background(avatarBrush(seed)),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            "bt",
            style = LokipsType.sans(16, FontWeight.Bold).merge(
                TextStyle(shadow = androidx.compose.ui.graphics.Shadow(Color(0x59000000), Offset(0f, 1f), 2f)),
            ),
            color = Color.White,
        )
    }
}

/** The prototype's black "Write opinion" / "View opinion thread" pill. */
@Composable
internal fun InkPill(label: String, modifier: Modifier = Modifier, height: Dp = 32.dp, textSize: Int = 12, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(
        modifier = modifier.height(height).clip(PillShape).background(colors.ink).clickable(onClick = onClick).padding(horizontal = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, style = LokipsType.sans(textSize, FontWeight.Bold), color = colors.background, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** Blue-outline pill ("My Opinions", "View all opinions", "Upload logo"). */
@Composable
internal fun OutlinePill(label: String, modifier: Modifier = Modifier, height: Dp = 40.dp, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(
        modifier = modifier
            .height(height)
            .clip(PillShape)
            .border(1.dp, colors.blue, PillShape)
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, style = LokipsType.sans(14, FontWeight.Bold), color = colors.blue, maxLines = 1)
    }
}

@Composable
internal fun ShareButton(onClick: () -> Unit, size: Dp = 32.dp, iconSize: Dp = 16.dp, tint: Color = LokipsTheme.colors.ink) {
    Box(Modifier.size(size).clip(PillShape).clickable(onClick = onClick), contentAlignment = Alignment.Center) {
        Icon(Icons.Outlined.IosShare, "Share", tint = tint, modifier = Modifier.size(iconSize))
    }
}

@Composable
internal fun SaveButton(saved: Boolean, onClick: () -> Unit, size: Dp = 32.dp, iconSize: Dp = 16.dp, tint: Color = LokipsTheme.colors.ink) {
    val colors = LokipsTheme.colors
    Box(Modifier.size(size).clip(PillShape).clickable(onClick = onClick), contentAlignment = Alignment.Center) {
        Icon(
            if (saved) Icons.Filled.Bookmark else Icons.Outlined.BookmarkBorder,
            if (saved) "Unsave" else "Save",
            tint = if (saved) colors.blue else tint,
            modifier = Modifier.size(iconSize),
        )
    }
}

@Composable
internal fun ViewsCount(views: Int, iconSize: Dp = 16.dp, textSize: Int = 14) {
    val colors = LokipsTheme.colors
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Icon(Icons.Outlined.Visibility, "Views", tint = colors.muted, modifier = Modifier.size(iconSize))
        Text(formatCount(views), style = LokipsType.sans(textSize), color = colors.muted)
    }
}

@Composable
internal fun CreatorHandle(handle: String, onClick: (String) -> Unit) {
    if (handle.isEmpty()) return
    Text(
        "by (@$handle)",
        style = LokipsType.sans(14, FontWeight.Bold),
        color = LokipsTheme.colors.blue,
        modifier = Modifier.clickable { onClick(handle) },
    )
}

/**
 * One L.Topic — shared by the Opinions home list and the profile "L.Topics"
 * tab so both look identical (web `TopicCard`).
 */
@Composable
fun TopicCard(
    topic: LTopic,
    onOpen: () -> Unit,
    onWrite: () -> Unit,
    onShare: () -> Unit,
    onToggleSave: () -> Unit,
    onOpenCreator: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    Column(modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(16.dp)) {
            Row(verticalAlignment = Alignment.Top) {
                Row(
                    modifier = Modifier.weight(1f).clickable(onClick = onOpen),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    TopicMark(topic.name, topic.logo)
                    Column {
                        Text(
                            topic.name,
                            style = LokipsType.sans(18, FontWeight.Bold),
                            color = colors.blue,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            "${formatCount(topic.opinionCount)} opinions · ${topicCreatedLabel(topic.createdAt)}",
                            style = LokipsType.sans(14),
                            color = colors.muted,
                        )
                    }
                }
                Spacer(Modifier.width(8.dp))
                CreatorHandle(topic.creatorHandle, onOpenCreator)
            }
            Text(
                topic.description,
                style = LokipsType.sans(15, FontWeight.SemiBold),
                color = colors.ink,
                modifier = Modifier.padding(top = 12.dp).clickable(onClick = onOpen),
            )
            Row(
                modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Row(Modifier.weight(3f), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    InkPill("Write opinion", Modifier.weight(1f), onClick = onWrite)
                    InkPill("View opinion thread", Modifier.weight(1f), onClick = onOpen)
                }
                ShareButton(onShare)
                SaveButton(topic.isSaved, onToggleSave)
                Box(Modifier.weight(1f), contentAlignment = Alignment.CenterEnd) { ViewsCount(topic.views) }
            }
        }
        HorizontalDivider(color = colors.line)
    }
}
