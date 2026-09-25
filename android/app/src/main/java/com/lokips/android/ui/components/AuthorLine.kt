package com.lokips.android.ui.components

import androidx.compose.foundation.layout.LayoutScopeMarker
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.Stable
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * One-line author row: name, badges, @handle, time, vertically centred. The
 * children marked [AuthorLineScope.shrinkable] (the name and the @handle)
 * share whatever width the rest leave, each giving some up in proportion to its
 * natural width when the line is too long, like the web card's flex
 * `min-w-0 truncate`. Everything else keeps its natural width, so [BotBadge]
 * is never truncated.
 *
 * A Row can't do this. `weight` splits the leftover by fixed ratios, so a
 * weighted name beside an unweighted @handle absorbs a long badge's whole
 * width, and weighting both strands a short name's unused share.
 */
@Composable
fun AuthorLine(
    modifier: Modifier = Modifier,
    spacing: Dp = 4.dp,
    content: @Composable AuthorLineScope.() -> Unit,
) {
    Layout(content = { AuthorLineScopeInstance.content() }, modifier = modifier) { measurables, constraints ->
        val gap = spacing.roundToPx()
        val shrinks = measurables.map { it.layoutId === Shrinkable }
        val placeables = arrayOfNulls<Placeable>(measurables.size)
        val loose = Constraints(maxHeight = constraints.maxHeight)
        var used = gap * (measurables.size - 1).coerceAtLeast(0)
        fun room() = if (constraints.hasBoundedWidth) (constraints.maxWidth - used).coerceAtLeast(0) else Constraints.Infinity

        measurables.forEachIndexed { i, m ->
            if (!shrinks[i]) placeables[i] = m.measure(loose.copy(maxWidth = room())).also { used += it.width }
        }
        val natural = IntArray(measurables.size) { if (shrinks[it]) measurables[it].maxIntrinsicWidth(loose.maxHeight) else 0 }
        val total = natural.sum()
        val room = room()
        measurables.forEachIndexed { i, m ->
            if (shrinks[i]) {
                val share = if (total <= room) natural[i] else (room.toLong() * natural[i] / total).toInt()
                placeables[i] = m.measure(loose.copy(maxWidth = share))
            }
        }

        val row = placeables.map { it!! }
        val width = (row.sumOf { it.width } + gap * (row.size - 1).coerceAtLeast(0))
            .coerceIn(constraints.minWidth, constraints.maxWidth)
        val height = (row.maxOfOrNull { it.height } ?: 0).coerceIn(constraints.minHeight, constraints.maxHeight)
        layout(width, height) {
            var x = 0
            row.forEach {
                it.placeRelative(x, (height - it.height) / 2)
                x += it.width + gap
            }
        }
    }
}

@LayoutScopeMarker
@Immutable
interface AuthorLineScope {
    /** Lets this child give up width when the line overflows. */
    @Stable
    fun Modifier.shrinkable(): Modifier = layoutId(Shrinkable)
}

private object AuthorLineScopeInstance : AuthorLineScope

private object Shrinkable
