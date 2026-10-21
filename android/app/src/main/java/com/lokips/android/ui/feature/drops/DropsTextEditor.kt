@file:OptIn(ExperimentalTextApi::class)

package com.lokips.android.ui.feature.drops

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.drag
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.OffsetMapping
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.input.TransformedText
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import kotlin.math.roundToInt

/** The editor's "Effects": a stroke, shadow or glow, or a motion. */
private data class TextLookPreset(
    val name: String,
    val outline: Boolean = false,
    val shadow: Boolean = false,
    val glow: Boolean = false,
    val motion: TextMotion = TextMotion.NONE,
)

private val LOOKS = listOf(
    TextLookPreset("Clean"),
    TextLookPreset("Stroke", outline = true),
    TextLookPreset("Shadow", shadow = true),
    TextLookPreset("Neon", glow = true),
    TextLookPreset("Fade", motion = TextMotion.FADE),
    TextLookPreset("Pop", motion = TextMotion.POP),
    TextLookPreset("Rise", motion = TextMotion.RISE),
    TextLookPreset("Flicker", motion = TextMotion.FLICKER),
    TextLookPreset("Pulse", motion = TextMotion.PULSE),
    TextLookPreset("Wave", motion = TextMotion.WAVE),
    TextLookPreset("Type", motion = TextMotion.TYPE),
)

private enum class Drawer { NONE, COLOR, EFFECTS }

/**
 * The text tool (`text-editor.tsx`): type over the drop, then Done. Size on the
 * left rail; fonts in a row; colour, background, alignment and effects in the
 * bar. The keyboard stays up throughout. Undo steps back through the last 12 looks.
 * [draft] is the sticker being edited, or null for a new one.
 */
@Composable
internal fun TextEditor(draft: TextSticker?, onCommit: (TextSticker) -> Unit, onClose: () -> Unit) {
    var look by remember { mutableStateOf(draft ?: TextSticker(text = "")) }
    var field by remember { mutableStateOf(TextFieldValue(look.text, TextRange(look.text.length))) }
    var drawer by remember { mutableStateOf(Drawer.NONE) }
    val past = remember { mutableStateListOf<TextSticker>() }
    val focus = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current

    fun snapshot() {
        past.add(look)
        if (past.size > 12) past.removeAt(0)
    }

    fun undo() {
        val previous = past.removeLastOrNull() ?: return
        look = previous
        field = TextFieldValue(previous.text, TextRange(previous.text.length))
    }

    fun finish() {
        if (look.text.isBlank()) {
            onClose()
            return
        }
        onCommit(look.copy(text = look.text.trim(), glow = look.glow || look.font == StoryFont.NEON))
    }

    LaunchedEffect(Unit) {
        focus.requestFocus()
        keyboard?.show()
    }
    BackHandler(onBack = onClose)

    Column(
        Modifier
            .fillMaxSize()
            .background(DropsPalette.Ink.copy(alpha = 0.45f))
            .windowInsetsPadding(WindowInsets.safeDrawing),
    ) {
        Row(Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            BarText("Undo", enabled = past.isNotEmpty(), onClick = ::undo)
            Spacer(Modifier.weight(1f))
            BarText("Done", onClick = ::finish)
        }
        Box(
            Modifier
                .weight(1f)
                .fillMaxWidth(),
        ) {
            Box(
                Modifier
                    .fillMaxWidth()
                    .padding(start = 56.dp, end = 56.dp, top = 64.dp),
                contentAlignment = when (look.align) {
                    StoryAlign.LEFT -> Alignment.TopStart
                    StoryAlign.CENTER -> Alignment.TopCenter
                    StoryAlign.RIGHT -> Alignment.TopEnd
                },
            ) {
                EditorField(
                    look = look,
                    value = field,
                    onValueChange = {
                        field = it
                        look = look.copy(text = it.text)
                    },
                    focus = focus,
                )
            }
            SizeRail(
                value = look.size,
                onChange = { size, commit ->
                    if (commit) snapshot()
                    look = look.copy(size = size)
                },
                modifier = Modifier.padding(start = 4.dp, top = 8.dp),
            )
        }
        if (drawer == Drawer.COLOR) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(start = 16.dp, end = 16.dp, bottom = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally),
            ) {
                StoryColor.entries.forEach { color ->
                    Box(
                        Modifier
                            .size(36.dp)
                            .border(2.dp, if (look.color == color) DropsPalette.Paper else Color.Transparent, CircleShape)
                            .padding(3.dp)
                            .clip(CircleShape)
                            .background(color.color)
                            .clickable(onClickLabel = color.name.lowercase(), role = Role.Button) {
                                snapshot()
                                look = look.copy(color = color)
                            },
                    )
                }
            }
        }
        if (drawer == Drawer.EFFECTS) Effects(look, onPick = { preset ->
            snapshot()
            look = look.copy(outline = preset.outline, shadow = preset.shadow, glow = preset.glow, motion = preset.motion)
        })
        Row(
            Modifier
                .horizontalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            StoryFont.entries.forEach { font ->
                val on = look.font == font
                Box(
                    Modifier
                        .height(40.dp)
                        .clip(RoundedCornerShape(6.dp))
                        .background(if (on) DropsPalette.Paper else Color.Transparent)
                        .clickable(role = Role.RadioButton) {
                            snapshot()
                            look = look.copy(font = font)
                        }
                        .padding(horizontal = 12.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        font.shown(font.label),
                        style = font.textStyle().copy(color = if (on) DropsPalette.Ink else DropsPalette.Paper, fontSize = 16.sp),
                    )
                }
            }
        }
        Row(
            Modifier
                .padding(start = 12.dp, end = 12.dp, bottom = 12.dp)
                .fillMaxWidth()
                .height(56.dp)
                .background(DropsPalette.Ink.copy(alpha = 0.7f), CircleShape)
                .padding(horizontal = 8.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            ToolMark("Fonts", pressed = true, onClick = { drawer = Drawer.NONE }) {
                Text("Aa", color = DropsPalette.Paper, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            }
            ToolMark("Color", pressed = drawer == Drawer.COLOR, onClick = {
                drawer = if (drawer == Drawer.COLOR) Drawer.NONE else Drawer.COLOR
            }) {
                Box(
                    Modifier
                        .size(24.dp)
                        .background(
                            Brush.sweepGradient(listOf(DropsPalette.Pink, DropsPalette.Blue, DropsPalette.Paper, DropsPalette.Pink)),
                            CircleShape,
                        ),
                )
            }
            ToolMark("Background", pressed = look.ground != TextGround.NONE, onClick = {
                snapshot()
                look = look.copy(
                    ground = when (look.ground) {
                        TextGround.NONE -> TextGround.PAPER
                        TextGround.PAPER -> TextGround.INK
                        TextGround.INK -> TextGround.NONE
                    },
                )
            }) {
                Box(
                    Modifier
                        .size(24.dp)
                        .border(2.dp, DropsPalette.Paper, CircleShape)
                        .background(
                            when (look.ground) {
                                TextGround.PAPER -> DropsPalette.Paper
                                TextGround.INK -> DropsPalette.Ink
                                TextGround.NONE -> Color.Transparent
                            },
                            CircleShape,
                        ),
                )
            }
            ToolMark("Alignment", pressed = look.align != StoryAlign.CENTER, onClick = {
                snapshot()
                look = look.copy(
                    align = when (look.align) {
                        StoryAlign.LEFT -> StoryAlign.CENTER
                        StoryAlign.CENTER -> StoryAlign.RIGHT
                        StoryAlign.RIGHT -> StoryAlign.LEFT
                    },
                )
            }) {
                Icon(
                    when (look.align) {
                        StoryAlign.LEFT -> DropsIcons.AlignLeft
                        StoryAlign.CENTER -> DropsIcons.AlignCenter
                        StoryAlign.RIGHT -> DropsIcons.AlignRight
                    },
                    contentDescription = null,
                    tint = DropsPalette.Paper,
                    modifier = Modifier.size(20.dp),
                )
            }
            ToolMark("Effects", pressed = drawer == Drawer.EFFECTS, onClick = {
                drawer = if (drawer == Drawer.EFFECTS) Drawer.NONE else Drawer.EFFECTS
            }) {
                Icon(Icons.Outlined.AutoAwesome, contentDescription = null, tint = DropsPalette.Paper, modifier = Modifier.size(20.dp))
            }
        }
    }
}

/** The text itself, styled as it will appear: per-line background, stroke, shadow or glow. */
@Composable
private fun EditorField(look: TextSticker, value: TextFieldValue, onValueChange: (TextFieldValue) -> Unit, focus: FocusRequester) {
    val density = LocalDensity.current
    val style = storyTextStyle(look)
    val padX = with(density) { look.size.sp.toPx() } * 0.28f
    val padY = with(density) { look.size.sp.toPx() } * 0.06f
    val padXDp = with(density) { padX.toDp() }
    val padYDp = with(density) { padY.toDp() }
    var layout by remember { mutableStateOf<TextLayoutResult?>(null) }
    val hasText = value.text.isNotBlank()
    val upper = remember(look.font) { CapsTransformation(look.font) }
    val stroke = if (look.ink == StoryColor.INK) DropsPalette.Paper else DropsPalette.Ink

    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        textStyle = style,
        cursorBrush = SolidColor(look.ink.color),
        visualTransformation = upper,
        onTextLayout = { layout = it },
        modifier = Modifier
            .widthIn(min = 2.dp)
            .focusRequester(focus)
            .lineGround({ layout }, if (hasText) look.ground else TextGround.NONE, padX, padY),
        decorationBox = { inner ->
            Box(Modifier.padding(horizontal = padXDp, vertical = padYDp)) {
                if (value.text.isEmpty()) {
                    Text("Add text", style = style.copy(color = DropsPalette.Paper.copy(alpha = 0.55f), shadow = null))
                }
                inner()
                if (look.outline && hasText) {
                    Text(
                        look.font.shown(value.text),
                        style = style.copy(
                            color = stroke,
                            shadow = null,
                            drawStyle = androidx.compose.ui.graphics.drawscope.Stroke(width = with(density) { 1.5.dp.toPx() }),
                        ),
                    )
                }
            }
        },
    )
}

/** Shows Strong, Deco and Squeeze in capitals while keeping what was typed (same length, so the cursor maps 1:1). */
private class CapsTransformation(private val font: StoryFont) : VisualTransformation {
    override fun filter(text: AnnotatedString): TransformedText =
        TransformedText(AnnotatedString(font.shown(text.text)), OffsetMapping.Identity)

    override fun equals(other: Any?): Boolean = other is CapsTransformation && other.font == font

    override fun hashCode(): Int = font.hashCode()
}

/** The effects drawer: a sample of the text in each look. */
@Composable
private fun Effects(look: TextSticker, onPick: (TextLookPreset) -> Unit) {
    val sample = look.text.trim().take(8).ifEmpty { "Aa" }
    val active = LOOKS.firstOrNull { it.outline == look.outline && it.shadow == look.shadow && it.glow == look.glow && it.motion == look.motion }
        ?: LOOKS.first()
    Column(
        Modifier
            .padding(start = 12.dp, end = 12.dp, bottom = 8.dp)
            .fillMaxWidth()
            .background(DropsPalette.Ink.copy(alpha = 0.8f), RoundedCornerShape(16.dp))
            .border(1.dp, DropsPalette.Paper.copy(alpha = 0.15f), RoundedCornerShape(16.dp))
            .padding(start = 12.dp, end = 12.dp, top = 12.dp, bottom = 8.dp),
    ) {
        Text(
            "EFFECTS",
            color = DropsPalette.Paper.copy(alpha = 0.6f),
            fontSize = 10.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = 0.18.em,
            modifier = Modifier.padding(horizontal = 4.dp),
        )
        Row(
            Modifier
                .padding(top = 8.dp)
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            LOOKS.forEach { preset ->
                val on = preset == active
                Column(
                    Modifier
                        .width(64.dp)
                        .clickable(onClickLabel = preset.name, role = Role.RadioButton) { onPick(preset) },
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Box(
                        Modifier
                            .size(64.dp)
                            .clip(RoundedCornerShape(16.dp))
                            .background(DropsPalette.Stage)
                            .border(if (on) 2.dp else 1.dp, DropsPalette.Paper.copy(alpha = if (on) 1f else 0.15f), RoundedCornerShape(16.dp)),
                        contentAlignment = Alignment.Center,
                    ) {
                        TextFace(
                            look.copy(
                                text = sample,
                                size = 18f,
                                color = look.ink,
                                ground = TextGround.NONE,
                                outline = preset.outline,
                                shadow = preset.shadow,
                                glow = preset.glow,
                                motion = preset.motion,
                            ),
                        )
                    }
                    Text(
                        preset.name,
                        color = DropsPalette.Paper.copy(alpha = if (on) 1f else 0.6f),
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Medium,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.padding(top = 4.dp),
                    )
                }
            }
        }
    }
}

/** Text size, 18 to 64: drag along the rail (top is biggest). */
@Composable
private fun SizeRail(value: Float, onChange: (Float, Boolean) -> Unit, modifier: Modifier = Modifier) {
    val change by rememberUpdatedState(onChange)
    fun read(y: Float, height: Int): Float = (18 + (1f - y / height).coerceIn(0f, 1f) * 46).roundToInt().toFloat()
    BoxWithConstraints(
        modifier
            .size(48.dp, 192.dp)
            .pointerInput(Unit) {
                awaitEachGesture {
                    val down = awaitFirstDown()
                    down.consume()
                    change(read(down.position.y, size.height), true)
                    drag(down.id) { moved ->
                        moved.consume()
                        change(read(moved.position.y, size.height), false)
                    }
                }
            },
    ) {
        Box(
            Modifier
                .align(Alignment.Center)
                .padding(vertical = 12.dp)
                .width(4.dp)
                .fillMaxHeight()
                .background(DropsPalette.Paper, CircleShape),
        )
        Box(
            Modifier
                .align(Alignment.TopCenter)
                .offset(y = maxHeight * ((64f - value) / 46f) - 14.dp)
                .size(28.dp)
                .shadow(2.dp, CircleShape)
                .background(DropsPalette.Paper, CircleShape)
                .border(1.dp, DropsPalette.Ink.copy(alpha = 0.1f), CircleShape),
        )
    }
}

@Composable
private fun BarText(text: String, enabled: Boolean = true, onClick: () -> Unit) {
    Text(
        text,
        color = DropsPalette.Paper,
        fontSize = 14.sp,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier
            .alpha(if (enabled) 1f else 0.4f)
            .clip(CircleShape)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 4.dp, vertical = 12.dp),
    )
}

@Composable
private fun ToolMark(label: String, pressed: Boolean, onClick: () -> Unit, content: @Composable () -> Unit) {
    Box(
        Modifier
            .size(44.dp)
            .clip(CircleShape)
            .background(if (pressed) DropsPalette.Paper.copy(alpha = 0.15f) else Color.Transparent)
            .clickable(onClickLabel = label, role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { content() }
}
