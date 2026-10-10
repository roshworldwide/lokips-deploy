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
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.data.model.HeroCard
import com.lokips.android.ui.components.lokipsCard
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/*
 * The admin-curated Search cards (Admin Dev Handoff §9): the hero card on
 * Trending and News, and News' "More stories" rows. Published from the Lokips
 * Admin panel; read from `GET /trending` and `GET /news`. The handoff's
 * "FrostGlass" mock decides what a card shows and what a tap does; the look is
 * the app's own — `lokipsCard` surface, theme tokens only, rows like the
 * Trending rows above them — so dark mode comes from the tokens.
 */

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

/** Hero cards stacked at the top of a tab, with the screen's usual 16dp gutter. */
@Composable
internal fun HeroCardStack(cards: List<HeroCard>, onOpen: (HeroCard) -> Unit) {
    Column(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        cards.forEach { card -> HeroCardView(card, onOpen = { onOpen(card) }) }
    }
}

/** Badge + count, headline, divider, chips + CTA. The whole card and the CTA do the same thing. */
@Composable
internal fun HeroCardView(card: HeroCard, onOpen: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        Modifier
            .fillMaxWidth()
            .clip(LokipsShapes.card)
            .clickable(onClick = onOpen)
            .lokipsCard(),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.weight(1f)) { CardBadge(card.badgeLabel, card.badgeColor) }
            if (card.postCount > 0) {
                Text(postsOnLokips(card.postCount), style = LokipsType.sans(13), color = colors.muted, maxLines = 1)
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
            // Chips read like the results' tab pills (hover fill, ink text), minus the tap.
            Row(
                Modifier.weight(1f).horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                card.chips.take(4).forEach { chip ->
                    Text(
                        chip,
                        style = LokipsType.sans(13, FontWeight.SemiBold),
                        color = colors.ink,
                        maxLines = 1,
                        modifier = Modifier
                            .clip(LokipsShapes.pill)
                            .background(colors.hover)
                            .padding(horizontal = 14.dp, vertical = 7.dp),
                    )
                }
            }
            // The compact filled pill of Search's Follow button.
            Text(
                card.ctaLabel,
                style = LokipsType.sans(13, FontWeight.SemiBold),
                color = colors.onBrand,
                maxLines = 1,
                modifier = Modifier
                    .clip(LokipsShapes.pill)
                    .background(colors.blue)
                    .clickable(remember { MutableInteractionSource() }, null, onClick = onOpen)
                    .padding(horizontal = 16.dp, vertical = 7.dp),
            )
        }
    }
}

/** Filled pill with a dot; the dot pulses for "live" / "breaking" (handoff §9). */
@Composable
private fun CardBadge(label: String, color: String) {
    val colors = LokipsTheme.colors
    // The admin's colour stays semantic, mapped onto the theme: brand, inverse, error.
    val (fill, text) = when (color) {
        "dark" -> colors.ink to colors.background
        "red" -> colors.error to colors.onBrand
        else -> colors.blue to colors.onBrand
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
            .padding(horizontal = 10.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(Modifier.size(6.dp).alpha(dotAlpha).background(text, CircleShape))
        Text(
            label,
            style = LokipsType.sans(12, FontWeight.Bold),
            color = text,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** A News "More stories" row: source · time, headline, count — laid out like a Trending row. */
@Composable
internal fun FeatureRow(card: HeroCard, onOpen: () -> Unit) {
    val colors = LokipsTheme.colors
    Column {
        Column(
            Modifier
                .fillMaxWidth()
                .clickable(onClick = onOpen)
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(card.badgeLabel, style = LokipsType.sans(12), color = colors.muted, maxLines = 1)
            Text(
                card.headline,
                style = LokipsType.sans(17, FontWeight.Bold),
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

/** "Rising in India" / "More stories" — the feed's card-title style ("Who to follow"). */
@Composable
internal fun SearchSectionHeader(title: String) {
    Text(
        title,
        style = LokipsType.sans(18, FontWeight.Bold),
        color = LokipsTheme.colors.ink,
        modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 4.dp),
    )
}
