package com.lokips.android.ui.feature.tools

import com.lokips.android.ui.components.iconClickable
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import com.lokips.android.data.model.DifficultyRealityCheck
import com.lokips.android.data.model.MediaAnalysisResult
import com.lokips.android.data.model.MediaTool
import com.lokips.android.data.model.PostMediaType
import com.lokips.android.data.model.Tool
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import kotlinx.coroutines.delay

/**
 * Web Network media analysis UI — the first-upload consent sheet, the "+"
 * upload picker, the search-bar attachment chip, the two-stage loading state
 * and the result (same Insight → Guidance → Tools shape as a text query, via
 * the shared [AIToolCard]). Port of `src/components/MediaAnalysis.tsx` /
 * `Marketplace.tsx` (web) — dev guide §7, §9.
 */

/** Adapts a media-analysis tool row into the shared [Tool] card shape (web `adaptMediaTool`). */
internal fun MediaTool.toTool(): Tool = Tool(
    id = id,
    ownerId = "",
    name = name,
    slug = id,
    tagline = description ?: "",
    description = description ?: "",
    category = category,
    image = logoUrl,
    websiteUrl = website,
    priceInr = 0,
    isPublished = true,
    createdAt = 0L,
    likes = 0,
    saves = 0,
)

/** Shown once, before the first upload ever starts (dev guide §9). */
@Composable
internal fun MediaConsentDialog(onAgree: () -> Unit, onCancel: () -> Unit) {
    val colors = LokipsTheme.colors
    var agreed by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = onCancel,
        title = { Text("Before you upload", style = LokipsType.sans(17, FontWeight.Bold), color = colors.ink) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                listOf(
                    "Your file is analysed by AI and automatically deleted within 24 hours.",
                    "Only upload content you own or have rights to (fair use).",
                    "Don't upload private info, IDs or sensitive documents.",
                ).forEach { line ->
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("•", color = colors.blue, style = LokipsType.sans(14))
                        Text(line, style = LokipsType.sans(14), color = colors.ink)
                    }
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.clickable { agreed = !agreed }.padding(top = 4.dp),
                ) {
                    Checkbox(checked = agreed, onCheckedChange = { agreed = it })
                    Text("I understand and agree", style = LokipsType.sans(14), color = colors.ink)
                }
            }
        },
        confirmButton = {
            Text(
                "Continue",
                style = LokipsType.sans(14, FontWeight.SemiBold),
                color = if (agreed) colors.blue else colors.muted,
                modifier = Modifier
                    .clickable(enabled = agreed) { agreed = false; onAgree() }
                    .padding(horizontal = 12.dp, vertical = 8.dp),
            )
        },
        dismissButton = {
            Text(
                "Cancel", style = LokipsType.sans(14), color = colors.muted,
                modifier = Modifier.clickable { agreed = false; onCancel() }.padding(horizontal = 12.dp, vertical = 8.dp),
            )
        },
    )
}

/** "+" → bottom sheet with Video/Photo cards (dev guide §4 mobile spec). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun UploadMediaSheet(
    videoHint: String,
    imageHint: String,
    onPickVideo: () -> Unit,
    onPickImage: () -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = LokipsTheme.colors
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = colors.background,
    ) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
            Text("Add media to search", style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink)
            Spacer(Modifier.height(14.dp))
            UploadOptionCard(Icons.Filled.Videocam, "Upload Video", videoHint) { onDismiss(); onPickVideo() }
            Spacer(Modifier.height(10.dp))
            UploadOptionCard(Icons.Outlined.Image, "Upload Photo", imageHint) { onDismiss(); onPickImage() }
            Spacer(Modifier.height(20.dp))
        }
    }
}

@Composable
private fun UploadOptionCard(icon: androidx.compose.ui.graphics.vector.ImageVector, title: String, hint: String, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .border(1.dp, colors.border, RoundedCornerShape(14.dp))
            .clickable(onClick = onClick)
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(icon, null, tint = colors.ink, modifier = Modifier.size(22.dp))
        Column {
            Text(title, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
            Text(hint, style = LokipsType.sans(12), color = colors.muted)
        }
    }
}

/** The attached file, shown under the search bar until it's removed or sent. */
@Composable
internal fun MediaChip(kind: PostMediaType, name: String, sizeBytes: Long, onRemove: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .padding(horizontal = 16.dp)
            .clip(RoundedCornerShape(50))
            .background(colors.hover)
            .border(1.dp, colors.border, RoundedCornerShape(50))
            .padding(horizontal = 12.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Icon(
            if (kind == PostMediaType.VIDEO) Icons.Filled.Videocam else Icons.Outlined.Image,
            null, tint = colors.blue, modifier = Modifier.size(15.dp),
        )
        Text(name, style = LokipsType.sans(13), color = colors.ink, maxLines = 1)
        if (sizeBytes > 0) {
            Text("${"%.1f".format(sizeBytes / (1024.0 * 1024.0))} MB", style = LokipsType.sans(11), color = colors.muted)
        }
        Icon(
            Icons.Filled.Close, "Remove attachment", tint = colors.muted,
            modifier = Modifier.size(14.dp).iconClickable(onClick = onRemove),
        )
    }
}

private val STAGE_1 = listOf("Reading visual elements…", "Understanding technique…", "Detecting style and tools…")
private val STAGE_2 = listOf("Matching to tools…", "Crafting your guide…", "Finalizing recommendations…")

/**
 * Two-stage loading (dev guide §7). The client can't see the Grok → OpenAI
 * handoff (it's one request), so the stages switch on the guide's own timing:
 * media analysis for the first 8s, insight generation after.
 */
@Composable
internal fun MediaAnalysisLoading(kind: PostMediaType, uploadPct: Int?) {
    val colors = LokipsTheme.colors
    val label = if (kind == PostMediaType.VIDEO) "video" else "image"

    if (uploadPct != null) {
        Column(
            Modifier
                .fillMaxWidth()
                .padding(16.dp)
                .clip(RoundedCornerShape(14.dp))
                .border(1.dp, colors.border, RoundedCornerShape(14.dp))
                .padding(16.dp),
        ) {
            Text("Uploading your $label…", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
            Spacer(Modifier.height(10.dp))
            Box(Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(50)).background(colors.hover)) {
                Box(
                    Modifier
                        .fillMaxWidth(uploadPct / 100f)
                        .height(6.dp)
                        .clip(RoundedCornerShape(50))
                        .background(colors.blue),
                )
            }
            Spacer(Modifier.height(6.dp))
            Text("$uploadPct%", style = LokipsType.sans(11), color = colors.muted)
        }
        return
    }

    var elapsed by remember { mutableIntStateOf(0) }
    LaunchedEffect(Unit) {
        while (true) {
            delay(1000)
            elapsed++
        }
    }
    val stageTwo = elapsed >= 8
    val messages = if (stageTwo) STAGE_2 else STAGE_1
    val message = messages[(elapsed / 2) % messages.size]

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(16.dp)
            .clip(RoundedCornerShape(14.dp))
            .border(1.dp, colors.border, RoundedCornerShape(14.dp))
            .padding(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(
            Modifier
                .size(40.dp)
                .clip(CircleShape)
                .background((if (stageTwo) Color(0xFFA855F7) else colors.blue).copy(alpha = 0.15f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                if (stageTwo) Icons.Filled.AutoAwesome else Icons.Filled.Search,
                null, tint = if (stageTwo) Color(0xFFA855F7) else colors.blue, modifier = Modifier.size(18.dp),
            )
        }
        Text(
            if (stageTwo) "Generating insights…" else "Analysing your $label…",
            style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink,
        )
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            CircularProgressIndicator(modifier = Modifier.size(12.dp), strokeWidth = 2.dp, color = colors.muted)
            Text(message, style = LokipsType.sans(12), color = colors.muted)
        }
    }
}

/** Honest-about-complexity card: level/time/budget chips + usage remaining. */
@Composable
private fun MediaRealityCheck(check: DifficultyRealityCheck?, beginnerStart: String?, remaining: String?) {
    if (check == null && beginnerStart == null && remaining == null) return
    val colors = LokipsTheme.colors
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .border(1.dp, colors.border, RoundedCornerShape(14.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (check != null) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                check.level?.let { Pill(it.replaceFirstChar(Char::uppercase), colors.blue.copy(alpha = 0.12f), colors.blue) }
                check.timeEstimate?.let { Pill(it, colors.hover, colors.ink) }
                check.budgetEstimate?.let { Pill(it, colors.hover, colors.ink) }
            }
        }
        check?.note?.let { Text(it, style = LokipsType.sans(13), color = colors.ink) }
        beginnerStart?.let {
            Text(
                buildAnnotatedStringBold("Start with: ", it),
                style = LokipsType.sans(13), color = colors.ink,
            )
        }
        remaining?.let { Text(it, style = LokipsType.sans(11), color = colors.muted) }
    }
}

@Composable
private fun Pill(text: String, bg: Color, fg: Color) {
    Text(
        text, style = LokipsType.sans(11, FontWeight.SemiBold), color = fg,
        modifier = Modifier.clip(RoundedCornerShape(50)).background(bg).padding(horizontal = 10.dp, vertical = 5.dp),
    )
}

private fun buildAnnotatedStringBold(bold: String, rest: String) =
    buildAnnotatedString {
        withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(bold) }
        append(rest)
    }

/**
 * The full media-query result surface — replaces the normal tool grid while a
 * media analysis is busy, errored, or complete (web `mediaActive`). Same
 * card language and header order as [StructuredInsightBlock]: Insight →
 * reality check → Guidance → tool cards (via the shared [AIToolCard]).
 */
@Composable
internal fun MediaAnalysisSection(
    kind: PostMediaType,
    busy: Boolean,
    uploadPct: Int?,
    error: String?,
    limitHit: Boolean,
    result: MediaAnalysisResult?,
    onOpenTool: (String) -> Unit,
    onToggleLike: (Tool) -> Unit,
    onShare: (Tool) -> Unit,
    onRetry: () -> Unit,
) {
    val colors = LokipsTheme.colors

    if (busy) {
        Box(Modifier.fillMaxSize()) { MediaAnalysisLoading(kind, uploadPct) }
        return
    }

    if (error != null) {
        Column(Modifier.fillMaxWidth().padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(error, style = LokipsType.sans(14), color = colors.ink, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
            // A limit-hit error already tells the user what to do (upgrade) — the
            // message text itself is the CTA; retrying would just fail again.
            if (!limitHit) {
                Spacer(Modifier.height(12.dp))
                Text(
                    "Try again",
                    style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.blue,
                    modifier = Modifier
                        .clip(RoundedCornerShape(50))
                        .background(colors.blue.copy(alpha = 0.10f))
                        .clickable(onClick = onRetry)
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                )
            }
        }
        return
    }

    if (result == null) return
    val remainingText = result.usageRemaining?.let { u ->
        "${u.videos} video${if (u.videos == 1) "" else "s"} and ${u.images} image${if (u.images == 1) "" else "s"} left this month."
    }

    LazyVerticalGrid(
        columns = GridCells.Fixed(2),
        modifier = Modifier.fillMaxSize(),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 12.dp, vertical = 10.dp),
    ) {
        item(span = { GridItemSpan(maxLineSpan) }, key = "media-insight") {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(colors.blue.copy(alpha = 0.05f))
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(Icons.Filled.AutoAwesome, null, tint = colors.blue, modifier = Modifier.size(16.dp))
                        Text("AI Insight", style = LokipsType.sans(14, FontWeight.Bold), color = colors.ink)
                    }
                    Text(result.aiInsight, style = LokipsType.sans(14), color = colors.ink)
                }
                MediaRealityCheck(result.difficultyRealityCheck, result.beginnerFriendlyStartingPoint, remainingText)
                if (result.guidance.isNotEmpty()) {
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .border(1.dp, colors.border, RoundedCornerShape(14.dp))
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Text("Guidance", style = LokipsType.sans(14, FontWeight.Bold), color = colors.ink)
                        result.guidance.forEach { step ->
                            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                step.phase?.let {
                                    Text(it.uppercase(), style = LokipsType.sans(10, FontWeight.Bold), color = colors.blue)
                                }
                                Text(
                                    buildAnnotatedStringBold(if (step.title.isNotEmpty()) "${step.title}: " else "", step.description),
                                    style = LokipsType.sans(13), color = colors.ink,
                                )
                            }
                        }
                    }
                }
            }
        }
        if (result.tools.isNotEmpty()) {
            item(span = { GridItemSpan(maxLineSpan) }, key = "media-tools-hdr") {
                Text(
                    "Tools for this",
                    style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink,
                    modifier = Modifier.padding(horizontal = 4.dp, vertical = 4.dp),
                )
            }
            items(result.tools, key = { it.id }) { t ->
                val tool = t.toTool()
                AIToolCard(tool = tool, onOpen = { onOpenTool(tool.id) }, onToggleLike = { onToggleLike(tool) }, onShare = { onShare(tool) })
            }
        }
    }
}
