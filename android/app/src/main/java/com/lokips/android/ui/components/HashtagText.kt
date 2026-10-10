package com.lokips.android.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withLink
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lokips.android.core.common.PostTextRun
import com.lokips.android.core.common.splitFences
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Post body with tappable `#hashtag` / `@mention` tokens in brand blue — port of
 * iOS `HashtagText`. Taps fire callbacks; the parent handles navigation.
 *
 * ```lang fenced blocks render as code blocks ([splitFences], same rule as web);
 * an unclosed fence — e.g. one cut by "Show more" — stays plain text.
 */
@Composable
fun HashtagText(
    content: String,
    modifier: Modifier = Modifier,
    fontSize: Int = 15,
    onHashtag: ((String) -> Unit)? = null,
    onMention: ((String) -> Unit)? = null,
) {
    val runs = remember(content) { splitFences(content) }
    if (runs.none { it is PostTextRun.Code }) {
        TokenText(content, modifier, fontSize, onHashtag, onMention)
        return
    }
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        runs.forEach { run ->
            when (run) {
                is PostTextRun.Code -> CodeBlock(run, fontSize)
                // The newlines around a fence are the block's own spacing.
                is PostTextRun.Text -> run.text.trim('\n').takeIf { it.isNotBlank() }?.let {
                    TokenText(it, Modifier, fontSize, onHashtag, onMention)
                }
            }
        }
    }
}

@Composable
private fun TokenText(
    content: String,
    modifier: Modifier,
    fontSize: Int,
    onHashtag: ((String) -> Unit)?,
    onMention: ((String) -> Unit)?,
) {
    val colors = LokipsTheme.colors
    val linkStyles = TextLinkStyles(
        style = SpanStyle(color = colors.blue, fontWeight = FontWeight.Medium),
    )
    val token = Regex("[#@][A-Za-z0-9_]+")

    val annotated = buildAnnotatedString {
        var cursor = 0
        for (match in token.findAll(content)) {
            if (match.range.first > cursor) {
                append(content.substring(cursor, match.range.first))
            }
            val value = match.value
            val isHashtag = value.startsWith("#")
            val name = value.drop(1)
            withLink(
                LinkAnnotation.Clickable(tag = value, styles = linkStyles) {
                    if (isHashtag) onHashtag?.invoke(name) else onMention?.invoke(name)
                },
            ) {
                append(value)
            }
            cursor = match.range.last + 1
        }
        if (cursor < content.length) append(content.substring(cursor))
    }

    Text(
        text = annotated,
        modifier = modifier,
        style = androidx.compose.ui.text.TextStyle(fontFamily = InterFamily, fontSize = fontSize.sp),
        color = colors.ink,
    )
}

/** Monospace, horizontally scrollable; small language label when the fence names one. */
@Composable
private fun CodeBlock(run: PostTextRun.Code, fontSize: Int) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(colors.hover)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        if (run.lang.isNotEmpty()) {
            Text(run.lang.uppercase(), style = LokipsType.sans(10, FontWeight.SemiBold), color = colors.muted)
        }
        Row(modifier = Modifier.horizontalScroll(rememberScrollState())) {
            Text(run.code, style = LokipsType.mono(fontSize - 2), color = colors.ink)
        }
    }
}
