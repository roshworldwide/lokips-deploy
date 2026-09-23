package com.lokips.android.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Six single-digit boxes for a verification code — port of iOS `OTPBoxesField`.
 * A transparent BasicTextField captures typing/paste; the boxes render each
 * digit and the active box highlights. Fires [onComplete] when full.
 */
@Composable
fun OtpBoxesField(
    code: String,
    onCodeChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    count: Int = 6,
    hasError: Boolean = false,
    onComplete: (() -> Unit)? = null,
) {
    val colors = LokipsTheme.colors
    val focusRequester = remember { FocusRequester() }

    BasicTextField(
        value = code,
        onValueChange = { new ->
            val filtered = new.filter { it.isDigit() }.take(count)
            onCodeChange(filtered)
            if (filtered.length == count) onComplete?.invoke()
        },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        cursorBrush = SolidColor(Color.Transparent),
        modifier = modifier.fillMaxWidth().focusRequester(focusRequester),
        decorationBox = {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                repeat(count) { index ->
                    val char = code.getOrNull(index)?.toString() ?: ""
                    val isCurrent = index == code.length && code.length < count
                    val filled = char.isNotEmpty()
                    val border = when {
                        hasError -> colors.error
                        filled || isCurrent -> colors.blue
                        else -> colors.border
                    }
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(56.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(colors.background)
                            .border(if (isCurrent) 2.dp else 1.5.dp, border, RoundedCornerShape(10.dp)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(text = char, style = LokipsType.sans(22, FontWeight.Bold), color = colors.ink)
                    }
                }
            }
        },
    )

    LaunchedEffect(Unit) { focusRequester.requestFocus() }
}

/** Circular emoji header used by the verification screens — port of iOS `EmojiCircle`. */
@Composable
fun EmojiCircle(emoji: String, size: Dp = 64.dp, modifier: Modifier = Modifier) {
    Box(
        modifier = modifier.size(size).clip(CircleShape).background(LokipsTheme.colors.hover),
        contentAlignment = Alignment.Center,
    ) {
        Text(text = emoji, fontSize = (size.value * 0.5f).sp)
    }
}
