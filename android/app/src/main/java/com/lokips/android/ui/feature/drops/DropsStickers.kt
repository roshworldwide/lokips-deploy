@file:OptIn(ExperimentalTextApi::class)

package com.lokips.android.ui.feature.drops

import android.graphics.ImageDecoder
import android.graphics.Typeface
import android.graphics.drawable.AnimatedImageDrawable
import android.os.Build
import android.widget.ImageView
import androidx.annotation.RequiresApi
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.EaseOutExpo
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateRotation
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.outlined.Place
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import coil3.compose.AsyncImage
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.JetBrainsMonoFamily
import java.util.UUID
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray

// ── Model ────────────────────────────────────────────────────────────────────
//
// The prototype's `DropSticker` (sticker-model.ts), same flat JSON: geometry in
// percent of the frame, `type`, then the face. It travels as the `stickers`
// multipart field of POST /drops and comes back on every drop; the backend
// validates every field (drops.routes.ts `Stickers`), so keep the two in step.

@Serializable
sealed class DropSticker {
    abstract val id: String
    abstract val x: Float
    abstract val y: Float
    abstract val scale: Float
    abstract val rotation: Float

    /** The same sticker at a new spot, size and angle. */
    abstract fun placed(x: Float, y: Float, scale: Float, rotation: Float): DropSticker
}

internal fun newStickerId(): String = UUID.randomUUID().toString()

@Serializable
@SerialName("text")
data class TextSticker(
    override val id: String = newStickerId(),
    override val x: Float = 50f,
    override val y: Float = 44f,
    override val scale: Float = 1f,
    override val rotation: Float = 0f,
    val text: String,
    val font: StoryFont = StoryFont.MODERN,
    val color: StoryColor = StoryColor.PAPER,
    val align: StoryAlign = StoryAlign.CENTER,
    val ground: TextGround = TextGround.NONE,
    val outline: Boolean = false,
    val shadow: Boolean = false,
    val glow: Boolean = false,
    val motion: TextMotion = TextMotion.NONE,
    val size: Float = 32f,
) : DropSticker() {
    override fun placed(x: Float, y: Float, scale: Float, rotation: Float) = copy(x = x, y = y, scale = scale, rotation = rotation)
}

/** A GIF the app bundles (`assets/drops/gifs/<src>.gif`) — an id, never a URL. */
@Serializable
@SerialName("gif")
data class GifSticker(
    override val id: String = newStickerId(),
    override val x: Float = 50f,
    override val y: Float = 44f,
    override val scale: Float = 1f,
    override val rotation: Float = 0f,
    val src: String,
    val title: String,
) : DropSticker() {
    override fun placed(x: Float, y: Float, scale: Float, rotation: Float) = copy(x = x, y = y, scale = scale, rotation = rotation)
}

@Serializable
@SerialName("poll")
data class PollSticker(
    override val id: String = newStickerId(),
    override val x: Float = 50f,
    override val y: Float = 44f,
    override val scale: Float = 1f,
    override val rotation: Float = 0f,
    val question: String,
    val options: List<String>,
) : DropSticker() {
    override fun placed(x: Float, y: Float, scale: Float, rotation: Float) = copy(x = x, y = y, scale = scale, rotation = rotation)
}

@Serializable
@SerialName("time")
data class TimeSticker(
    override val id: String = newStickerId(),
    override val x: Float = 50f,
    override val y: Float = 44f,
    override val scale: Float = 1f,
    override val rotation: Float = 0f,
    val label: String,
) : DropSticker() {
    override fun placed(x: Float, y: Float, scale: Float, rotation: Float) = copy(x = x, y = y, scale = scale, rotation = rotation)
}

@Serializable
@SerialName("hashtag")
data class HashtagSticker(
    override val id: String = newStickerId(),
    override val x: Float = 50f,
    override val y: Float = 44f,
    override val scale: Float = 1f,
    override val rotation: Float = 0f,
    val tag: String,
) : DropSticker() {
    override fun placed(x: Float, y: Float, scale: Float, rotation: Float) = copy(x = x, y = y, scale = scale, rotation = rotation)
}

@Serializable
@SerialName("location")
data class LocationSticker(
    override val id: String = newStickerId(),
    override val x: Float = 50f,
    override val y: Float = 44f,
    override val scale: Float = 1f,
    override val rotation: Float = 0f,
    val name: String,
) : DropSticker() {
    override fun placed(x: Float, y: Float, scale: Float, rotation: Float) = copy(x = x, y = y, scale = scale, rotation = rotation)
}

/**
 * Naming someone on a drop. Placed and previewed locally like any sticker, but
 * **not** sent in the `stickers` part: on upload it becomes a
 * `meta.mentions` entry (item 3, C1), which is what notifies the person and
 * makes the pill tappable in the viewer. One representation, so a drop never
 * draws the same mention twice.
 *
 * [userId] is what `meta.mentions` is keyed on, and is the one thing the picker
 * must not drop on the floor. Defaulted so a sticker decoded from an older drop
 * (which had no id) still reads; such a mention simply cannot be re-posted.
 */
@Serializable
@SerialName("mention")
data class MentionSticker(
    override val id: String = newStickerId(),
    override val x: Float = 50f,
    override val y: Float = 44f,
    override val scale: Float = 1f,
    override val rotation: Float = 0f,
    val handle: String,
    val name: String,
    val userId: String = "",
) : DropSticker() {
    override fun placed(x: Float, y: Float, scale: Float, rotation: Float) = copy(x = x, y = y, scale = scale, rotation = rotation)
}

/** Shows only its label; the link is never opened from a drop. */
@Serializable
@SerialName("link")
data class LinkSticker(
    override val id: String = newStickerId(),
    override val x: Float = 50f,
    override val y: Float = 44f,
    override val scale: Float = 1f,
    override val rotation: Float = 0f,
    val href: String,
    val label: String,
) : DropSticker() {
    override fun placed(x: Float, y: Float, scale: Float, rotation: Float) = copy(x = x, y = y, scale = scale, rotation = rotation)
}

/**
 * A sticker from the pack the app bundles (`assets/drops/stickers/<src>.webp`,
 * listed in [DROP_ART]) — an id, never a URL. Replaced the prototype's ten
 * drawn "graphic" stickers, which this build no longer reads.
 */
@Serializable
@SerialName("image")
data class ImageSticker(
    override val id: String = newStickerId(),
    override val x: Float = 50f,
    override val y: Float = 44f,
    override val scale: Float = 1f,
    override val rotation: Float = 0f,
    val src: String,
) : DropSticker() {
    override fun placed(x: Float, y: Float, scale: Float, rotation: Float) = copy(x = x, y = y, scale = scale, rotation = rotation)
}

@Serializable
enum class StoryFont(val label: String) {
    @SerialName("modern") MODERN("Modern"),
    @SerialName("classic") CLASSIC("Classic"),
    @SerialName("signature") SIGNATURE("Signature"),
    @SerialName("typewriter") TYPEWRITER("Typewriter"),
    @SerialName("strong") STRONG("Strong"),
    @SerialName("neon") NEON("Neon"),
    @SerialName("editor") EDITOR("Editor"),
    @SerialName("poster") POSTER("Poster"),
    @SerialName("bubble") BUBBLE("Bubble"),
    @SerialName("deco") DECO("Deco"),
    @SerialName("squeeze") SQUEEZE("Squeeze"),
}

@Serializable
enum class StoryColor(val color: Color) {
    @SerialName("paper") PAPER(DropsPalette.Paper),
    @SerialName("ink") INK(DropsPalette.Ink),
    @SerialName("blue") BLUE(DropsPalette.Blue),
    @SerialName("pink") PINK(DropsPalette.Pink),
    @SerialName("silver") SILVER(DropsPalette.Silver),
}

@Serializable
enum class StoryAlign(val textAlign: TextAlign) {
    @SerialName("left") LEFT(TextAlign.Left),
    @SerialName("center") CENTER(TextAlign.Center),
    @SerialName("right") RIGHT(TextAlign.Right),
}

@Serializable
enum class TextGround {
    @SerialName("none") NONE,
    @SerialName("paper") PAPER,
    @SerialName("ink") INK,
}

@Serializable
enum class TextMotion {
    @SerialName("none") NONE,
    @SerialName("type") TYPE,
    @SerialName("fade") FADE,
    @SerialName("pop") POP,
    @SerialName("rise") RISE,
    @SerialName("flicker") FLICKER,
    @SerialName("pulse") PULSE,
    @SerialName("wave") WAVE,
}

/** One sticker of the bundled pack: its file id, a label for screen readers, its gallery section. */
data class DropArt(val id: String, val label: String, val group: String)

/**
 * The "Lokips Drops — Desi Vibes" pack v1.1, in its manifest order: 512 px
 * transparent WebPs in `assets/drops/stickers/<id>.webp` (converted from its
 * PNGs at quality 90; 1.7 MB against 6.1). Groups are the gallery sections.
 */
val DROP_ART = listOf(
    DropArt("bhai_kya_scene_hai", "Bhai Kya Scene Hai?", "Desi Vibes"),
    DropArt("party_kab_hai", "Party Kab Hai?", "Desi Vibes"),
    DropArt("chai_peelo", "Chai Peelo", "Desi Vibes"),
    DropArt("jugaad_zindabad", "Jugaad Zindabad", "Desi Vibes"),
    DropArt("full_josh", "Full Josh", "Desi Vibes"),
    DropArt("arre_waah", "Arre Waah! (अरे वाह!)", "Desi Vibes"),
    DropArt("bas_kar_pagle", "Bas Kar Pagle, Rulayega Kya?", "Desi Vibes"),
    DropArt("mast_mahaul", "Mast Mahaul (मस्त माहौल)", "Desi Vibes"),
    DropArt("paisa_vasool", "Paisa Vasool", "Desi Vibes"),
    DropArt("chill_maar", "Chill Maar", "Desi Vibes"),
    DropArt("ist_late", "IST — 2 Ghante Late", "Desi Vibes"),
    DropArt("khana_lag_gaya", "Khana Lag Gaya!", "Desi Vibes"),
    DropArt("selfie_time", "Selfie Time!", "Desi Vibes"),
    DropArt("mummy_ko_mat_batana", "Mummy Ko Mat Batana", "Desi Vibes"),
    DropArt("sab_moh_maya_hai", "Sab Moh Maya Hai", "Desi Vibes"),
    DropArt("kaand_ho_gaya", "Kaand Ho Gaya!", "Desi Vibes"),
    DropArt("thoda_adjust_karo", "Thoda Adjust Karo", "Desi Vibes"),
    DropArt("bindaas", "Bindaas", "Desi Vibes"),
    DropArt("nachne_ka_mann_hai", "Nachne Ka Mann Hai", "Desi Vibes"),
    DropArt("diwali_wali_party", "Diwali Wali Party", "Desi Vibes"),
    DropArt("came_for_the_food", "I Came For The Food", "English"),
    DropArt("vibe_check_passed", "Vibe Check: Passed", "English"),
    DropArt("main_character_energy", "Main Character Energy", "English"),
    DropArt("social_battery_low", "Social Battery 1%", "English"),
    DropArt("plot_twist", "Plot Twist!", "English"),
    DropArt("whos_paying", "Who's Paying?", "English"),
    DropArt("brb_dancing", "BRB, Dancing", "English"),
    DropArt("zero_chill", "Zero Chill", "English"),
    DropArt("fashionably_late", "Fashionably Late", "English"),
    DropArt("save_me_a_seat", "Save Me A Seat", "English"),
    DropArt("tu_rehne_de_bhai", "Tu Rehne De Bhai", "Friend Roast"),
    DropArt("filter_ka_kamaal", "Filter Ka Kamaal Hai", "Friend Roast"),
    DropArt("tera_kuch_nahi_ho_sakta", "Tera Kuch Nahi Ho Sakta", "Friend Roast"),
    DropArt("aaya_bada_dj", "Aaya Bada DJ", "Friend Roast"),
    DropArt("treat_de_kanjoos", "Treat De, Kanjoos!", "Friend Roast"),
    DropArt("patakha_entry", "Patakha Entry!", "Diwali"),
    DropArt("laddoo_kahan_hai", "Laddoo Kahan Hai?", "Diwali"),
    DropArt("safai_se_thak_gaya", "Diwali Ki Safai, Thak Gaya Yaar", "Diwali"),
    DropArt("taash_party_shuru", "Taash Party Shuru!", "Diwali"),
    DropArt("happy_diwali_bhai_log", "Happy Diwali, Bhai Log!", "Diwali"),
)

/** The text colour: a paper or ink background flips it to the other one. */
internal val TextSticker.ink: StoryColor
    get() = when (ground) {
        TextGround.PAPER -> StoryColor.INK
        TextGround.INK -> StoryColor.PAPER
        TextGround.NONE -> color
    }

/** The GIFs bundled in `assets/drops/gifs/` (the prototype's library; there is no GIF search service). */
val DROP_GIFS = listOf(
    "ok", "lol", "wow", "hi", "bye", "yes", "no", "nah", "omg",
    "bruh", "mood", "same", "wait", "wild", "slay", "peak", "ship", "lessgo",
)

val HASHTAG_SUGGESTIONS = listOf("lokips", "mumbai", "drops", "cricket", "startup", "india", "today", "work")
val LOCATION_SUGGESTIONS = listOf("Mumbai", "Bandra", "Worli", "Pune", "Bengaluru", "Delhi", "Kalaburagi")

private val StickerJson = Json {
    ignoreUnknownKeys = true
    encodeDefaults = true
    coerceInputValues = true
}

/** The `stickers` multipart field. */
fun encodeStickers(stickers: List<DropSticker>): String =
    StickerJson.encodeToString(ListSerializer(DropSticker.serializer()), stickers)

/** A sticker this build doesn't know (a newer type) is skipped, never the whole drop. */
fun decodeStickers(array: JsonArray): List<DropSticker> = array.mapNotNull { element ->
    runCatching { StickerJson.decodeFromJsonElement(DropSticker.serializer(), element) }.getOrNull()
}

// ── Fonts ────────────────────────────────────────────────────────────────────
// System faces only, so nothing is downloaded or bundled: the prototype's web
// fonts (Caveat, Playfair, Cinzel, Oswald…) map to the nearest Android family.

// Lazy: built on first use, not when this file loads — on the JVM (unit tests)
// Typeface.create is a stub returning null, which broke every sticker test.
private val CasualFamily by lazy { FontFamily(Typeface.create("casual", Typeface.NORMAL)) }
private val CondensedFamily by lazy { FontFamily(Typeface.create("sans-serif-condensed", Typeface.NORMAL)) }

/** The handwritten face of "New event!" — Android's cursive family (the prototype's Caveat). */
internal val HandFamily = FontFamily.Cursive

internal fun StoryFont.textStyle(): TextStyle = when (this) {
    StoryFont.MODERN -> TextStyle(fontFamily = InterFamily, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.02).em)
    StoryFont.CLASSIC -> TextStyle(fontFamily = InterFamily, fontWeight = FontWeight.Medium)
    StoryFont.SIGNATURE -> TextStyle(fontFamily = HandFamily, fontWeight = FontWeight.SemiBold)
    StoryFont.TYPEWRITER -> TextStyle(fontFamily = JetBrainsMonoFamily, fontWeight = FontWeight.Medium)
    StoryFont.STRONG -> TextStyle(fontFamily = InterFamily, fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.03).em)
    StoryFont.NEON -> TextStyle(fontFamily = HandFamily, fontWeight = FontWeight.Bold)
    StoryFont.EDITOR -> TextStyle(fontFamily = FontFamily.Serif, letterSpacing = 0.04.em)
    StoryFont.POSTER -> TextStyle(fontFamily = FontFamily.Serif, fontWeight = FontWeight.Black)
    StoryFont.BUBBLE -> TextStyle(fontFamily = CasualFamily, fontWeight = FontWeight.ExtraBold)
    StoryFont.DECO -> TextStyle(fontFamily = FontFamily.Serif, fontWeight = FontWeight.Bold, letterSpacing = 0.12.em)
    StoryFont.SQUEEZE -> TextStyle(fontFamily = CondensedFamily, fontWeight = FontWeight.Medium, letterSpacing = (-0.03).em)
}

/** Strong, Deco and Squeeze are set in capitals. Char by char, so the length (and the cursor) never shifts. */
internal fun StoryFont.shown(text: String): String =
    if (this == StoryFont.STRONG || this == StoryFont.DECO || this == StoryFont.SQUEEZE) {
        buildString(text.length) { text.forEach { append(it.uppercaseChar()) } }
    } else {
        text
    }

/** The whole look of a text sticker, for the face and for the editor's field. */
@Composable
internal fun storyTextStyle(sticker: TextSticker): TextStyle {
    val density = LocalDensity.current
    val ink = sticker.ink.color
    val shadow = when {
        sticker.glow || sticker.font == StoryFont.NEON ->
            Shadow(sticker.color.color, Offset.Zero, with(density) { 14.dp.toPx() })
        sticker.shadow -> Shadow(Color(0x8C0C1424), Offset(0f, with(density) { 3.dp.toPx() }), with(density) { 9.dp.toPx() })
        else -> null
    }
    return sticker.font.textStyle().copy(
        color = ink,
        fontSize = sticker.size.sp,
        lineHeight = 1.35.em,
        textAlign = sticker.align.textAlign,
        shadow = shadow,
    )
}

/** Each line's rounded background (CSS box-decoration-break: clone), drawn from the text's layout. */
internal fun Modifier.lineGround(layout: () -> TextLayoutResult?, ground: TextGround, padX: Float, padY: Float): Modifier =
    if (ground == TextGround.NONE) {
        this
    } else {
        drawBehind {
            val text = layout() ?: return@drawBehind
            val fill = if (ground == TextGround.PAPER) DropsPalette.Paper else DropsPalette.Ink
            for (line in 0 until text.lineCount) {
                val left = text.getLineLeft(line)
                val right = text.getLineRight(line)
                if (right - left < 1f) continue
                drawRoundRect(
                    color = fill,
                    topLeft = Offset(left, text.getLineTop(line)),
                    size = Size(right - left + 2 * padX, text.getLineBottom(line) - text.getLineTop(line) + 2 * padY),
                    cornerRadius = CornerRadius(padX * 0.7f),
                )
            }
        }
    }

// ── Stage ────────────────────────────────────────────────────────────────────

/**
 * Stickers over a drop. Display-only without [onChange] (the viewer); with it
 * (the composer) one finger moves a sticker, two fingers scale and rotate it,
 * and while it is dragged a cross sits at the bottom right — let go on the
 * cross to delete it. Tapping a text sticker opens it in the text editor.
 *
 * The gesture runs on the stage rather than on each sticker, so the second
 * finger of a pinch can land anywhere (as the prototype's window listeners
 * allow), and the hit test accounts for each sticker's rotation and scale.
 */
@Composable
internal fun StickerStage(
    stickers: List<DropSticker>,
    modifier: Modifier = Modifier,
    animate: Boolean = true,
    onChange: ((List<DropSticker>) -> Unit)? = null,
    onEditText: (TextSticker) -> Unit = {},
) {
    val latest by rememberUpdatedState(stickers)
    val change by rememberUpdatedState(onChange)
    val edit by rememberUpdatedState(onEditText)
    val sizes = remember { HashMap<String, IntSize>() }
    var dragging by remember { mutableStateOf(false) }
    var overBin by remember { mutableStateOf(false) }
    val density = LocalDensity.current
    val navBottom = WindowInsets.navigationBars.getBottom(density)

    BoxWithConstraints(modifier.fillMaxSize()) {
        val stageW = constraints.maxWidth.toFloat()
        val stageH = constraints.maxHeight.toFloat()
        val bin = with(density) {
            val side = 56.dp.toPx()
            val right = stageW - 20.dp.toPx()
            val bottom = stageH - 112.dp.toPx() - navBottom
            Rect(right - side, bottom - side, right, bottom)
        }
        val slop = with(density) { 8.dp.toPx() }
        val gestures = if (onChange == null) {
            Modifier
        } else {
            Modifier.pointerInput(stageW, stageH, bin) {
                awaitEachGesture {
                    val first = awaitFirstDown(requireUnconsumed = false)
                    val target = latest.lastOrNull { it.hit(first.position, sizes[it.id], stageW, stageH, slop) }
                        ?: return@awaitEachGesture
                    first.consume()
                    var x = target.x
                    var y = target.y
                    var scale = target.scale
                    var rotation = target.rotation
                    var travel = 0f
                    var moved = false
                    var over = false
                    while (true) {
                        val event = awaitPointerEvent()
                        val pressed = event.changes.filter { it.pressed }
                        if (pressed.isEmpty()) break
                        if (pressed.size >= 2) {
                            moved = true
                            scale = (scale * event.calculateZoom()).coerceIn(0.45f, 2.6f)
                            rotation += event.calculateRotation()
                        } else {
                            val pan = event.calculatePan()
                            travel += pan.getDistance()
                            if (travel > viewConfiguration.touchSlop) moved = true
                            if (moved) {
                                x = (x + pan.x / stageW * 100f).coerceIn(4f, 96f)
                                y = (y + pan.y / stageH * 100f).coerceIn(4f, 96f)
                                over = bin.contains(pressed.first().position)
                                dragging = true
                                overBin = over
                            }
                        }
                        if (moved) {
                            val angle = ((rotation + 540f) % 360f) - 180f
                            change?.invoke(latest.map { if (it.id == target.id) it.placed(x, y, scale, angle) else it })
                        }
                        event.changes.forEach { if (it.positionChanged()) it.consume() }
                    }
                    dragging = false
                    overBin = false
                    when {
                        moved && over -> change?.invoke(latest.filterNot { it.id == target.id })
                        !moved -> (latest.firstOrNull { it.id == target.id } as? TextSticker)?.let { edit(it) }
                    }
                }
            }
        }

        Layout(
            modifier = Modifier.fillMaxSize().then(gestures),
            content = {
                stickers.forEach { sticker ->
                    key(sticker.id) {
                        Box(
                            Modifier.graphicsLayer {
                                rotationZ = sticker.rotation
                                scaleX = sticker.scale
                                scaleY = sticker.scale
                            },
                        ) { StickerFace(sticker, animate) }
                    }
                }
            },
        ) { measurables, constraints ->
            val loose = Constraints(maxWidth = constraints.maxWidth, maxHeight = constraints.maxHeight)
            val placeables = measurables.map { it.measure(loose) }
            placeables.forEachIndexed { i, p -> stickers.getOrNull(i)?.let { sizes[it.id] = IntSize(p.width, p.height) } }
            layout(constraints.maxWidth, constraints.maxHeight) {
                placeables.forEachIndexed { i, p ->
                    val s = stickers.getOrNull(i) ?: return@forEachIndexed
                    p.place(
                        (s.x / 100f * constraints.maxWidth - p.width / 2f).roundToInt(),
                        (s.y / 100f * constraints.maxHeight - p.height / 2f).roundToInt(),
                    )
                }
            }
        }

        if (dragging) {
            val grow by animateFloatAsState(if (overBin) 1.1f else 1f, label = "bin")
            Box(
                Modifier
                    .align(Alignment.BottomEnd)
                    .padding(end = 20.dp, bottom = with(density) { 112.dp + navBottom.toDp() })
                    .size(56.dp)
                    .graphicsLayer {
                        scaleX = grow
                        scaleY = grow
                    }
                    .clip(CircleShape)
                    .background(if (overBin) DropsPalette.Pink else DropsPalette.Ink.copy(alpha = 0.75f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.Close, contentDescription = "Delete sticker", tint = DropsPalette.Paper, modifier = Modifier.size(24.dp))
            }
        }
    }
}

/**
 * Whether [p] (stage pixels) lands inside a rotated, scaled box centred on
 * ([cx], [cy]) stage pixels, whose unrotated half-extents are [halfW]/[halfH]
 * pixels. [radians] is clockwise-positive about that centre.
 *
 * The one piece of hit geometry in the Drops module. Two conventions meet here
 * and are deliberately kept out of it: a [DropSticker] stores its centre as a
 * **percent** of the frame and its rotation in **degrees**, while a
 * [DropMention] and a [DropReshare] (item 3, C1) use **0..1** and **radians**.
 * Each adapter converts; nothing else re-derives the maths.
 */
internal fun hitsRotatedBox(
    p: Offset,
    cx: Float,
    cy: Float,
    halfW: Float,
    halfH: Float,
    radians: Float,
    slop: Float,
): Boolean {
    val dx = p.x - cx
    val dy = p.y - cy
    val rad = -radians
    val lx = dx * cos(rad) - dy * sin(rad)
    val ly = dx * sin(rad) + dy * cos(rad)
    return abs(lx) <= halfW + slop && abs(ly) <= halfH + slop
}

/** Whether [p] (stage pixels) lands on this sticker, in its own rotated and scaled frame. */
internal fun DropSticker.hit(p: Offset, size: IntSize?, stageW: Float, stageH: Float, slop: Float): Boolean {
    if (size == null) return false
    // Percent → pixels, degrees → radians. `slop` is scaled with the box to
    // reproduce the original test exactly (it compared `local / scale` against
    // `half + slop`), so dragging a scaled sticker feels no different.
    return hitsRotatedBox(
        p = p,
        cx = x / 100f * stageW,
        cy = y / 100f * stageH,
        halfW = size.width / 2f * scale,
        halfH = size.height / 2f * scale,
        radians = rotation / 180f * PI.toFloat(),
        slop = slop * scale,
    )
}

/**
 * Whether [p] (stage pixels) lands on this mention's pill (item 3, A2.5): its
 * rotated rectangle plus 8 dp of slop, which the caller passes in pixels.
 *
 * [halfW]/[halfH] are the drawn pill's half-extents in pixels *before* [scale],
 * measured by the layer that drew it — the sticker stage does the same, because
 * a pill's width depends on the handle's length.
 */
internal fun DropMention.hit(
    p: Offset,
    halfW: Float,
    halfH: Float,
    stageW: Float,
    stageH: Float,
    slop: Float,
): Boolean = hitsRotatedBox(
    p = p,
    cx = x * stageW,
    cy = y * stageH,
    halfW = halfW * scale,
    halfH = halfH * scale,
    radians = rotation,
    slop = slop,
)

/**
 * Whether [p] (stage pixels) lands on the reshared drop's card (item 3, A2.5).
 * Its rect is already the card's frame after scaling and before rotation, so
 * there is no separate scale to apply.
 */
internal fun DropReshare.hit(p: Offset, stageW: Float, stageH: Float, slop: Float): Boolean =
    hitsRotatedBox(
        p = p,
        cx = (rect.x + rect.w / 2f) * stageW,
        cy = (rect.y + rect.h / 2f) * stageH,
        halfW = rect.w / 2f * stageW,
        halfH = rect.h / 2f * stageH,
        radians = rotation,
        slop = slop,
    )

// ── Faces ────────────────────────────────────────────────────────────────────

@Composable
internal fun StickerFace(sticker: DropSticker, animate: Boolean = true) {
    when (sticker) {
        is TextSticker -> TextFace(sticker, animate)
        is GifSticker -> GifImage(
            sticker.src,
            Modifier
                .size(112.dp)
                .clip(RoundedCornerShape(6.dp)),
        )
        is ImageSticker -> ArtImage(sticker.src, Modifier.size(144.dp))
        is PollSticker -> Column(
            Modifier
                .width(208.dp)
                .shadow(12.dp, RoundedCornerShape(8.dp))
                .background(DropsPalette.Paper, RoundedCornerShape(8.dp))
                .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(sticker.question, color = DropsPalette.Ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            sticker.options.forEach { option ->
                Text(
                    option,
                    color = DropsPalette.Blue,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier
                        .padding(top = 2.dp)
                        .background(DropsPalette.BlueSoft, CircleShape)
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                )
            }
        }
        is TimeSticker -> Pill(sticker.label, DropsPalette.Paper, DropsPalette.Ink)
        is HashtagSticker -> Pill("#${sticker.tag}", DropsPalette.Blue, DropsPalette.Paper)
        is MentionSticker -> Pill("@${sticker.handle}", DropsPalette.Paper, DropsPalette.Ink)
        is LocationSticker -> Row(
            Modifier
                .background(DropsPalette.Paper, CircleShape)
                .padding(horizontal = 12.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Icon(Icons.Outlined.Place, contentDescription = null, tint = DropsPalette.Blue, modifier = Modifier.size(14.dp))
            Text(sticker.name, color = DropsPalette.Ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        }
        is LinkSticker -> Column(
            Modifier
                .widthIn(max = 208.dp)
                .shadow(12.dp, RoundedCornerShape(8.dp))
                .background(DropsPalette.Paper, RoundedCornerShape(8.dp))
                .padding(horizontal = 12.dp, vertical = 8.dp),
        ) {
            Text("Link", color = DropsPalette.Blue, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Text(sticker.label, color = DropsPalette.Ink, fontSize = 14.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun Pill(text: String, background: Color, color: Color) {
    Text(
        text,
        color = color,
        fontSize = 14.sp,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier
            .background(background, CircleShape)
            .padding(horizontal = 12.dp, vertical = 6.dp),
    )
}

/**
 * A text sticker: its font, colour, background per line, stroke, shadow or
 * glow, and motion. Fade, Pop, Rise and Type play once when it appears;
 * Flicker, Pulse and Wave loop.
 */
@Composable
internal fun TextFace(sticker: TextSticker, animate: Boolean = true) {
    val density = LocalDensity.current
    val style = storyTextStyle(sticker)
    val shown = sticker.font.shown(sticker.text)
    val motion = if (animate) sticker.motion else TextMotion.NONE
    val padX = with(density) { sticker.size.sp.toPx() } * 0.28f
    val padY = with(density) { sticker.size.sp.toPx() } * 0.06f
    var layout by remember { mutableStateOf<TextLayoutResult?>(null) }

    val once = motion == TextMotion.FADE || motion == TextMotion.POP || motion == TextMotion.RISE || motion == TextMotion.TYPE
    val enter = remember(motion) { Animatable(if (once) 0f else 1f) }
    LaunchedEffect(motion, shown) {
        if (!once) return@LaunchedEffect
        val ms = when (motion) {
            TextMotion.FADE -> 700
            TextMotion.POP -> 450
            TextMotion.RISE -> 550
            else -> (shown.length * 50).coerceIn(200, 4_000)
        }
        enter.snapTo(0f)
        enter.animateTo(1f, tween(ms, easing = if (motion == TextMotion.TYPE) LinearEasing else EaseOutExpo))
    }
    val phase = if (motion == TextMotion.FLICKER || motion == TextMotion.PULSE || motion == TextMotion.WAVE) {
        val period = when (motion) {
            TextMotion.FLICKER -> 1_400
            TextMotion.PULSE -> 1_600
            else -> 1_150
        }
        val loop = rememberInfiniteTransition(label = "storyText")
        loop.animateFloat(0f, 1f, infiniteRepeatable(tween(period, easing = LinearEasing)), label = "phase").value
    } else {
        0f
    }
    val text = if (motion == TextMotion.TYPE) shown.take((enter.value * shown.length).roundToInt()) else shown
    val lift = with(density) { 9.6.dp.toPx() }
    val bob = with(density) { 3.2.dp.toPx() }
    val stroke = if (sticker.ink == StoryColor.INK) DropsPalette.Paper else DropsPalette.Ink

    Box(
        Modifier
            .widthIn(max = 256.dp)
            .graphicsLayer {
                val e = enter.value
                when (motion) {
                    TextMotion.FADE, TextMotion.TYPE -> alpha = if (motion == TextMotion.FADE) e else 1f
                    TextMotion.POP -> {
                        scaleX = 0.72f + 0.28f * e
                        scaleY = 0.72f + 0.28f * e
                    }
                    TextMotion.RISE -> {
                        alpha = e
                        translationY = (1f - e) * lift
                    }
                    TextMotion.FLICKER -> alpha = flicker(phase)
                    TextMotion.PULSE -> {
                        val s = 1f + 0.05f * sin(phase * PI.toFloat())
                        scaleX = s
                        scaleY = s
                    }
                    TextMotion.WAVE -> translationY = -bob * sin(phase * PI.toFloat())
                    TextMotion.NONE -> Unit
                }
            }
            .lineGround({ layout }, sticker.ground, padX, padY),
    ) {
        Text(
            text,
            style = style,
            onTextLayout = { layout = it },
            modifier = Modifier.padding(horizontal = with(density) { padX.toDp() }, vertical = with(density) { padY.toDp() }),
        )
        if (sticker.outline) {
            Text(
                text,
                style = style.copy(color = stroke, shadow = null, drawStyle = Stroke(width = with(density) { 1.5.dp.toPx() })),
                modifier = Modifier.padding(horizontal = with(density) { padX.toDp() }, vertical = with(density) { padY.toDp() }),
            )
        }
    }
}

/** CSS `text-flicker`: 1 → 0.35 at 45 % → 1 at 55 %. */
private fun flicker(phase: Float): Float = when {
    phase < 0.45f -> 1f - 0.65f * (phase / 0.45f)
    phase < 0.55f -> 0.35f + 0.65f * ((phase - 0.45f) / 0.1f)
    else -> 1f
}

/** A bundled GIF. Animated from API 28 (ImageDecoder); the first frame below that. */
@Composable
internal fun GifImage(name: String, modifier: Modifier = Modifier) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        AndroidView(
            factory = { context -> ImageView(context).apply { scaleType = ImageView.ScaleType.CENTER_CROP } },
            update = { view -> showGif(view, name) },
            modifier = modifier,
        )
    } else {
        AsyncImage(
            model = "file:///android_asset/drops/gifs/$name.gif",
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = modifier,
        )
    }
}

@RequiresApi(Build.VERSION_CODES.P)
private fun showGif(view: ImageView, name: String) {
    if (view.tag == name) return
    view.tag = name
    val drawable = runCatching {
        ImageDecoder.decodeDrawable(ImageDecoder.createSource(view.context.assets, "drops/gifs/$name.gif"))
    }.getOrNull()
    view.setImageDrawable(drawable)
    (drawable as? AnimatedImageDrawable)?.start()
}

/** A pack sticker ([ImageSticker]): its transparent WebP, die-cut border and shadow included. */
@Composable
internal fun ArtImage(src: String, modifier: Modifier = Modifier) {
    AsyncImage(model = "file:///android_asset/drops/stickers/$src.webp", contentDescription = null, modifier = modifier)
}
