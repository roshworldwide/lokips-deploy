package com.lokips.android.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.text.appendInlineContent
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.isSpecified
import androidx.compose.ui.unit.sp
import com.lokips.android.data.model.SubscriptionTier
import kotlin.math.roundToInt

/**
 * Inter's cap height (1490 / 2048 em). The badges centre on the middle of the
 * capital letters — half a cap height above the baseline — not on the text
 * box, which would sit them too low (handoff "Verified badge" A4).
 */
private const val CAP_HEIGHT = 0.727f

/** Badge side for a name font: size × 0.88, to the nearest 0.5 dp, never under 13 dp (A4). */
internal fun badgeSizeDp(fontSizePx: Float, density: Float): Float =
    ((fontSizePx * 0.88f / density * 2).roundToInt() / 2f).coerceAtLeast(13f)

/** "{Plan} plan" for screen readers; Free has no badge and no label. */
internal val SubscriptionTier.planLabel: String?
    get() = when (this) {
        SubscriptionTier.PORTFOLIO -> "Portfolio plan"
        SubscriptionTier.BUREAUCRAT -> "Bureaucrat plan"
        SubscriptionTier.FREE -> null
    }

/** Soft dark glow behind a badge on photos/video (A3), keeping the badge's own colours. */
private fun Modifier.overMediaGlow(on: Boolean) = if (!on) this else drawBehind {
    drawCircle(
        Brush.radialGradient(listOf(Color.Black.copy(alpha = 0.30f), Color.Transparent)),
        radius = size.minDimension * 0.75f,
    )
}

/**
 * One row for every person's name (handoff "Badges after every name", B1.3):
 * name → verified seal → plan badge, both the same square size, centred on the
 * capital letters. The name truncates with "…"; the badges never do. Badges
 * come only from the API (`isVerified` and the tier) — never inferred.
 *
 * [showPlan] is false only under the Drops rings (A4); [overMedia] adds the
 * soft shadow for the Drops viewer and Clips (A3).
 */
@Composable
fun NameWithBadges(
    text: String,
    isVerified: Boolean,
    tier: SubscriptionTier,
    style: TextStyle,
    modifier: Modifier = Modifier,
    color: Color = Color.Unspecified,
    showPlan: Boolean = true,
    overMedia: Boolean = false,
    textModifier: Modifier = Modifier,
) {
    val density = LocalDensity.current
    val fontSize = if (style.fontSize.isSpecified) style.fontSize else 16.sp
    val fontPx = with(density) { fontSize.toPx() } // includes the user's font scale
    val size = badgeSizeDp(fontPx, density.density).dp
    val capHalf = (fontPx * CAP_HEIGHT / 2f).roundToInt()
    val plan = if (showPlan) tier.planLabel else null

    Row(modifier.semantics(mergeDescendants = true) {}, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
            text, style = style, color = color, maxLines = 1, overflow = TextOverflow.Ellipsis,
            modifier = textModifier.weight(1f, fill = false).alignByBaseline(),
        )
        if (isVerified) {
            VerifiedBadge(size, Modifier.alignBy { it.measuredHeight / 2 + capHalf }.overMediaGlow(overMedia))
        }
        if (plan != null) {
            Box(Modifier.alignBy { it.measuredHeight / 2 + capHalf }.overMediaGlow(overMedia)) {
                SubscriptionBadge(tier, size)
            }
        }
    }
}

/**
 * The name starting a sentence ("**Bapu Seth** ✦ liked your post", A5): the
 * badges ride inside the line right after the name, joined to it by no-break
 * spaces so they wrap together. `alternateText` is a plain space, so copying
 * the line never yields a stand-in symbol.
 */
@Composable
fun NameWithInlineBadges(
    name: AnnotatedString,
    plainName: String,
    isVerified: Boolean,
    tier: SubscriptionTier,
    rest: AnnotatedString,
    style: TextStyle,
    modifier: Modifier = Modifier,
    color: Color = Color.Unspecified,
    maxLines: Int = Int.MAX_VALUE,
) {
    val fontSize: TextUnit = if (style.fontSize.isSpecified) style.fontSize else 16.sp
    val side = (fontSize.value * 0.88f).coerceAtLeast(13f).sp
    val sideDp: Dp = with(LocalDensity.current) { side.toDp() }
    val plan = tier.planLabel
    val text = buildAnnotatedString {
        append(name)
        if (isVerified) { append(" "); appendInlineContent("verified", " ") }
        if (plan != null) { append(" "); appendInlineContent("plan", " ") }
        append(rest)
    }
    val inline = mapOf(
        "verified" to InlineTextContent(Placeholder(side, side, PlaceholderVerticalAlign.TextCenter)) { VerifiedBadge(sideDp) },
        "plan" to InlineTextContent(Placeholder(side, side, PlaceholderVerticalAlign.TextCenter)) { SubscriptionBadge(tier, sideDp) },
    )
    val spoken = listOfNotNull(plainName, if (isVerified) "Verified" else null, plan).joinToString(", ") + rest.text
    Text(
        text, style = style, color = color, inlineContent = inline, maxLines = maxLines, overflow = TextOverflow.Ellipsis,
        modifier = modifier.semantics { contentDescription = spoken },
    )
}
