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
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBackIos
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.IosShare
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.lokips.android.data.model.LTopic
import com.lokips.android.ui.theme.LokipsColors
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import java.text.NumberFormat
import java.util.Locale

/*
 * Opinions building blocks, drawn as the iOS reference draws them
 * (`ios/LokipsiOS/Features/Opinions/OpinionsViews.swift`, client 2026-10-04:
 * "design of opinion is different from what was sent and in iOS"). This
 * replaces the 2026-10-03 "app's own look". Behaviour is unchanged.
 *
 * Colours are iOS's `LokipsColor`, which is the light token set: ink, muted,
 * blue, danger (`error`), line (`hover`, #EFF3F4) and wash. SwiftUI text
 * styles map to sp at the default Dynamic Type size: .title2 22, .title3 20,
 * .headline 17 semibold, .body 17, .subheadline 15, .caption 12, .caption2 11.
 */

/** iOS `LokipsColor.line` (#EFF3F4) — the light `hover` token; card and bar hairlines. */
internal val LokipsColors.line: Color get() = hover

/** iOS `LokipsColor.wash` — tint behind a focused opinion (a shared link, or "My Opinions" → thread). */
internal val LokipsColors.blueWash: Color get() = if (isDark) blue.copy(alpha = 0.14f) else Color(0xFFE8F5FD)

/**
 * Opinions is light-only, as on iOS (MainTabView forces the window light while
 * it's up). The screens wrap themselves in this; [TopicCard] and [OpinionCard]
 * don't, so on the profile and in Saved they follow the page they sit on.
 */
@Composable
internal fun OpinionsLight(content: @Composable () -> Unit) = LokipsTheme(darkTheme = false, content = content)

/**
 * Topics deleted in this process. The profile's L.Topics tab loads once per
 * visit, so a topic its creator just deleted would linger there; [TopicCard]
 * drops it instead. Deleting is global, so this carries nothing across accounts.
 */
internal val deletedTopicIds = mutableStateListOf<String>()

/** Thousands-separated count ("18,421") — iOS `OpinionsFormat.count`. */
internal fun formatCount(n: Int): String = NumberFormat.getIntegerInstance(Locale.US).format(n)

internal fun opinionsLabel(n: Int): String = "${formatCount(n)} ${if (n == 1) "opinion" else "opinions"}"

/** iOS `OpinionsFormat.ago`. */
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
 * bar's small decorative ▲▼.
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

/** iOS `TopicMark`: the logo, or its letter on the blue → #8ECDF8 gradient, in a 12-radius square. */
@Composable
internal fun TopicMark(name: String, logo: String?, size: Dp = 40.dp) {
    // The logo is a ~10 KB 160px `data:` URL — decode it inline rather than through the image loader.
    val bitmap = remember(logo) { logo?.let(::decodeDataUrl) }
    val frame = Modifier.size(size).clip(RoundedCornerShape(12.dp))
    if (bitmap != null) {
        Image(bitmap = bitmap, contentDescription = null, contentScale = ContentScale.Crop, modifier = frame)
        return
    }
    Box(
        frame.background(Brush.linearGradient(listOf(Color(0xFF1D9BF0), Color(0xFF8ECDF8)))),
        contentAlignment = Alignment.Center,
    ) {
        Text(topicLetter(name), style = LokipsType.sans((size.value * 0.42f).toInt(), FontWeight.Bold), color = Color.White)
    }
}

/** iOS `BtMark`'s palette. */
private val BtPalette = listOf(Color(0xFF1D9BF0), Color(0xFFF91880), Color(0xFF00BA7C), Color(0xFFFFD400), Color(0xFF7856FF))

/**
 * The seed's colour. iOS picks by `seed.hashValue`, which Swift re-seeds every
 * launch; FNV-1a keeps an opinion the same colour from one visit to the next.
 */
internal fun btColor(seed: String): Color {
    var h = 2166136261L.toInt()
    for (ch in seed) {
        h = h xor ch.code
        h *= 16777619
    }
    return BtPalette[((h.toLong() and 0xFFFFFFFFL) % BtPalette.size).toInt()]
}

/** iOS `BtMark`: the anonymous "bt" avatar, a 36dp rounded square in the seed's colour. */
@Composable
internal fun BtMark(seed: String) {
    Box(
        Modifier.size(36.dp).clip(RoundedCornerShape(8.dp)).background(btColor(seed)),
        contentAlignment = Alignment.Center,
    ) {
        Text("bt", style = LokipsType.sans(12, FontWeight.Bold), color = Color.White)
    }
}

/** iOS `BlackPill`: ink capsule, 32dp tall, caption-bold white title, at most 140dp wide. */
@Composable
internal fun BlackPill(text: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Box(
        modifier
            .widthIn(max = 140.dp)
            .fillMaxWidth()
            .height(32.dp)
            .clip(LokipsShapes.pill)
            .background(LokipsTheme.colors.ink)
            .clickable(role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text,
            style = LokipsType.sans(12, FontWeight.Bold),
            color = LokipsTheme.colors.background,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(horizontal = 8.dp),
        )
    }
}

/** MineView's "View all opinions": a hairline capsule with a subheadline-bold blue title. */
@Composable
internal fun OutlinePill(text: String, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Text(
        text,
        style = LokipsType.sans(15, FontWeight.Bold),
        color = colors.blue,
        modifier = Modifier
            .clip(LokipsShapes.pill)
            .border(1.dp, colors.line, LokipsShapes.pill)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 8.dp),
    )
}

/**
 * An iOS inline navigation bar: leading item, a centred title, trailing items,
 * and the `line` hairline under it. Like UIKit, the title is centred on the
 * bar when it fits and slides over when one side is wider.
 */
@Composable
internal fun OpinionsBar(
    leading: @Composable () -> Unit,
    title: @Composable () -> Unit,
    trailing: @Composable RowScope.() -> Unit = {},
) {
    Layout(
        content = {
            Box { leading() }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) { trailing() }
            Box { title() }
        },
        modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp).padding(horizontal = 8.dp),
    ) { measurables, c ->
        val loose = c.copy(minWidth = 0, minHeight = 0)
        val lead = measurables[0].measure(loose)
        val trail = measurables[1].measure(loose)
        val w = c.maxWidth
        val t = measurables[2].measure(loose.copy(maxWidth = (w - lead.width - trail.width).coerceAtLeast(0)))
        val h = maxOf(c.minHeight, lead.height, trail.height, t.height)
        val x = ((w - t.width) / 2).coerceIn(lead.width, (w - trail.width - t.width).coerceAtLeast(lead.width))
        layout(w, h) {
            lead.place(0, (h - lead.height) / 2)
            trail.place(w - trail.width, (h - trail.height) / 2)
            t.place(x, (h - t.height) / 2)
        }
    }
    HorizontalDivider(color = LokipsTheme.colors.line)
}

/** The bar's centred title — iOS `.navigationTitle` inline: headline, ink, one line. */
@Composable
internal fun BarTitle(text: String) {
    Text(text, style = LokipsType.sans(17, FontWeight.SemiBold), color = LokipsTheme.colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
}

/** iOS's back button: blue chevron and "Back" (the screen before has no title of its own). */
@Composable
internal fun BackButton(onBack: () -> Unit) {
    val blue = LokipsTheme.colors.blue
    Row(
        Modifier.clip(LokipsShapes.pill).clickable(onClickLabel = "Back", role = Role.Button, onClick = onBack).padding(horizontal = 6.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.AutoMirrored.Filled.ArrowBackIos, null, tint = blue, modifier = Modifier.size(18.dp))
        Text("Back", style = LokipsType.sans(17), color = blue)
    }
}

/** A text button in a bar — iOS toolbar "Cancel" / "Post opinion". */
@Composable
internal fun BarTextButton(text: String, enabled: Boolean = true, bold: Boolean = false, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Text(
        text,
        style = LokipsType.sans(17, if (bold) FontWeight.SemiBold else FontWeight.Normal),
        color = if (enabled) colors.blue else colors.muted.copy(alpha = 0.5f),
        modifier = Modifier
            .clip(LokipsShapes.pill)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 12.dp),
    )
}

/** iOS's plain muted empty-state line ("No L.Topics yet.") — body size, centred. */
@Composable
internal fun OpinionsNote(text: String, modifier: Modifier = Modifier) {
    Text(
        text,
        style = LokipsType.sans(17),
        color = LokipsTheme.colors.muted,
        textAlign = TextAlign.Center,
        modifier = modifier.fillMaxWidth(),
    )
}

/** "by @creator" — tap opens their profile. Saved's topic rows use it. */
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

@Composable
internal fun OpinionsLoading() {
    Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
        CircularProgressIndicator(color = LokipsTheme.colors.blue)
    }
}

/** An SF-Symbol-sized icon button: an 18dp glyph with a small touch margin. */
@Composable
private fun GlyphButton(icon: ImageVector, label: String, tint: Color, onClick: () -> Unit) {
    Icon(
        icon,
        contentDescription = label,
        tint = tint,
        modifier = Modifier.clip(CircleShape).clickable(role = Role.Button, onClick = onClick).padding(5.dp).size(18.dp),
    )
}

/** `square.and.arrow.up` — copies the link (ShareLinks), as web does. */
@Composable
internal fun ShareButton(tint: Color, onClick: () -> Unit) = GlyphButton(Icons.Outlined.IosShare, "Share", tint, onClick)

/** `bookmark` / `bookmark.fill` — blue once saved, [tint] otherwise. */
@Composable
internal fun SaveButton(saved: Boolean, tint: Color, onClick: () -> Unit) =
    GlyphButton(
        if (saved) Icons.Filled.Bookmark else Icons.Outlined.BookmarkBorder,
        if (saved) "Unsave" else "Save",
        if (saved) LokipsTheme.colors.blue else tint,
        onClick,
    )

/** `Label(count, systemImage: "eye")` in subheadline. */
@Composable
internal fun ViewsLabel(views: Int, modifier: Modifier = Modifier) {
    val muted = LokipsTheme.colors.muted
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Icon(Icons.Outlined.Visibility, null, tint = muted, modifier = Modifier.size(17.dp))
        Text(formatCount(views), style = LokipsType.sans(15), color = muted, maxLines = 1)
    }
}

/**
 * iOS `TopicCard` — shared by the Opinions home and the profile "L.Topics" tab
 * so both look identical. Mark, blue name, "N opinions · Created …", the
 * creator at the right (tap → their profile), the description, then two black
 * pills, share, save and views. The top part opens the thread.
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
    if (topic.id in deletedTopicIds) return
    val colors = LokipsTheme.colors
    val noRipple = remember { MutableInteractionSource() }
    Column(modifier.fillMaxWidth()) {
        Column(
            Modifier.fillMaxWidth().padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(
                Modifier.fillMaxWidth().clickable(noRipple, null, onClick = onOpen),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    TopicMark(topic.name, topic.logo)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(topic.name, style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.blue, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(
                            "${opinionsLabel(topic.opinionCount)} · ${topicCreatedLabel(topic.createdAt)}",
                            style = LokipsType.sans(15),
                            color = colors.muted,
                        )
                    }
                    if (topic.creatorHandle.isNotEmpty()) {
                        Text(
                            "by (@${topic.creatorHandle})",
                            style = LokipsType.sans(15, FontWeight.Bold),
                            color = colors.blue,
                            maxLines = 1,
                            modifier = Modifier.padding(start = 8.dp).clickable(noRipple, null) { onOpenCreator(topic.creatorHandle) },
                        )
                    }
                }
                Text(topic.description, style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink)
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                // The pills share what's left, each up to 140dp; any rest is the Spacer iOS puts before the icons.
                Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    BlackPill("Write opinion", Modifier.weight(1f, fill = false), onWrite)
                    BlackPill("View opinion thread", Modifier.weight(1f, fill = false), onOpen)
                }
                ShareButton(colors.ink, onShare)
                SaveButton(topic.isSaved, colors.ink, onToggleSave)
                ViewsLabel(topic.views)
            }
        }
        HorizontalDivider(color = colors.line)
    }
}
