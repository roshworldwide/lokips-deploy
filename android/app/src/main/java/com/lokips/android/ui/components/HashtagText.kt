package com.lokips.android.ui.components

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withLink
import androidx.compose.ui.unit.sp
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme

/**
 * Post body with tappable `#hashtag` / `@mention` tokens in brand blue — port of
 * iOS `HashtagText`. Taps fire callbacks; the parent handles navigation.
 */
@Composable
fun HashtagText(
    content: String,
    modifier: Modifier = Modifier,
    fontSize: Int = 15,
    onHashtag: ((String) -> Unit)? = null,
    onMention: ((String) -> Unit)? = null,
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
