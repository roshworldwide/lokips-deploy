package com.lokips.android.ui.feature.opinions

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
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.lokips.android.data.model.LTopic
import com.lokips.android.data.model.Opinion
import com.lokips.android.data.model.OpinionViews
import com.lokips.android.data.repository.OpinionRepository
import com.lokips.android.ui.components.LocalToastController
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
 * One anonymous opinion (web `OpinionCard`): "bt" avatar + opinion ID + age,
 * text clamped to 4 lines with Show more, then up / down / views / share /
 * save. The ⋯ menu (delete own / report) isn't in the prototype — anonymous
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
    var menu by remember { mutableStateOf(false) }

    Column(
        modifier
            .fillMaxWidth()
            .let { if (highlight) it.clip(CardShape).background(colors.blueWash).padding(horizontal = 8.dp) else it }
            .padding(vertical = 12.dp),
    ) {
        Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            if (showIdentity) {
                BtAvatar(opinion.avatarSeed)
                Column(Modifier.weight(1f)) {
                    Text(
                        opinion.authorOpinionId,
                        style = LokipsType.sans(14, FontWeight.Bold),
                        color = colors.ink,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(formatAgo(opinion.createdAt), style = LokipsType.sans(14), color = colors.muted)
                }
            } else {
                Text(formatAgo(opinion.createdAt), style = LokipsType.sans(14), color = colors.muted, modifier = Modifier.weight(1f))
            }
            Box {
                Box(Modifier.size(32.dp).clip(PillShape).clickable { menu = true }, contentAlignment = Alignment.Center) {
                    Icon(Icons.Filled.MoreHoriz, "Opinion options", tint = colors.muted, modifier = Modifier.size(16.dp))
                }
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                    if (opinion.isMine) {
                        DropdownMenuItem(text = { Text("Delete opinion", color = colors.error) }, onClick = { menu = false; onDelete() })
                    } else {
                        DropdownMenuItem(text = { Text("Report opinion") }, onClick = { menu = false; onReport() })
                    }
                }
            }
        }
        Text(
            opinion.text,
            style = LokipsType.sans(15),
            color = colors.ink,
            maxLines = if (expanded) Int.MAX_VALUE else 4,
            overflow = TextOverflow.Ellipsis,
            onTextLayout = { if (!expanded) overflows = it.hasVisualOverflow },
            modifier = Modifier.padding(top = 4.dp),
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
            modifier = Modifier.fillMaxWidth().padding(top = 4.dp).heightIn(min = 44.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            VoteButton(up = true, active = opinion.myVote == "up", count = opinion.upvotes) { onVote("up") }
            VoteButton(up = false, active = opinion.myVote == "down", count = opinion.downvotes) { onVote("down") }
            ViewsCount(opinion.views, iconSize = 20.dp)
            ShareButton(onShare, size = 44.dp, iconSize = 20.dp, tint = colors.muted)
            SaveButton(opinion.isSaved, onToggleSave, size = 44.dp, iconSize = 20.dp, tint = colors.muted)
        }
    }
}

@Composable
private fun VoteButton(up: Boolean, active: Boolean, count: Int, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    val tint = when {
        !active -> colors.muted
        up -> colors.blue
        else -> colors.error
    }
    Row(
        modifier = Modifier.height(44.dp).clip(PillShape).clickable(onClick = onClick).padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        VoteArrow(up = up, active = active, tint = tint)
        Text(formatCount(count), style = LokipsType.sans(14), color = tint)
    }
}

/** "Write your opinion" sheet (web `ComposeModal`). */
@Composable
fun ComposeOpinionDialog(
    topic: LTopic,
    opinionId: String?,
    posting: Boolean,
    onDismiss: () -> Unit,
    onPost: (text: String, avatarSeed: String) -> Unit,
) {
    val colors = LokipsTheme.colors
    var text by remember { mutableStateOf("") }
    var truncated by remember { mutableStateOf(false) }
    val avatarSeed = remember { "draft-" + UUID.randomUUID().toString().replace("-", "").take(8) }
    val canPost = text.isNotBlank() && text.length <= 5000 && !posting

    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(
            Modifier
                .fillMaxWidth()
                .padding(8.dp)
                .clip(CardShape)
                .background(colors.background),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Box(Modifier.size(44.dp).clip(PillShape).clickable(onClick = onDismiss), contentAlignment = Alignment.Center) {
                    Icon(Icons.Filled.Close, "Close", tint = colors.ink, modifier = Modifier.size(20.dp))
                }
                Text("Write your opinion", style = LokipsType.sans(20, FontWeight.Bold), color = colors.ink)
            }
            HorizontalDivider(color = colors.line)
            Column(
                Modifier
                    .weight(1f, fill = false)
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
            ) {
                Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        TopicMark(topic.name, topic.logo)
                        Box(Modifier.padding(top = 4.dp).width(2.dp).fillMaxHeight().background(colors.line))
                    }
                    Column(Modifier.weight(1f).padding(bottom = 12.dp)) {
                        Text(topic.name, style = LokipsType.sans(18, FontWeight.Bold), color = colors.blue)
                        Text(topicCreatedLabel(topic.createdAt), style = LokipsType.sans(14), color = colors.muted)
                        Text(
                            topic.description,
                            style = LokipsType.sans(15, FontWeight.SemiBold),
                            color = colors.ink,
                            modifier = Modifier.padding(top = 8.dp),
                        )
                        Text(
                            "Writing in ${topic.name}",
                            style = LokipsType.sans(14),
                            color = colors.blue,
                            modifier = Modifier.padding(top = 12.dp),
                        )
                    }
                }
                Row(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    BtAvatar(avatarSeed)
                    Column(Modifier.weight(1f)) {
                        BasicTextField(
                            value = text,
                            onValueChange = {
                                truncated = it.length > 5000
                                text = it.take(5000)
                            },
                            textStyle = LokipsType.sans(15).copy(color = colors.ink),
                            cursorBrush = SolidColor(colors.blue),
                            modifier = Modifier.fillMaxWidth().heightIn(min = 176.dp),
                            decorationBox = { field ->
                                Box {
                                    if (text.isEmpty()) {
                                        Text("What do you think? Speak freely.", style = LokipsType.sans(15), color = colors.muted)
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
                Text(
                    if (opinionId != null) {
                        "You'll appear as $opinionId. Anonymous to others, always."
                    } else {
                        "You'll appear under your opinion ID. Anonymous to others, always."
                    },
                    style = LokipsType.sans(14),
                    color = colors.muted,
                    modifier = Modifier.padding(top = 12.dp),
                )
                if (truncated) {
                    Text("Max 5000 characters.", style = LokipsType.sans(14), color = colors.error, modifier = Modifier.padding(top = 4.dp))
                }
            }
            HorizontalDivider(color = colors.line)
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
            ) {
                Box(
                    Modifier.height(40.dp).clip(PillShape).border(1.dp, colors.line, PillShape).clickable(onClick = onDismiss).padding(horizontal = 16.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("Cancel", style = LokipsType.sans(14, FontWeight.Bold), color = colors.ink)
                }
                Box(
                    Modifier
                        .height(40.dp)
                        .alpha(if (canPost) 1f else 0.4f)
                        .clip(PillShape)
                        .background(colors.blue)
                        .clickable(enabled = canPost) { onPost(text, avatarSeed) }
                        .padding(horizontal = 16.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("Post opinion", style = LokipsType.sans(14, FontWeight.Bold), color = colors.onBrand)
                }
            }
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
