package com.lokips.android.ui.feature.drops

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.net.Uri
import android.text.format.DateFormat
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Tag
import androidx.compose.material.icons.outlined.BarChart
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.Place
import androidx.compose.material.icons.outlined.Schedule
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lokips.android.ui.theme.LokipsTheme
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlinx.coroutines.delay

/** Which composer panel is open. TEXT is the full-screen text editor; the rest are sheets. */
internal enum class StickerPanel(val title: String) {
    MENU("Stickers"),
    GIF("GIF"),
    POLL("Poll"),
    TIME("Time"),
    HASHTAG("Hashtag"),
    LOCATION("Location"),
    MENTION("Mention"),
    LINK("Link"),
    TEXT("Text"),
}

/**
 * The prototype's `StickerDesk`. [onPlace] adds the sticker, or replaces the one
 * with the same id (an edited text). A sub-panel's close goes back to the menu.
 */
@Composable
internal fun StickerDesk(
    panel: StickerPanel?,
    textDraft: TextSticker?,
    onPanel: (StickerPanel?) -> Unit,
    onPlace: (DropSticker) -> Unit,
    onClose: () -> Unit,
    searchPeople: suspend (String) -> List<MentionHit>,
    /** Item 3, A2.1: who this drop already names, for the ticks and the cap. */
    mentioned: List<MentionSticker> = emptyList(),
    /** Tapping an already-mentioned person removes their sticker (A2.1). */
    onRemoveMention: (MentionSticker) -> Unit = {},
) {
    if (panel == null) return
    if (panel == StickerPanel.TEXT) {
        TextEditor(
            draft = textDraft,
            onClose = onClose,
            onCommit = {
                onPlace(it)
                onClose()
            },
        )
        return
    }
    val place: (DropSticker) -> Unit = {
        onPlace(it)
        onClose()
    }
    val back: () -> Unit = if (panel == StickerPanel.MENU) onClose else { { onPanel(StickerPanel.MENU) } }
    BackHandler(onBack = back)
    Sheet(panel.title, onClose = back) {
        when (panel) {
            StickerPanel.MENU -> MenuPanel(onPanel, place)
            StickerPanel.GIF -> GifPanel(place)
            StickerPanel.POLL -> PollPanel(place)
            StickerPanel.TIME -> TimePanel(place)
            StickerPanel.HASHTAG -> HashtagPanel(place)
            StickerPanel.LOCATION -> LocationPanel(place)
            StickerPanel.MENTION -> MentionPanel(
                place = place,
                searchPeople = searchPeople,
                mentioned = mentioned,
                onRemoveMention = {
                    onRemoveMention(it)
                    onClose()
                },
            )
            StickerPanel.LINK -> LinkPanel(place)
            StickerPanel.TEXT -> Unit
        }
    }
}

/** A paper sheet from the bottom (78 % at most), over a dim scrim that closes it; it rides above the keyboard. */
@Composable
private fun Sheet(title: String, onClose: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    BoxWithConstraints(
        Modifier
            .fillMaxSize()
            .imePadding(),
    ) {
        Box(
            Modifier
                .fillMaxSize()
                .background(DropsPalette.Scrim)
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClickLabel = "Close", onClick = onClose),
        )
        Column(
            Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .heightIn(max = maxHeight * 0.78f)
                .shadow(16.dp, RoundedCornerShape(topStart = 12.dp, topEnd = 12.dp))
                .background(LokipsTheme.colors.surface, RoundedCornerShape(topStart = 12.dp, topEnd = 12.dp))
                .navigationBarsPadding(),
        ) {
            Box(
                Modifier
                    .padding(top = 12.dp)
                    .align(Alignment.CenterHorizontally)
                    .size(40.dp, 4.dp)
                    .background(LokipsTheme.colors.border, CircleShape),
            )
            Row(
                Modifier.padding(start = 16.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(title, color = LokipsTheme.colors.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                Box(
                    Modifier
                        .size(44.dp)
                        .clip(CircleShape)
                        .clickable(onClickLabel = "Close sheet", role = Role.Button, onClick = onClose),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Filled.Close, contentDescription = "Close sheet", tint = LokipsTheme.colors.ink, modifier = Modifier.size(20.dp))
                }
            }
            Column(
                Modifier
                    .weight(1f, fill = false)
                    .verticalScroll(rememberScrollState())
                    .padding(start = 16.dp, end = 16.dp, bottom = 16.dp),
                content = content,
            )
        }
    }
}

@Composable
private fun MenuPanel(onPanel: (StickerPanel) -> Unit, place: (DropSticker) -> Unit) {
    val items: List<Triple<StickerPanel, String, ImageVector>> = listOf(
        Triple(StickerPanel.GIF, "GIF", Icons.Outlined.Image),
        Triple(StickerPanel.POLL, "Poll", Icons.Outlined.BarChart),
        Triple(StickerPanel.TIME, "Time", Icons.Outlined.Schedule),
        Triple(StickerPanel.HASHTAG, "Hashtag", Icons.Filled.Tag),
        Triple(StickerPanel.LOCATION, "Location", Icons.Outlined.Place),
        Triple(StickerPanel.MENTION, "Mention", DropsIcons.AtSign),
        Triple(StickerPanel.LINK, "Link", Icons.Outlined.Link),
    )
    Grid(items, columns = 4) { (panel, label, icon) ->
        Column(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .clickable(role = Role.Button) { onPanel(panel) }
                .padding(vertical = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Box(
                Modifier
                    .size(44.dp)
                    .background(LokipsTheme.colors.hover, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon, contentDescription = null, tint = LokipsTheme.colors.ink, modifier = Modifier.size(20.dp))
            }
            Text(label, color = LokipsTheme.colors.ink, fontSize = 12.sp, fontWeight = FontWeight.Medium)
        }
    }
    // The sticker pack, a section per group, in the pack's order.
    DROP_ART.groupBy { it.group }.forEach { (group, art) ->
        Text(
            group,
            color = LokipsTheme.colors.ink,
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(top = 20.dp, bottom = 12.dp),
        )
        Grid(art, columns = 4) { sticker ->
            ArtImage(
                sticker.id,
                Modifier
                    .fillMaxWidth()
                    .aspectRatio(1f)
                    .clip(RoundedCornerShape(6.dp))
                    .background(LokipsTheme.colors.hover)
                    .clickable(onClickLabel = sticker.label, role = Role.Button) { place(ImageSticker(src = sticker.id)) }
                    .padding(4.dp),
            )
        }
    }
}

@Composable
private fun GifPanel(place: (DropSticker) -> Unit) {
    var query by remember { mutableStateOf("") }
    val hits = DROP_GIFS.filter { it.contains(query.trim().lowercase()) }
    Field(query, { query = it }, "Search GIFs", Modifier.padding(bottom = 12.dp))
    if (hits.isEmpty()) {
        Text(
            "No GIFs for that.",
            color = LokipsTheme.colors.muted,
            fontSize = 14.sp,
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 24.dp)
                .wrapContentSize(),
        )
    }
    Grid(hits, columns = 2) { name ->
        GifImage(
            name,
            Modifier
                .fillMaxWidth()
                .aspectRatio(1f)
                .clip(RoundedCornerShape(6.dp))
                .background(LokipsTheme.colors.hover)
                .clickable(onClickLabel = name.uppercase(), role = Role.Button) {
                    place(GifSticker(src = name, title = name.uppercase()))
                },
        )
    }
}

@Composable
private fun PollPanel(place: (DropSticker) -> Unit) {
    var question by remember { mutableStateOf("") }
    val options = remember { mutableStateListOf("", "") }
    val ready = question.isNotBlank() && options.count { it.isNotBlank() } >= 2
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Field(question, { question = it.take(120) }, "Question")
        options.forEachIndexed { index, option ->
            Field(option, { options[index] = it.take(60) }, "Option ${index + 1}")
        }
        if (options.size < 4) {
            Text(
                "Add option",
                color = LokipsTheme.colors.blue,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .align(Alignment.CenterHorizontally)
                    .clip(CircleShape)
                    .clickable(role = Role.Button) { options.add("") }
                    .padding(horizontal = 16.dp, vertical = 12.dp),
            )
        }
        PlaceButton(ready) {
            place(PollSticker(question = question.trim(), options = options.map { it.trim() }.filter { it.isNotEmpty() }))
        }
    }
}

/** Now, or a chosen date and time (the platform's date then time picker). */
@Composable
private fun TimePanel(place: (DropSticker) -> Unit) {
    val context = LocalContext.current
    var onDate by remember { mutableStateOf(false) }
    var picked by remember { mutableStateOf<Date?>(null) }
    val timeFormat = remember(context) { DateFormat.getTimeFormat(context) }
    val label = if (!onDate) {
        timeFormat.format(Date())
    } else {
        picked?.let { "${SimpleDateFormat("d MMM", Locale.getDefault()).format(it)}, ${timeFormat.format(it)}" } ?: ""
    }
    fun chooseDate() {
        val now = Calendar.getInstance().apply { picked?.let { time = it } }
        DatePickerDialog(context, { _, year, month, day ->
            TimePickerDialog(context, { _, hour, minute ->
                picked = Calendar.getInstance().apply { set(year, month, day, hour, minute, 0) }.time
            }, now.get(Calendar.HOUR_OF_DAY), now.get(Calendar.MINUTE), DateFormat.is24HourFormat(context)).show()
        }, now.get(Calendar.YEAR), now.get(Calendar.MONTH), now.get(Calendar.DAY_OF_MONTH)).show()
    }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Toggle("Now", on = !onDate, modifier = Modifier.weight(1f)) { onDate = false }
            Toggle("Date", on = onDate, icon = Icons.Outlined.CalendarMonth, modifier = Modifier.weight(1f)) {
                onDate = true
                chooseDate()
            }
        }
        if (onDate && picked == null) {
            Field("", {}, "Pick a date and time", Modifier.clickable { chooseDate() }, enabled = false)
        } else {
            Text(
                label,
                color = LokipsTheme.colors.ink,
                fontSize = 18.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .align(Alignment.CenterHorizontally)
                    .clickable(enabled = onDate) { chooseDate() },
            )
        }
        PlaceButton(label.isNotEmpty()) { place(TimeSticker(label = label)) }
    }
}

@Composable
private fun HashtagPanel(place: (DropSticker) -> Unit) {
    var value by remember { mutableStateOf("") }
    val q = value.removePrefix("#").trim().lowercase()
    val tags = if (q.isEmpty()) HASHTAG_SUGGESTIONS else HASHTAG_SUGGESTIONS.filter { it.contains(q) }
    val custom = value.removePrefix("#").trim().replace(Regex("\\s+"), "").lowercase().take(40)
    Field(value, { value = it }, "Hashtag")
    Column(Modifier.padding(top = 12.dp)) {
        tags.forEach { tag -> Row44("#$tag") { place(HashtagSticker(tag = tag)) } }
    }
    if (custom.isNotEmpty() && custom !in tags) {
        LinkText("Use #$custom") { place(HashtagSticker(tag = custom)) }
    }
}

@Composable
private fun LocationPanel(place: (DropSticker) -> Unit) {
    var value by remember { mutableStateOf("") }
    val q = value.trim().lowercase()
    val places = if (q.isEmpty()) LOCATION_SUGGESTIONS else LOCATION_SUGGESTIONS.filter { it.lowercase().contains(q) }
    Field(value, { value = it.take(60) }, "Mumbai")
    Column(Modifier.padding(top = 12.dp)) {
        places.forEach { name ->
            Row44(name, trailing = if (name == "Mumbai") "Example" else null) { place(LocationSticker(name = name)) }
        }
    }
    if (value.isNotBlank() && places.none { it.equals(value.trim(), ignoreCase = true) }) {
        LinkText("Use ${value.trim()}") { place(LocationSticker(name = value.trim())) }
    }
}

/**
 * Item 3, A2.1. People come from `/drops/mention-suggestions`, which applies the
 * recipient's own "who can mention me" setting and hides blocks in either
 * direction — nobody is invented, and nobody who said no appears.
 *
 * Before typing it lists people the viewer follows; from the first character it
 * searches, debounced 250 ms. A person already named carries a tick, and tapping
 * them removes their sticker instead of adding a second one.
 */
@Composable
private fun MentionPanel(
    place: (DropSticker) -> Unit,
    searchPeople: suspend (String) -> List<MentionHit>,
    mentioned: List<MentionSticker>,
    onRemoveMention: (MentionSticker) -> Unit,
) {
    var value by remember { mutableStateOf("") }
    var hits by remember { mutableStateOf<List<MentionHit>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var capped by remember { mutableStateOf(false) }
    val search by rememberUpdatedState(searchPeople)
    val query = value.removePrefix("@").trim()

    LaunchedEffect(query) {
        loading = true
        // A blank query is not "no results" any more: it is the suggestion list.
        if (query.isNotEmpty()) delay(250)
        hits = search(query)
        loading = false
    }

    Field(value, { value = it; capped = false }, "@name")

    if (capped) {
        Text(
            "You can mention up to ${DropRules.MAX_MENTIONS} people in a drop.",
            color = DropsPalette.Pink,
            fontSize = 13.sp,
            modifier = Modifier.padding(top = 8.dp),
        )
    }

    Column(Modifier.padding(top = 12.dp)) {
        if (hits.isEmpty() && !loading) {
            Text(
                "No people found.",
                color = LokipsTheme.colors.muted,
                fontSize = 14.sp,
                modifier = Modifier.padding(vertical = 12.dp),
            )
        }
        hits.forEach { person ->
            val already = mentioned.firstOrNull { it.userId == person.id }
            Row(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp)
                    .clickable(
                        onClickLabel = if (already != null) "Remove ${person.name}" else "Mention ${person.name}",
                    ) {
                        when {
                            already != null -> onRemoveMention(already)
                            mentioned.size >= DropRules.MAX_MENTIONS -> capped = true
                            else -> place(
                                MentionSticker(handle = person.handle, name = person.name, userId = person.id),
                            )
                        }
                    },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                DropAvatar(person.avatarUri, person.name, Modifier.size(36.dp).clip(CircleShape), fontSize = 14.sp)
                Column(Modifier.weight(1f)) {
                    Text(person.name, color = LokipsTheme.colors.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                    Text("@${person.handle}", color = LokipsTheme.colors.muted, fontSize = 12.sp, maxLines = 1)
                }
                if (already != null) {
                    Icon(
                        Icons.Filled.Check,
                        contentDescription = "Mentioned",
                        tint = LokipsTheme.colors.blue,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun LinkPanel(place: (DropSticker) -> Unit) {
    var value by remember { mutableStateOf("") }
    val raw = value.trim()
    val href = when {
        raw.isEmpty() -> ""
        raw.startsWith("http://", ignoreCase = true) || raw.startsWith("https://", ignoreCase = true) -> raw
        else -> "https://$raw"
    }
    val label = href.takeIf { it.isNotEmpty() }?.let { Uri.parse(it).host?.removePrefix("www.") }.orEmpty()
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Field(value, { value = it.take(280) }, "lokips.com")
        if (label.isNotEmpty()) Text("Sticker shows $label", color = LokipsTheme.colors.muted, fontSize = 14.sp)
        PlaceButton(label.isNotEmpty()) { place(LinkSticker(href = href, label = label)) }
    }
}

// ── Bits ─────────────────────────────────────────────────────────────────────

/** Rows of [columns] inside the sheet's scroll (so no lazy grid). */
@Composable
private fun <T> Grid(items: List<T>, columns: Int, cell: @Composable (T) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        items.chunked(columns).forEach { row ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { item -> Box(Modifier.weight(1f)) { cell(item) } }
                repeat(columns - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

/** The sheets' 44 dp wash pill field. */
@Composable
private fun Field(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        enabled = enabled,
        singleLine = true,
        textStyle = TextStyle(color = LokipsTheme.colors.ink, fontSize = 16.sp),
        cursorBrush = SolidColor(LokipsTheme.colors.blue),
        modifier = modifier
            .fillMaxWidth()
            .height(44.dp)
            .background(LokipsTheme.colors.hover, CircleShape),
        decorationBox = { field ->
            Box(Modifier.padding(horizontal = 16.dp), contentAlignment = Alignment.CenterStart) {
                if (value.isEmpty()) Text(placeholder, color = LokipsTheme.colors.muted, fontSize = 16.sp)
                field()
            }
        },
    )
}

@Composable
private fun Row44(text: String, trailing: String? = null, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .height(44.dp)
            .clickable(onClick = onClick),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text, color = LokipsTheme.colors.ink, fontSize = 14.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
        trailing?.let { Text(it, color = LokipsTheme.colors.muted, fontSize = 12.sp) }
    }
}

@Composable
private fun LinkText(text: String, onClick: () -> Unit) {
    Text(
        text,
        color = LokipsTheme.colors.blue,
        fontSize = 14.sp,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier
            .padding(top = 8.dp)
            .clip(CircleShape)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(vertical = 12.dp),
    )
}

@Composable
private fun Toggle(text: String, on: Boolean, modifier: Modifier = Modifier, icon: ImageVector? = null, onClick: () -> Unit) {
    Row(
        modifier
            .height(44.dp)
            .clip(CircleShape)
            .background(if (on) LokipsTheme.colors.blue else LokipsTheme.colors.hover)
            .clickable(role = Role.RadioButton, onClick = onClick),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        val color = if (on) LokipsTheme.colors.onBrand else LokipsTheme.colors.ink
        icon?.let { Icon(it, contentDescription = null, tint = color, modifier = Modifier.padding(end = 4.dp).size(16.dp)) }
        Text(text, color = color, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun PlaceButton(enabled: Boolean, onClick: () -> Unit) {
    BlueButton(
        "Place",
        modifier = Modifier
            .padding(top = 8.dp)
            .fillMaxWidth(),
        enabled = enabled,
        disabledAlpha = 0.4f,
        icon = null,
        onClick = onClick,
    )
}
