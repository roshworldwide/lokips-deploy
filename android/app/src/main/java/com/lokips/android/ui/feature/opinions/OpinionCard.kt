package com.lokips.android.ui.feature.opinions

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Paint
import android.graphics.RectF
import android.net.Uri
import android.util.Base64
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.LTopic
import com.lokips.android.data.model.Opinion
import com.lokips.android.data.model.OpinionViews
import com.lokips.android.data.repository.OpinionRepository
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.feature.feed.Action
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
 * One anonymous opinion, laid out like a feed post: "bt" avatar, opinion ID
 * and age, then the text (6 lines, "Show more"), then the action row in the
 * post action bar's sizes. Blank 65 C: the votes are outline triangles, the two
 * ~12dp apart, then a clear ~24dp gap before the views, share and save at the
 * far end. The ⋯ menu (delete own / report) isn't in the prototype — anonymous
 * content needs a report path under Play's UGC policy.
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
    var expanded by remember(opinion.id) { mutableStateOf(false) }
    var overflows by remember(opinion.id) { mutableStateOf(false) }

    Column(
        modifier
            .fillMaxWidth()
            .background(if (highlight) colors.blueWash else Color.Transparent)
            .padding(start = 12.dp, end = 12.dp, top = 10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (showIdentity) BtAvatar(opinion.avatarSeed)
            Row(
                modifier = Modifier.weight(1f),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                if (showIdentity) {
                    Text(
                        opinion.authorOpinionId,
                        style = LokipsType.sans(15, FontWeight.Bold),
                        color = colors.ink,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    Text("·", color = colors.muted.copy(alpha = 0.5f))
                }
                Text(RelativeTime.short(opinion.createdAt), style = LokipsType.sans(13), color = colors.muted, maxLines = 1)
            }
            OpinionMenu(isMine = opinion.isMine, onDelete = onDelete, onReport = onReport)
        }
        Text(
            opinion.text,
            style = LokipsType.sans(15),
            color = colors.ink,
            maxLines = if (expanded) Int.MAX_VALUE else 6,
            overflow = TextOverflow.Ellipsis,
            onTextLayout = { if (!expanded) overflows = it.hasVisualOverflow },
            modifier = Modifier.padding(top = if (showIdentity) 6.dp else 2.dp),
        )
        if (overflows || expanded) {
            Text(
                if (expanded) "Show less" else "Show more",
                style = LokipsType.sans(14, FontWeight.Medium),
                color = colors.blue,
                modifier = Modifier.padding(top = 4.dp).clickable { expanded = !expanded },
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            // Adjacent action atoms' 6dp paddings put the votes ~12dp apart; the
            // spacer makes it ~24dp to the views — votes and views are different things.
            VoteAction(up = true, voted = opinion.myVote == "up", count = opinion.upvotes) { onVote("up") }
            VoteAction(up = false, voted = opinion.myVote == "down", count = opinion.downvotes) { onVote("down") }
            Spacer(Modifier.width(12.dp))
            Action(Icons.Outlined.Visibility, opinion.views, colors.muted, 18.dp, 13, "Views") {}
            Spacer(Modifier.weight(1f))
            ShareAction(onShare)
            SaveAction(opinion.isSaved, onToggleSave)
        }
    }
}

/**
 * One vote: outline triangle + count at the post action atom's size — Lokips
 * blue when up-voted, danger red when down-voted, muted otherwise (Blank 65 C1).
 */
@Composable
private fun VoteAction(up: Boolean, voted: Boolean, count: Int, onClick: () -> Unit) {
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
            .padding(horizontal = 6.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Icon(if (up) VoteIcons.Up else VoteIcons.Down, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
        Text(CompactNumber.format(count), style = LokipsType.sans(13), color = tint)
    }
}

/** A post's ⋯, for an opinion: delete your own, report anyone else's. */
@Composable
private fun OpinionMenu(isMine: Boolean, onDelete: () -> Unit, onReport: () -> Unit) {
    val colors = LokipsTheme.colors
    var open by remember { mutableStateOf(false) }
    Box {
        Icon(
            Icons.Filled.MoreHoriz,
            "Opinion options",
            tint = colors.muted,
            modifier = Modifier.size(28.dp).clip(CircleShape).clickable { open = true }.padding(4.dp),
        )
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            if (isMine) {
                DropdownMenuItem(text = { Text("Delete opinion", color = colors.error) }, onClick = { open = false; onDelete() })
            } else {
                DropdownMenuItem(text = { Text("Report opinion", color = colors.ink) }, onClick = { open = false; onReport() })
            }
        }
    }
}

/**
 * "Write your opinion" (web `ComposeModal`, the reference `ComposeView`), laid
 * out like the post composer.
 *
 * The "You'll appear as <opinion ID>" line sits under the title, outside the
 * scrolling body, so the keyboard never covers it while typing. [opinionId]
 * comes from `GET /opinions/me`; until it arrives (or if that call failed) the
 * signed-in user's own `opinionId` (the same pseudonym, sent with the session)
 * stands in, and failing both the line reads without an ID — never "null".
 * [onNeedOpinionId] asks for it again when the sheet opens without one.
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
 * headlessly. Close on the left and the "Post" pill on the right (the post
 * composer's top bar), the pinned identity line, then the topic it's going to
 * and the text beside the draft's "bt" avatar.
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
    val avatarSeed = remember { "draft-" + UUID.randomUUID().toString().replace("-", "").take(8) }
    val canPost = text.isNotBlank() && text.length <= 5000

    Column(
        modifier
            .fillMaxWidth()
            .padding(8.dp)
            .clip(LokipsShapes.card)
            .background(colors.background),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 4.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onDismiss) { Icon(Icons.Filled.Close, "Close", tint = colors.ink) }
            Text("Write your opinion", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink, modifier = Modifier.weight(1f))
            SubmitPill("Post", enabled = canPost, busy = posting) { onPost(text, avatarSeed) }
        }
        OpinionIdentityLine(
            opinionId = opinionId,
            modifier = Modifier.padding(start = 16.dp, end = 16.dp, bottom = 10.dp),
        )
        HorizontalDivider(color = colors.border)
        Column(
            Modifier
                .weight(1f, fill = false)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().clip(LokipsShapes.input).background(colors.hover).padding(10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                TopicMark(topic.name, topic.logo, size = 32.dp)
                Column(Modifier.weight(1f)) {
                    Text(topic.name, style = LokipsType.sans(14, FontWeight.Bold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(topic.description, style = LokipsType.sans(13), color = colors.muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
            }
            Row(Modifier.padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                BtAvatar(avatarSeed)
                Column(Modifier.weight(1f)) {
                    BasicTextField(
                        value = text,
                        onValueChange = {
                            truncated = it.length > 5000
                            text = it.take(5000)
                        },
                        textStyle = LokipsType.sans(18).copy(color = colors.ink),
                        cursorBrush = SolidColor(colors.blue),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 140.dp),
                        decorationBox = { field ->
                            Box {
                                if (text.isEmpty()) {
                                    Text("What do you think? Speak freely.", style = LokipsType.sans(18), color = colors.muted)
                                }
                                field()
                            }
                        },
                    )
                    Text(
                        "${text.length}/5000",
                        style = LokipsType.sans(12),
                        color = colors.muted,
                        modifier = Modifier.align(Alignment.End),
                    )
                }
            }
            if (truncated) {
                Text("Max 5000 characters.", style = LokipsType.sans(13), color = colors.error, modifier = Modifier.padding(top = 4.dp))
            }
        }
    }
}

/**
 * "You'll appear as opnion7X9K2M. Anonymous to others, always." — the viewer's
 * anonymous identity in the compose sheet. Without an ID yet (still loading,
 * or `GET /opinions/me` failed) it says the same thing without one, never
 * "null" or a blank.
 */
@Composable
internal fun OpinionIdentityLine(opinionId: String?, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    val id = opinionId?.takeIf { it.isNotBlank() }
    val line = buildAnnotatedString {
        if (id != null) {
            append("You'll appear as ")
            withStyle(SpanStyle(color = colors.ink, fontWeight = FontWeight.SemiBold)) { append(id) }
            append(". Anonymous to others, always.")
        } else {
            append("You'll appear under your anonymous opinion ID. Anonymous to others, always.")
        }
    }
    Text(line, style = LokipsType.sans(13), color = colors.muted, modifier = modifier)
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
