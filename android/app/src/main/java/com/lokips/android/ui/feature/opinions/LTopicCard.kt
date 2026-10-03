package com.lokips.android.ui.feature.opinions

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.LTopic
import com.lokips.android.ui.feature.feed.Action
import com.lokips.android.ui.theme.LokipsColors
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import java.text.NumberFormat
import java.util.Locale

/*
 * Opinions building blocks in the Android app's own design language
 * (2026-10-03): Material top bars with the drawer avatar, feed-post rows split
 * by hairlines, the post action row ([Action]), Follow-sized blue pills, the
 * shared empty state. Behaviour and copy still come from the Opinions
 * prototype; the look is the rest of the app's, light and dark.
 */

/** Tint behind a focused opinion (a shared link, or "My Opinions" → thread). */
internal val LokipsColors.blueWash: Color get() = blue.copy(alpha = if (isDark) 0.14f else 0.08f)

/** Thousands-separated count ("18,421") — Saved's rows use it. */
internal fun formatCount(n: Int): String = NumberFormat.getIntegerInstance(Locale.US).format(n)

internal fun opinionsLabel(n: Int): String = "${CompactNumber.format(n)} ${if (n == 1) "opinion" else "opinions"}"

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
 * The reference design's vote triangles — SF Symbols `arrowtriangle.up` /
 * `.down` on a 24-unit grid with round joins (Blank 65 C1). Vote buttons always
 * use the outline and show the vote by colour; the filled pair is the thread
 * header's small decorative ▲▼.
 */
internal object VoteIcons {
    private const val UP = "M12 4.5L20.5 18.5H3.5Z"
    private const val DOWN = "M12 19.5L3.5 5.5H20.5Z"

    val Up: ImageVector by lazy { arrow("VoteUp", UP, filled = false) }
    val UpFilled: ImageVector by lazy { arrow("VoteUpFilled", UP, filled = true) }
    val Down: ImageVector by lazy { arrow("VoteDown", DOWN, filled = false) }
    val DownFilled: ImageVector by lazy { arrow("VoteDownFilled", DOWN, filled = true) }

    private fun arrow(name: String, d: String, filled: Boolean): ImageVector =
        ImageVector.Builder(
            name = name,
            defaultWidth = 24.dp,
            defaultHeight = 24.dp,
            viewportWidth = 24f,
            viewportHeight = 24f,
        ).apply {
            addPath(
                pathData = addPathNodes(d),
                fill = if (filled) SolidColor(Color.Black) else null,
                stroke = SolidColor(Color.Black),
                strokeLineWidth = 2f,
                strokeLineJoin = StrokeJoin.Round,
            )
        }.build()
}

/**
 * Topic logo, or its letter on a blue tint — the same tinted-initial look as
 * [com.lokips.android.ui.components.UserAvatar], in a rounded square so a
 * topic never reads as a person.
 */
@Composable
internal fun TopicMark(name: String, logo: String?, size: Dp = 40.dp) {
    val colors = LokipsTheme.colors
    // The logo is a ~10 KB 160px `data:` URL — decode it inline rather than through the image loader.
    val bitmap = remember(logo) { logo?.let(::decodeDataUrl) }
    val shape = RoundedCornerShape(size * 0.3f)
    val frame = Modifier.size(size).clip(shape).border(0.5.dp, colors.border, shape)
    if (bitmap != null) {
        Image(bitmap = bitmap, contentDescription = null, contentScale = ContentScale.Crop, modifier = frame)
        return
    }
    Box(frame.background(colors.blue.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) {
        Text(topicLetter(name), style = LokipsType.sans((size.value * 0.42f).toInt(), FontWeight.SemiBold), color = colors.blue)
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

/** The anonymous "bt" avatar — round, post-avatar sized. */
@Composable
internal fun BtAvatar(seed: String, size: Dp = 40.dp) {
    Box(
        modifier = Modifier.size(size).clip(CircleShape).background(avatarBrush(seed)),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            "bt",
            style = LokipsType.sans(14, FontWeight.Bold).merge(
                TextStyle(shadow = androidx.compose.ui.graphics.Shadow(Color(0x59000000), Offset(0f, 1f), 2f)),
            ),
            color = Color.White,
        )
    }
}

/** Follow-button-sized pill: blue fill for the main action, hairline outline otherwise. */
@Composable
internal fun OpinionPill(text: String, filled: Boolean, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(
        Modifier
            .clip(LokipsShapes.pill)
            .background(if (filled) colors.blue else Color.Transparent)
            .let { if (filled) it else it.border(1.dp, colors.border, LokipsShapes.pill) }
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 7.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = LokipsType.sans(13, FontWeight.SemiBold), color = if (filled) colors.onBrand else colors.ink, maxLines = 1)
    }
}

/** The composer's top-bar "Post" pill: dims while it can't submit, spins while it is. */
@Composable
internal fun SubmitPill(text: String, enabled: Boolean, busy: Boolean, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(
        Modifier
            .padding(end = 12.dp)
            .clip(LokipsShapes.pill)
            .background(if (enabled && !busy) colors.blue else colors.blueDisabled)
            .clickable(enabled = enabled && !busy, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 6.dp),
        contentAlignment = Alignment.Center,
    ) {
        if (busy) {
            CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
        } else {
            Text(text, style = LokipsType.sans(14, FontWeight.SemiBold), color = Color.White)
        }
    }
}

/** The app's top bar (Notifications, Saved, the composer), with its hairline underneath. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun OpinionsTopBar(
    title: @Composable () -> Unit,
    navigationIcon: @Composable () -> Unit,
    actions: @Composable RowScope.() -> Unit = {},
) {
    val colors = LokipsTheme.colors
    TopAppBar(
        title = title,
        navigationIcon = navigationIcon,
        actions = actions,
        colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
    )
    HorizontalDivider(color = colors.border)
}

/** Top-bar title with an optional muted second line (Saved's pattern); a tappable subtitle opens [onSubtitle]. */
@Composable
internal fun BarTitle(title: String, subtitle: String? = null, onSubtitle: (() -> Unit)? = null) {
    val colors = LokipsTheme.colors
    Column {
        Text(title, style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (subtitle != null) {
            Text(
                subtitle,
                style = LokipsType.sans(12),
                color = colors.muted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = if (onSubtitle != null) Modifier.clickable(onClick = onSubtitle) else Modifier,
            )
        }
    }
}

/** "by @creator" — tap opens their profile. Saved's topic rows use it too. */
@Composable
internal fun CreatorHandle(handle: String, onClick: (String) -> Unit) {
    if (handle.isEmpty()) return
    Text(
        "by @$handle",
        style = LokipsType.sans(13),
        color = LokipsTheme.colors.muted,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
        modifier = Modifier.clickable { onClick(handle) },
    )
}

/** Blue text action in a top bar (Notifications' "Mark all read"). */
@Composable
internal fun BarTextAction(text: String, onClick: () -> Unit) {
    Text(
        text,
        style = LokipsType.sans(15, FontWeight.SemiBold),
        color = LokipsTheme.colors.blue,
        modifier = Modifier.clip(LokipsShapes.pill).clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 8.dp),
    )
}

@Composable
internal fun OpinionsLoading() {
    Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
        CircularProgressIndicator(color = LokipsTheme.colors.blue)
    }
}

@Composable
internal fun ShareAction(onClick: () -> Unit) =
    Action(Icons.Outlined.Share, null, LokipsTheme.colors.muted, 18.dp, 13, "Share", onClick)

@Composable
internal fun SaveAction(saved: Boolean, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Action(
        if (saved) Icons.Filled.Bookmark else Icons.Outlined.BookmarkBorder,
        null,
        if (saved) colors.blue else colors.muted,
        18.dp,
        13,
        if (saved) "Unsave" else "Save",
        onClick,
    )
}

/**
 * One L.Topic, laid out like a feed post — shared by the Opinions home list
 * and the profile "L.Topics" tab so both look identical. The whole row opens
 * the thread; the creator's handle opens their profile.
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
    val noRipple = remember { MutableInteractionSource() }
    Column(modifier.fillMaxWidth()) {
        Column(
            Modifier
                .fillMaxWidth()
                .clickable(onClick = onOpen)
                .padding(start = 12.dp, end = 12.dp, top = 12.dp, bottom = 4.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                TopicMark(topic.name, topic.logo)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                    Text(topic.name, style = LokipsType.sans(15, FontWeight.Bold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        if (topic.creatorHandle.isNotEmpty()) {
                            Text(
                                "@${topic.creatorHandle}",
                                style = LokipsType.sans(14),
                                color = colors.muted,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f, fill = false).clickable(noRipple, null) { onOpenCreator(topic.creatorHandle) },
                            )
                            Text("·", color = colors.muted.copy(alpha = 0.5f))
                        }
                        Text(RelativeTime.short(topic.createdAt), style = LokipsType.sans(13), color = colors.muted, maxLines = 1)
                    }
                }
            }
            Text(topic.description, style = LokipsType.sans(15), color = colors.ink, modifier = Modifier.padding(top = 8.dp))
            Text(
                "${opinionsLabel(topic.opinionCount)} · ${CompactNumber.format(topic.views)} views",
                style = LokipsType.sans(13),
                color = colors.muted,
                modifier = Modifier.padding(top = 6.dp),
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 12.dp, end = 6.dp, top = 6.dp, bottom = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            OpinionPill("Write opinion", filled = true, onClick = onWrite)
            OpinionPill("View thread", filled = false, onClick = onOpen)
            Spacer(Modifier.weight(1f))
            ShareAction(onShare)
            SaveAction(topic.isSaved, onToggleSave)
        }
        HorizontalDivider(color = colors.border)
    }
}
