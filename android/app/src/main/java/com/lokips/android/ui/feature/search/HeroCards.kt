package com.lokips.android.ui.feature.search

import android.content.Context
import android.net.Uri
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.data.model.HeroCard
import com.lokips.android.data.model.TrendingTopic
import com.lokips.android.ui.theme.LokipsColors
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/*
 * The admin-curated Search cards (Admin Dev Handoff §9) and the rows under
 * them, drawn to the handoff's "Lokips FrostGlass PhoneFormat" mock pixel for
 * pixel in light mode (user, 2026-10-10 — reverses the earlier "follow the
 * app's look" call for these sections only). Same numbers as web
 * `SearchHeroCards.tsx`. Light-mode ink / muted / blue / #EFF3F4 already are
 * the theme's tokens; the sky tints below are the mock's own. Dark mode keeps
 * the theme and dims the sky.
 */

private val BadgeBlue = Color(0xFF0284C7)
private val BadgeDark = Color(0xFF0C4A6E)
private val BadgeRed = Color(0xFFDC2626)
private val Sky = Color(0xFF7DD3FC)
private val SkyWash = Color(0xFFE0F2FE)
private val CardShape = RoundedCornerShape(18.dp)

/** The mock's hairline, #EFF3F4 (light `hover`); dark keeps the theme border. */
internal val LokipsColors.hairline: Color get() = if (isDark) border else hover

/** Text set like the mock's CSS: explicit line height, half-leading split evenly. */
internal fun cssText(size: Int, lineHeight: Float, weight: FontWeight = FontWeight.Normal, tracking: Float = 0f): TextStyle =
    LokipsType.sans(size, weight).copy(
        lineHeight = lineHeight.sp,
        letterSpacing = tracking.em,
        lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None),
    )

/** "1 · POLITICS", "LIVE · DELHI", "THE HINDU · 3H" — callers uppercase the text. */
private val Kicker = cssText(12, 16f, FontWeight.SemiBold, tracking = 0.1f)

/**
 * The card's chip row: its hashtags first (the topic a tap opens — admins put
 * "#Delhi #JantarMantar" there and often leave `chips` empty), then the
 * admin's extra chips. De-duplicated ignoring case, at most 4. Same rule as
 * web `cardTags`.
 */
internal fun cardTags(card: HeroCard): List<String> {
    val hashtags = (card.hashtag ?: "").split(Regex("[\\s,]+"))
        .map { it.trimStart('#') }
        .filter { it.isNotBlank() }
        .map { "#$it" }
    return (hashtags + card.chips).map { it.trim() }.filter { it.isNotEmpty() }.distinctBy { it.lowercase() }.take(4)
}

/** "19.2K posts on Lokips" — the count line on cards and Trending rows. */
internal fun postsOnLokips(count: Int): String =
    "${CompactNumber.format(count)} ${if (count == 1) "post" else "posts"} on Lokips"

/**
 * One tap rule for every curated card: a topic opens its hashtag's results
 * (the same place a Trending row goes), an article opens in a Custom Tab.
 */
internal fun openHeroCard(context: Context, card: HeroCard, onOpenHashtag: (String) -> Unit) {
    if (!card.isArticle) {
        card.hashtag?.removePrefix("#")?.takeIf { it.isNotBlank() }?.let(onOpenHashtag)
        return
    }
    val url = card.webUrl ?: return // not http(s): never hand it to a browser
    // No browser installed → ActivityNotFoundException; the tap just does nothing.
    runCatching { CustomTabsIntent.Builder().build().launchUrl(context, Uri.parse(url)) }
}

/** The sky wash under the tab bar that the hero cards sit on, fading into the page. */
@Composable
internal fun HeroBand(cards: List<HeroCard>, onOpen: (HeroCard) -> Unit) {
    val colors = LokipsTheme.colors
    val wash = if (colors.isDark) BadgeBlue.copy(alpha = 0.18f) else SkyWash
    Column(
        Modifier
            .fillMaxWidth()
            .background(Brush.verticalGradient(listOf(wash, colors.background)))
            .padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        cards.forEach { card -> HeroCardView(card, onOpen = { onOpen(card) }) }
    }
}

/** Badge + count, headline, hairline, chips + CTA. The whole card and the CTA do the same thing. */
@Composable
internal fun HeroCardView(card: HeroCard, onOpen: () -> Unit) {
    val colors = LokipsTheme.colors
    val accent = if (colors.isDark) Sky else BadgeBlue
    Column(
        Modifier
            .fillMaxWidth()
            .then(
                if (colors.isDark) Modifier
                else Modifier.shadow(4.dp, CardShape, ambientColor = BadgeBlue, spotColor = BadgeBlue),
            )
            .clip(CardShape)
            .background(colors.surface)
            .border(1.5.dp, if (colors.isDark) BadgeBlue.copy(alpha = 0.6f) else Sky, CardShape)
            .clickable(onClick = onOpen)
            // CSS puts the 1.5px border outside the padding; Compose draws it over the content box.
            .padding(horizontal = 17.5.dp, vertical = 15.5.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.weight(1f)) { CardBadge(card.badgeLabel, card.badgeColor) }
            if (card.postCount > 0) {
                Text(postsOnLokips(card.postCount), style = cssText(14, 20f, FontWeight.SemiBold), color = accent, maxLines = 1)
            }
        }
        Text(
            card.headline,
            style = cssText(18, 21.6f, FontWeight.Bold),
            color = colors.ink,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 11.dp),
        )
        HorizontalDivider(Modifier.padding(top = 11.dp), thickness = 1.dp, color = colors.hairline)
        Row(
            Modifier.padding(top = 11.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                Modifier.weight(1f).horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                cardTags(card).forEach { chip ->
                    Box(
                        Modifier
                            .height(24.dp)
                            .clip(LokipsShapes.pill)
                            .background(if (colors.isDark) BadgeBlue.copy(alpha = 0.22f) else SkyWash)
                            .padding(horizontal = 11.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(chip, style = cssText(14, 20f, FontWeight.SemiBold), color = accent, maxLines = 1)
                    }
                }
            }
            Box(
                Modifier
                    .height(34.dp)
                    .clip(LokipsShapes.pill)
                    .background(colors.blue)
                    .clickable(remember { MutableInteractionSource() }, null, onClick = onOpen)
                    .padding(horizontal = 16.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(card.ctaLabel, style = cssText(15, 15f, FontWeight.Bold), color = Color.White, maxLines = 1)
            }
        }
    }
}

/** Filled pill with a dot; the dot pulses for "live" / "breaking" (handoff §9). */
@Composable
private fun CardBadge(label: String, color: String) {
    val fill = when (color) {
        "dark" -> BadgeDark
        "red" -> BadgeRed
        else -> BadgeBlue
    }
    val pulses = label.contains("live", ignoreCase = true) || label.contains("breaking", ignoreCase = true)
    // A screenshot render holds still (the house rule for live effects).
    val dotAlpha = if (pulses && !LocalInspectionMode.current) {
        rememberInfiniteTransition(label = "badge")
            .animateFloat(1f, 0.25f, infiniteRepeatable(tween(800), RepeatMode.Reverse), label = "dot")
            .value
    } else {
        1f
    }
    Row(
        Modifier
            .height(24.dp)
            .clip(LokipsShapes.pill)
            .background(fill)
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(Modifier.size(8.dp).alpha(dotAlpha).background(Color.White.copy(alpha = 0.7f), CircleShape))
        Text(
            label.uppercase(),
            style = Kicker.copy(fontWeight = FontWeight.Bold),
            color = Color.White,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** "Rising in India" / "More stories". */
@Composable
internal fun SearchSectionHeader(title: String) {
    Text(
        title,
        style = cssText(19, 24f, FontWeight.Bold),
        color = LokipsTheme.colors.ink,
        modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 6.dp),
    )
}

/** One shell for both lists: kicker / title / count, an optional trailing graphic, a full-bleed hairline. */
@Composable
private fun ListRow(onOpen: () -> Unit, trailing: @Composable () -> Unit = {}, content: @Composable ColumnScope.() -> Unit) {
    Column {
        Row(
            Modifier
                .fillMaxWidth()
                .clickable(onClick = onOpen)
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(Modifier.weight(1f), content = content)
            trailing()
        }
        HorizontalDivider(thickness = 1.dp, color = LokipsTheme.colors.hairline)
    }
}

/** A "Rising in India" row: rank · category, hashtag, count, and its 7-day sparkline. */
@Composable
internal fun TrendRow(rank: Int, topic: TrendingTopic, onOpen: () -> Unit) {
    val colors = LokipsTheme.colors
    ListRow(onOpen, trailing = { if (topic.spark.size > 1) Sparkline(topic.spark) }) {
        // "1 · POLITICS"; an older server's list has no categories.
        Text("$rank · ${topic.category ?: "Trending"}".uppercase(), style = Kicker, color = colors.muted, maxLines = 1)
        Text(
            "#${topic.tag.removePrefix("#")}",
            style = cssText(18, 24f, FontWeight.Bold),
            color = colors.ink,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 2.dp),
        )
        Text(postsOnLokips(topic.count), style = cssText(13, 18f), color = colors.muted, modifier = Modifier.padding(top = 1.dp))
    }
}

/** A News "More stories" row: source · time, headline, count. */
@Composable
internal fun FeatureRow(card: HeroCard, onOpen: () -> Unit) {
    val colors = LokipsTheme.colors
    ListRow(onOpen) {
        Text(card.badgeLabel.uppercase(), style = Kicker, color = colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(
            card.headline,
            style = cssText(17, 22f, FontWeight.SemiBold),
            color = colors.ink,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 2.dp),
        )
        if (card.postCount > 0) {
            Text(postsOnLokips(card.postCount), style = cssText(13, 18f), color = colors.muted, modifier = Modifier.padding(top = 1.dp))
        }
    }
}

@Composable
private fun Sparkline(values: List<Int>) {
    val blue = LokipsTheme.colors.blue
    Canvas(Modifier.size(48.dp, 24.dp)) {
        val path = Path()
        sparkPoints(values, size.width, size.height, 2.dp.toPx()).forEachIndexed { i, (x, y) ->
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        drawPath(path, blue, style = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

/** Web `sparkPoints`' rule: scaled to the series' own min..max, rising up the box; flat → mid-line. */
internal fun sparkPoints(values: List<Int>, w: Float, h: Float, pad: Float): List<Pair<Float, Float>> {
    val min = values.min()
    val span = values.max() - min
    return values.mapIndexed { i, v ->
        val x = pad + i * (w - 2 * pad) / (values.size - 1)
        val y = if (span == 0) h / 2 else h - pad - (v - min) * (h - 2 * pad) / span
        x to y
    }
}
