package com.lokips.android.ui.feature.opinions

import com.lokips.android.ui.components.iconClickable
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Paint
import android.graphics.RectF
import android.net.Uri
import android.util.Base64
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.lokips.android.data.model.LTopic
import com.lokips.android.data.model.Opinion
import com.lokips.android.data.model.OpinionViews
import com.lokips.android.data.repository.OpinionRepository
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.util.UUID

/**
 * iOS `OpinionCard`: "bt" mark beside the opinion ID and its age, the text,
 * then the votes (outline triangles, 12dp apart), the views 24dp after them,
 * share and save at the far end. No padding of its own sideways — the list it
 * sits in pads it, as on iOS. [highlight] puts it on the blue wash.
 *
 * The ⋯ isn't in the reference: it's the feed post card's menu, holding
 * "Delete opinion" (confirmed first) on your own, "Report opinion" on anyone
 * else's (anonymous content needs a report path under Play's UGC policy).
 */
@Composable
fun OpinionCard(
    opinion: Opinion,
    onVote: (String) -> Unit,
    onShare: () -> Unit,
    onToggleSave: () -> Unit,
    onDelete: () -> Unit,
    onReport: () -> Unit,
    modifier: Modifier = Modifier,
    showIdentity: Boolean = true,
    highlight: Boolean = false,
) {
    val colors = LokipsTheme.colors
    val age = formatAgo(opinion.createdAt)
    Column(
        modifier
            .fillMaxWidth()
            .padding(vertical = 8.dp)
            .background(if (highlight) colors.blueWash else Color.Transparent, RoundedCornerShape(16.dp))
            .padding(if (highlight) 8.dp else 0.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (showIdentity) {
                BtMark(opinion.avatarSeed)
                Column(Modifier.weight(1f).padding(start = 10.dp)) {
                    Text(opinion.authorOpinionId, style = LokipsType.sans(15, FontWeight.Bold), color = colors.ink, maxLines = 1)
                    Text(age, style = LokipsType.sans(15), color = colors.muted, maxLines = 1)
                }
            } else {
                Text(age, style = LokipsType.sans(15), color = colors.muted, maxLines = 1, modifier = Modifier.weight(1f))
            }
            OpinionMenu(isMine = opinion.isMine, onDelete = onDelete, onReport = onReport)
        }
        Text(opinion.text, style = LokipsType.sans(17), color = colors.ink)
        // Client 2026-10-03: the votes 12dp apart and the views 24dp after them,
        // so the counts don't read as one row of numbers.
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            VoteButton(up = true, voted = opinion.myVote == "up", count = opinion.upvotes) { onVote("up") }
            VoteButton(up = false, voted = opinion.myVote == "down", count = opinion.downvotes) { onVote("down") }
            ViewsLabel(opinion.views, Modifier.padding(start = 12.dp))
            Spacer(Modifier.weight(1f))
            ShareButton(colors.muted, onShare)
            SaveButton(opinion.isSaved, colors.muted, onToggleSave)
        }
    }
}

/**
 * One vote: outline triangle + count in subheadline — blue when up-voted,
 * danger red when down-voted, muted otherwise (Blank 65 C1). The extra
 * height is touch room only; it doesn't move anything sideways.
 */
@Composable
private fun VoteButton(up: Boolean, voted: Boolean, count: Int, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    val tint = when {
        !voted -> colors.muted
        up -> colors.blue
        else -> colors.error
    }
    val label = if (up) "Upvote" else "Downvote"
    Row(
        modifier = Modifier
            .clickable(onClickLabel = label, onClick = onClick)
            .semantics(mergeDescendants = true) {
                contentDescription = "$label, ${formatCount(count)}"
                stateDescription = if (voted) (if (up) "Upvoted" else "Downvoted") else "Not voted"
            }
            .padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Icon(if (up) VoteIcons.Up else VoteIcons.Down, contentDescription = null, tint = tint, modifier = Modifier.size(17.dp))
        Text(formatCount(count), style = LokipsType.sans(15), color = tint)
    }
}

/** The feed post card's ⋯ (`PostCardView.MeatballMenu`), for an opinion: delete your own, report anyone else's. */
@Composable
private fun OpinionMenu(isMine: Boolean, onDelete: () -> Unit, onReport: () -> Unit) {
    val colors = LokipsTheme.colors
    var open by remember { mutableStateOf(false) }
    var confirming by remember { mutableStateOf(false) }
    Box {
        Icon(
            Icons.Filled.MoreHoriz,
            "Opinion options",
            tint = colors.muted,
            modifier = Modifier
                .size(28.dp)
                .iconClickable { open = true }
                .padding(4.dp),
        )
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            if (isMine) {
                DropdownMenuItem(text = { Text("Delete opinion", color = colors.error) }, onClick = { open = false; confirming = true })
            } else {
                DropdownMenuItem(text = { Text("Report opinion", color = colors.error) }, onClick = { open = false; onReport() })
            }
        }
    }
    if (confirming) {
        ConfirmDeleteDialog(
            title = "Delete opinion?",
            message = "It's removed from the topic for everyone. This can't be undone.",
            onConfirm = { confirming = false; onDelete() },
            onDismiss = { confirming = false },
        )
    }
}

/** "Delete" (danger) / "Cancel" — for an opinion here, and for a whole topic in its thread. */
@Composable
internal fun ConfirmDeleteDialog(title: String, message: String, onConfirm: () -> Unit, onDismiss: () -> Unit) {
    val colors = LokipsTheme.colors
    AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = { TextButton(onClick = onConfirm) { Text("Delete", style = LokipsType.sans(15, FontWeight.Bold), color = colors.error) } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel", style = LokipsType.sans(15, FontWeight.Bold), color = colors.ink) } },
        title = { Text(title, style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink) },
        text = { Text(message, style = LokipsType.sans(15), color = colors.muted) },
        containerColor = colors.surface,
    )
}

/**
 * "Write your opinion" (iOS `ComposeView`, web `ComposeModal`).
 *
 * [opinionId] comes from `GET /opinions/me`; until it arrives (or if that call
 * failed) the signed-in user's own `opinionId` (the same pseudonym, sent with
 * the session) stands in, and failing both the line reads without an ID —
 * never "null". [onNeedOpinionId] asks for it again when the sheet opens without one.
 */
@Composable
fun ComposeOpinionDialog(
    topic: LTopic,
    opinionId: String?,
    posting: Boolean,
    onDismiss: () -> Unit,
    onPost: (text: String, avatarSeed: String) -> Unit,
    onNeedOpinionId: () -> Unit = {},
) {
    LaunchedEffect(Unit) { if (opinionId.isNullOrBlank()) onNeedOpinionId() }
    val shownId = opinionId?.takeIf { it.isNotBlank() } ?: LocalCurrentUser.current?.opinionId

    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        ComposeOpinionSheet(topic = topic, opinionId = shownId, posting = posting, onDismiss = onDismiss, onPost = onPost)
    }
}

/**
 * The sheet inside [ComposeOpinionDialog]'s window — split out so it renders
 * headlessly. The bar is the post composer's: ✕, "Write your opinion", and the
 * blue "Post" pill. Under it the topic, "Writing in …" and who you'll appear
 * as, all pinned above the scrolling editor so the keyboard never covers them.
 * The editor is outlined (blue while focused), has a placeholder and a blue
 * caret, and takes focus when the sheet opens.
 */
@Composable
internal fun ComposeOpinionSheet(
    topic: LTopic,
    opinionId: String?,
    posting: Boolean,
    onDismiss: () -> Unit,
    onPost: (text: String, avatarSeed: String) -> Unit,
    modifier: Modifier = Modifier,
    initialText: String = "",
) {
    val colors = LokipsTheme.colors
    var text by remember { mutableStateOf(initialText) }
    var truncated by remember { mutableStateOf(false) }
    var focused by remember { mutableStateOf(false) }
    val focus = remember { FocusRequester() }
    // The seed the opinion is posted with, so the mark shown here is the one it gets.
    val avatarSeed = remember { "draft-" + UUID.randomUUID().toString().replace("-", "").take(8) }
    val canPost = text.isNotBlank() && text.length <= 5000
    // A dialog window can't take focus mid-open; give it a beat, as iOS does.
    LaunchedEffect(Unit) {
        delay(350)
        runCatching { focus.requestFocus() }
    }

    Column(
        modifier
            .fillMaxWidth()
            .padding(8.dp)
            // `surface`, like the app's other dialogs: white in light, and in dark it stands off the scrim.
            .background(colors.surface, LokipsShapes.card),
    ) {
        OpinionsBar(
            leading = { IconButton(onClick = onDismiss) { Icon(Icons.Filled.Close, "Close", tint = colors.ink) } },
            title = { BarTitle("Write your opinion") },
            trailing = {
                // ComposePostScreen's "Post" pill: blue, the disabled blue until there's text, a spinner while posting.
                Box(
                    Modifier
                        .padding(end = 8.dp)
                        .clip(LokipsShapes.pill)
                        .background(if (canPost || posting) colors.blue else colors.blueDisabled)
                        .clickable(enabled = canPost && !posting, role = Role.Button) { onPost(text, avatarSeed) }
                        .padding(horizontal = 16.dp, vertical = 6.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    if (posting) {
                        CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                    } else {
                        Text("Post", style = LokipsType.sans(14, FontWeight.SemiBold), color = Color.White)
                    }
                }
            },
        )
        Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(topic.name, style = LokipsType.sans(20, FontWeight.Bold), color = colors.blue)
            Text(topic.description, style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink)
            Text("Writing in ${topic.name}", style = LokipsType.sans(15), color = colors.blue)
            OpinionIdentityLine(opinionId = opinionId, avatarSeed = avatarSeed)
        }
        Column(
            Modifier
                .weight(1f, fill = false)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                Modifier
                    .fillMaxWidth()
                    .border(if (focused) 1.5.dp else 1.dp, if (focused) colors.blue else colors.line, RoundedCornerShape(12.dp)),
            ) {
                BasicTextField(
                    value = text,
                    onValueChange = {
                        truncated = it.length > 5000
                        text = it.take(5000)
                    },
                    textStyle = LokipsType.sans(17).copy(color = colors.ink),
                    cursorBrush = SolidColor(colors.blue),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 180.dp)
                        .focusRequester(focus)
                        .onFocusChanged { focused = it.isFocused }
                        .padding(start = 12.dp, end = 12.dp, top = 12.dp, bottom = 30.dp),
                    decorationBox = { field ->
                        Box {
                            if (text.isEmpty()) {
                                Text("What do you think? Speak freely.", style = LokipsType.sans(17), color = colors.muted)
                            }
                            field()
                        }
                    },
                )
                Text(
                    "${text.length}/5000",
                    style = LokipsType.sans(12),
                    color = colors.muted,
                    modifier = Modifier.align(Alignment.BottomEnd).padding(8.dp),
                )
            }
            if (truncated) {
                Text("Max 5000 characters.", style = LokipsType.sans(15), color = colors.error)
            }
        }
    }
}

/**
 * Who you'll appear as, above the editor (client 2026-10-03): the mark the
 * opinion will carry, "You'll appear as opnion7X9K2M", "Anonymous to others,
 * always." Without an ID yet (still loading, or `GET /opinions/me` failed) it
 * says the same thing without one, never "null" or a blank.
 */
@Composable
internal fun OpinionIdentityLine(opinionId: String?, avatarSeed: String, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    val id = opinionId?.takeIf { it.isNotBlank() }
    Row(
        modifier.semantics(mergeDescendants = true) {},
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        BtMark(avatarSeed)
        Column {
            Text(
                if (id != null) "You'll appear as $id" else "You'll appear under your anonymous opinion ID",
                style = LokipsType.sans(15, FontWeight.Bold),
                color = colors.ink,
            )
            Text("Anonymous to others, always.", style = LokipsType.sans(15), color = colors.muted)
        }
    }
}

/** Copies [url] and shows "Link copied" — the prototype's share behaviour. */
@Composable
internal fun rememberCopyLink(): (String) -> Unit {
    val clipboard = LocalClipboardManager.current
    val toast = LocalToastController.current
    return remember(clipboard, toast) {
        { url: String ->
            clipboard.setText(AnnotatedString(url))
            toast.show("Link copied")
        }
    }
}

/**
 * Batches "this scrolled into view" reports into one POST /opinions/views
 * every 1.5s. The server only counts one view per viewer per hour; the
 * [seen] set just stops the same id going out twice from one screen.
 */
internal class ViewBatcher(
    private val scope: CoroutineScope,
    private val repository: OpinionRepository,
    private val onCounts: (OpinionViews) -> Unit,
) {
    private val seen = HashSet<String>()
    private val topics = LinkedHashSet<String>()
    private val opinions = LinkedHashSet<String>()
    private var job: Job? = null

    fun topic(id: String) {
        if (seen.add("t:$id")) {
            topics += id
            schedule()
        }
    }

    fun opinion(id: String) {
        if (seen.add("o:$id")) {
            opinions += id
            schedule()
        }
    }

    private fun schedule() {
        if (job?.isActive == true) return
        job = scope.launch {
            delay(1500)
            val t = topics.toList()
            val o = opinions.toList()
            topics.clear()
            opinions.clear()
            runCatching { repository.recordViews(t, o) }.onSuccess(onCounts)
        }
    }
}

/** Crop a picked PNG/JPG to a 160px square `data:` URL — the size the API stores. Null = unsupported. */
internal suspend fun readTopicLogo(context: Context, uri: Uri): String? = withContext(Dispatchers.IO) {
    runCatching {
        val type = context.contentResolver.getType(uri)?.lowercase()
        if (type != null && type != "image/png" && type != "image/jpeg" && type != "image/jpg") return@runCatching null
        val src = context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it) }
            ?: return@runCatching null
        val size = 160
        val out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val scale = maxOf(size.toFloat() / src.width, size.toFloat() / src.height)
        val w = src.width * scale
        val h = src.height * scale
        val left = (size - w) / 2f
        val top = (size - h) / 2f
        android.graphics.Canvas(out).drawBitmap(src, null, RectF(left, top, left + w, top + h), Paint(Paint.FILTER_BITMAP_FLAG))
        val png = type == "image/png"
        val bytes = ByteArrayOutputStream().use { bos ->
            out.compress(if (png) Bitmap.CompressFormat.PNG else Bitmap.CompressFormat.JPEG, 86, bos)
            bos.toByteArray()
        }
        "data:image/${if (png) "png" else "jpeg"};base64," + Base64.encodeToString(bytes, Base64.NO_WRAP)
    }.getOrNull()
}
