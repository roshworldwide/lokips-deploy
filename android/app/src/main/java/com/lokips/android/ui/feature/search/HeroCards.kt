package com.lokips.android.ui.feature.search

import android.content.Context
import android.net.Uri
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.data.model.HeroCard
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/*
 * The admin-curated Search cards (Admin Dev Handoff §9, design "Lokips
 * FrostGlass PhoneFormat"): the big hero card on Trending and News, and News'
 * "More stories" rows. Published from the Lokips Admin panel; read from
 * `GET /trending` and `GET /news`.
 */

// The handoff's badge fills, plus the sky tints of the design's frost.
private val BadgeBlue = Color(0xFF0284C7)
private val BadgeDark = Color(0xFF0C4A6E)
private val BadgeRed = Color(0xFFDC2626)
private val Sky = Color(0xFF7DD3FC)
private val SkyWash = Color(0xFFE0F2FE)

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

/** The light-blue frost behind hero cards, fading into the page. Cards stack inside it. */
@Composable
internal fun HeroBand(cards: List<HeroCard>, onOpen: (HeroCard) -> Unit) {
    val colors = LokipsTheme.colors
    val wash = if (colors.isDark) BadgeBlue.copy(alpha = 0.18f) else SkyWash
    Column(
        Modifier
            .fillMaxWidth()
            .background(Brush.verticalGradient(listOf(wash, colors.background)))
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        cards.forEach { card -> HeroCardView(card, onOpen = { onOpen(card) }) }
    }
}

/** Badge + count, headline, divider, chips + CTA. The whole card and the CTA do the same thing. */
@Composable
internal fun HeroCardView(card: HeroCard, onOpen: () -> Unit) {
    val colors = LokipsTheme.colors
    val accent = if (colors.isDark) Sky else BadgeBlue
    val shape = RoundedCornerShape(16.dp)
    Column(
        Modifier
            .fillMaxWidth()
            .shadow(2.dp, shape)
            .clip(shape)
            .background(colors.surface)
            .border(1.5.dp, if (colors.isDark) BadgeBlue.copy(alpha = 0.6f) else Sky, shape)
            .clickable(onClick = onOpen)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.weight(1f)) { CardBadge(card.badgeLabel, card.badgeColor) }
            if (card.postCount > 0) {
                Text(postsOnLokips(card.postCount), style = LokipsType.sans(13, FontWeight.SemiBold), color = accent, maxLines = 1)
            }
        }
        Text(
            card.headline,
            style = LokipsType.sans(17, FontWeight.Bold),
            color = colors.ink,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        HorizontalDivider(color = colors.border)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                Modifier.weight(1f).horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                card.chips.take(4).forEach { chip ->
                    Text(
                        chip,
                        style = LokipsType.sans(13, FontWeight.SemiBold),
                        color = accent,
                        maxLines = 1,
                        modifier = Modifier
                            .clip(LokipsShapes.pill)
                            .background(if (colors.isDark) BadgeBlue.copy(alpha = 0.22f) else SkyWash)
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                    )
                }
            }
            Text(
                card.ctaLabel,
                style = LokipsType.sans(14, FontWeight.Bold),
                color = colors.onBrand,
                maxLines = 1,
                modifier = Modifier
                    .clip(LokipsShapes.pill)
                    .background(colors.blue)
                    .clickable(onClick = onOpen)
                    .padding(horizontal = 16.dp, vertical = 8.dp),
            )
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
            .clip(LokipsShapes.pill)
            .background(fill)
            .padding(horizontal = 10.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(Modifier.size(7.dp).alpha(dotAlpha).background(Color.White.copy(alpha = 0.85f), CircleShape))
        Text(
            label.uppercase(),
            style = LokipsType.sans(12, FontWeight.Bold).copy(letterSpacing = 1.sp),
            color = Color.White,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** A News "More stories" row: source · time, headline, count. */
@Composable
internal fun FeatureRow(card: HeroCard, onOpen: () -> Unit) {
    val colors = LokipsTheme.colors
    Column {
        Column(
            Modifier
                .fillMaxWidth()
                .clickable(onClick = onOpen)
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            Text(
                card.badgeLabel.uppercase(),
                style = LokipsType.sans(12, FontWeight.Medium).copy(letterSpacing = 1.sp),
                color = colors.muted,
                maxLines = 1,
            )
            Text(
                card.headline,
                style = LokipsType.sans(16, FontWeight.Bold),
                color = colors.ink,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (card.postCount > 0) {
                Text(postsOnLokips(card.postCount), style = LokipsType.sans(13), color = colors.muted)
            }
        }
        HorizontalDivider(color = colors.border)
    }
}

/** "Rising in India" / "More stories". */
@Composable
internal fun SearchSectionHeader(title: String) {
    Text(
        title,
        style = LokipsType.sans(20, FontWeight.Bold),
        color = LokipsTheme.colors.ink,
        modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 4.dp),
    )
}
