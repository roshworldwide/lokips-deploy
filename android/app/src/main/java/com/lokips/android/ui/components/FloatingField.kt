package com.lokips.android.ui.components

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme

/**
 * Web-style floating-label input — port of iOS `LokipsFloatingField`. Label
 * floats up on focus/fill; border goes #CFD9DE → #1D9BF0 (focus) / #F4212E
 * (error). 56dp tall, 4dp corners.
 */
@Composable
fun LokipsFloatingField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    isSecure: Boolean = false,
    error: String? = null,
    keyboardType: KeyboardType = KeyboardType.Text,
    imeAction: ImeAction = ImeAction.Next,
    autoCapitalize: Boolean = false,
    trailing: @Composable (() -> Unit)? = null,
) {
    val colors = LokipsTheme.colors
    var focused by remember { mutableStateOf(false) }
    val active = focused || value.isNotEmpty()

    val borderColor = when {
        error != null -> colors.error
        focused -> colors.blue
        else -> colors.border
    }
    val labelColor = when {
        error != null -> colors.error
        focused -> colors.blue
        else -> colors.muted
    }
    val labelSize by animateFloatAsState(if (active) 13f else 17f, tween(150), label = "labelSize")
    val labelOffset by animateDpAsState(if (active) (-12).dp else 0.dp, tween(150), label = "labelOffset")
    val fieldOffset by animateDpAsState(if (active) 8.dp else 0.dp, tween(150), label = "fieldOffset")

    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(56.dp)
                .border(1.dp, borderColor, LokipsShapes.field)
                .padding(horizontal = 12.dp, vertical = 8.dp),
        ) {
            Text(
                text = label,
                style = TextStyle(fontFamily = InterFamily, fontSize = labelSize.sp),
                color = labelColor,
                modifier = Modifier.align(Alignment.CenterStart).offset(y = labelOffset),
            )
            BasicTextField(
                value = value,
                onValueChange = onValueChange,
                singleLine = true,
                textStyle = TextStyle(fontFamily = InterFamily, fontSize = 17.sp, color = colors.ink),
                cursorBrush = SolidColor(colors.blue),
                visualTransformation = if (isSecure) PasswordVisualTransformation() else VisualTransformation.None,
                keyboardOptions = KeyboardOptions(
                    keyboardType = keyboardType,
                    imeAction = imeAction,
                    capitalization = if (autoCapitalize) KeyboardCapitalization.Sentences else KeyboardCapitalization.None,
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .align(Alignment.CenterStart)
                    .offset(y = fieldOffset)
                    .padding(end = if (trailing != null) 36.dp else 0.dp)
                    .onFocusChanged { focused = it.isFocused },
            )
            if (trailing != null) {
                Box(Modifier.align(Alignment.CenterEnd)) { trailing() }
            }
        }
        if (error != null) {
            Text(text = error, style = TextStyle(fontFamily = InterFamily, fontSize = 13.sp), color = colors.error)
        }
    }
}
