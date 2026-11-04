package com.lokips.android.ui.feature.drops

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.outlined.AccountCircle
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.PersonAdd
import androidx.compose.material.icons.outlined.PersonRemove
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lokips.android.core.common.LegalLinks
import com.lokips.android.ui.components.NameWithBadges
import kotlinx.coroutines.launch
import java.util.UUID

/** Item 9, A8: both sheets are always dark — they open over the viewer. Only these two sheets use them. */
internal object DropSheetPalette {
    val Sheet = Color(0xFF111A2B)
    val Group = Color(0xFF1A2333)
    val GroupPressed = Color(0xFF222D40)
    val Divider = Color(0xFF263247)
    val Grabber = Color(0xFF3A475C)
    val Text = Color(0xFFF2F5F9)
    val TextDim = Color(0xFF9AA8BA)
    val Danger = Color(0xFFFF5C61)
    val Blue = Color(0xFF1565F0)
    val Success = Color(0xFF4C8DFF)
}

/** A4.1, in this order. [code] is what the server takes (`POST /drops/:id/reports`, reasonsVersion 1). */
internal enum class DropReportReason(val code: String, val label: String, val hint: String, val callout: String? = null) {
    SPAM("spam", "Spam or scam", "Fake offers, phishing links, or the same thing posted again and again."),
    NUDITY("nudity", "Nudity or sexual content", "Nudity, sexual acts or sexual services."),
    HARASSMENT("harassment", "Bullying or harassment", "Targeting, shaming or threatening someone."),
    HATE("hate", "Hate speech or symbols", "Attacking people for who they are, or showing hate symbols."),
    VIOLENCE("violence", "Violence or threats", "Threats, graphic violence or dangerous acts."),
    SELF_HARM(
        "self_harm", "Suicide or self-harm", "Showing, encouraging or promoting suicide or self-harm.",
        "If someone is in immediate danger, contact local emergency services.",
    ),
    CHILD_SAFETY(
        "child_safety", "Child safety", "Anything that sexualises, endangers or exploits a child.",
        "Please don't save, screenshot or share it. Reporting it is enough.",
    ),
    ILLEGAL_GOODS("illegal_goods", "Illegal or regulated goods", "Selling drugs, weapons or other regulated items."),
    MISINFORMATION("misinformation", "False or misleading information", "False claims, or AI-made or edited media meant to mislead."),
    IMPERSONATION("impersonation", "Impersonation", "Pretending to be you, someone else or a brand."),
    IP(
        "ip", "Copyright or trademark", "Using your photo, video, music or brand without permission.",
        "We may share your name and this report with the person who posted, so they can respond.",
    ),
    OTHER("other", "Something else", "Tell us what's wrong."),
}

internal const val REPORT_DETAILS_MAX = 500

/** Counted in code points, as iOS and the server count them, so accepted text is never refused for length. */
internal fun String.codePointLength(): Int = codePointCount(0, length)

internal fun String.takeCodePoints(max: Int): String = if (codePointLength() <= max) this else substring(0, offsetByCodePoints(0, max))

/** "Something else" needs 10 characters that aren't spaces (the server's rule). */
internal fun reportReady(reason: DropReportReason, details: String): Boolean =
    reason != DropReportReason.OTHER || details.count { !it.isWhitespace() } >= 10

/** A row of the options sheet (A3). */
internal enum class DropOption { VIEW_PROFILE, FOLLOW, REPORT, DELETE_DROP, DELETE_EVENT }

/**
 * A dark sheet over the viewer, drawn inside its dialog like the viewers sheet:
 * a scrim, top corners 20, a grabber; back, a tap above it or a drag down closes
 * it — unless [closable] is false, when only [onBlockedClose] hears about it.
 */
@Composable
private fun DarkSheet(
    onDismiss: () -> Unit,
    fullHeight: Boolean = false,
    closable: Boolean = true,
    onBlockedClose: () -> Unit = {},
    content: @Composable ColumnScope.() -> Unit,
) {
    val tryClose = { if (closable) onDismiss() else onBlockedClose() }
    BackHandler(onBack = tryClose)
    val threshold = with(LocalDensity.current) { 80.dp.toPx() }
    val drag = remember { Animatable(0f) }
    val scope = rememberCoroutineScope()
    Box(Modifier.fillMaxSize()) {
        Box(
            Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = 0.4f))
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = tryClose),
        )
        Column(
            Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .then(if (fullHeight) Modifier.statusBarsPadding().padding(top = 12.dp).fillMaxSize() else Modifier)
                .graphicsLayer { translationY = drag.value }
                .clip(RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp))
                .background(DropSheetPalette.Sheet)
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {}
                .navigationBarsPadding()
                .imePadding(),
        ) {
            // The grabber is the drag handle (A3: on Android, drag down from the grabber).
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(24.dp)
                    .draggable(
                        rememberDraggableState { delta -> scope.launch { drag.snapTo((drag.value + delta).coerceAtLeast(0f)) } },
                        Orientation.Vertical,
                        onDragStopped = {
                            if (drag.value > threshold && closable) onDismiss() else {
                                if (drag.value > threshold) onBlockedClose()
                                drag.animateTo(0f, tween(180))
                            }
                        },
                    ),
                contentAlignment = Alignment.TopCenter,
            ) {
                Box(Modifier.padding(top = 8.dp).size(width = 36.dp, height = 5.dp).background(DropSheetPalette.Grabber, CircleShape))
            }
            content()
        }
    }
}

/**
 * A3: who you're acting on, then View profile and Follow, Report drop on its
 * own, and the deletes. [author] null is the empty-event screen (Delete event
 * only); [follow] null hides the Follow row (your own drop).
 */
@Composable
internal fun DropOptionsSheet(
    author: DropSegment?,
    avatar: Uri?,
    follow: DropFollowState?,
    showReport: Boolean,
    canDeleteDrop: Boolean,
    canDeleteEvent: Boolean,
    onPick: (DropOption) -> Unit,
    onDismiss: () -> Unit,
) {
    val someoneElse = author != null && !author.isMine
    DarkSheet(onDismiss) {
        if (someoneElse) {
            Row(
                Modifier
                    .padding(start = 16.dp, end = 16.dp, top = 12.dp)
                    .semantics(mergeDescendants = true) {},
                verticalAlignment = Alignment.CenterVertically,
            ) {
                DropAvatar(avatar, author!!.authorName, Modifier.size(40.dp).clip(CircleShape).background(DropSheetPalette.Group), fontSize = 17.sp)
                Spacer(Modifier.width(12.dp))
                Column {
                    NameWithBadges(
                        author.authorName,
                        author.authorIsVerified,
                        author.authorTier,
                        style = androidx.compose.ui.text.TextStyle(fontSize = 17.sp, fontWeight = FontWeight.SemiBold),
                        color = DropSheetPalette.Text,
                    )
                    Text("@${author.authorHandle}", color = DropSheetPalette.TextDim, fontSize = 14.sp)
                }
            }
        }
        val groups = buildList {
            if (someoneElse) {
                add(
                    buildList {
                        add(SheetRow(DropOption.VIEW_PROFILE, "View profile", Icons.Outlined.AccountCircle))
                        when (follow) {
                            DropFollowState.NONE -> add(SheetRow(DropOption.FOLLOW, "Follow", Icons.Outlined.PersonAdd))
                            DropFollowState.FOLLOWING -> add(SheetRow(DropOption.FOLLOW, "Unfollow", Icons.Outlined.PersonRemove))
                            DropFollowState.REQUESTED -> add(SheetRow(DropOption.FOLLOW, "Cancel follow request", Icons.Outlined.PersonRemove))
                            null -> Unit
                        }
                    },
                )
                if (showReport) add(listOf(SheetRow(DropOption.REPORT, "Report drop", Icons.Outlined.Flag, danger = true)))
            }
            val deletes = buildList {
                if (canDeleteDrop) add(SheetRow(DropOption.DELETE_DROP, "Delete drop", Icons.Outlined.Delete, danger = true))
                if (canDeleteEvent) add(SheetRow(DropOption.DELETE_EVENT, "Delete event", Icons.Outlined.Delete, danger = true))
            }
            if (deletes.isNotEmpty()) add(deletes)
        }
        Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            groups.forEach { rows -> RowGroup(rows, onPick) }
        }
    }
}

private class SheetRow(val option: DropOption, val label: String, val icon: ImageVector, val danger: Boolean = false)

@Composable
private fun RowGroup(rows: List<SheetRow>, onPick: (DropOption) -> Unit) {
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(DropSheetPalette.Group)) {
        rows.forEachIndexed { i, row ->
            if (i > 0) Box(Modifier.padding(start = 52.dp).fillMaxWidth().height(1.dp).background(DropSheetPalette.Divider))
            val press = remember { MutableInteractionSource() }
            val pressed by press.collectIsPressedAsState()
            val tint = if (row.danger) DropSheetPalette.Danger else DropSheetPalette.Text
            Row(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = 56.dp)
                    .background(if (pressed) DropSheetPalette.GroupPressed else Color.Transparent)
                    .clickable(interactionSource = press, indication = null, role = Role.Button) { onPick(row.option) }
                    .padding(start = 16.dp, end = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(row.icon, null, tint = tint, modifier = Modifier.size(22.dp))
                Spacer(Modifier.width(14.dp))
                Text(row.label, color = tint, fontSize = 17.sp)
            }
        }
    }
}

/** How a report ended: sent (or already sent), or the drop had gone. Failures stay on step 2. */
sealed interface DropReportOutcome {
    data class Sent(val alreadyReported: Boolean, val hiddenSegmentIds: List<String>) : DropReportOutcome
    data object Gone : DropReportOutcome
    /** A4.3's copy for the failure, shown above the button. [kind] is `offline`, `rate_limited` or `server` (`drop_report_failed.error`). */
    data class Failed(val message: String, val kind: String = "server") : DropReportOutcome
}

/**
 * A4: reason → details → done, full height. The [send] retries reuse one
 * report id. [onFinish] gets the outcome, or null when it closed with nothing sent.
 */
@Composable
internal fun DropReportFlow(
    /** The segment being reported, for the `drop_report_*` events (ids only, never the details text). */
    dropId: String,
    send: suspend (clientReportId: String, reason: DropReportReason, details: String?) -> DropReportOutcome,
    onFinish: (DropReportOutcome?) -> Unit,
) {
    val clientReportId = remember { UUID.randomUUID().toString() }
    var reason by remember { mutableStateOf<DropReportReason?>(null) }
    var details by remember { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var done by remember { mutableStateOf<DropReportOutcome?>(null) }
    var confirmDiscard by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val picked = reason
    val typed = picked != null && details.isNotBlank() && done == null

    /** Closed with nothing sent: say how far it got (step, and whether anything was typed), never what. */
    fun abandon() {
        DropsTracking.reportAbandoned(dropId, atDetails = picked != null, hadDetails = details.isNotBlank())
        onFinish(null)
    }

    fun close() {
        when {
            done != null -> onFinish(done)
            sending -> Unit
            typed -> confirmDiscard = true
            else -> abandon()
        }
    }

    DarkSheet(onDismiss = ::close, fullHeight = true, closable = done != null || (!sending && !typed), onBlockedClose = {
        // A drag down with text does nothing; back or the close button asks first.
        if (!sending && typed) confirmDiscard = true
    }) {
        // Header bar: back (step 2), "Report" (not on step 3), close.
        Box(Modifier.fillMaxWidth().height(56.dp)) {
            if (picked != null && done == null) {
                HeaderButton(Icons.AutoMirrored.Filled.ArrowBack, "Back", Modifier.align(Alignment.CenterStart), enabled = !sending) {
                    reason = null
                    error = null
                }
            }
            if (done == null) {
                Text("Report", color = DropSheetPalette.Text, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.align(Alignment.Center))
            }
            HeaderButton(Icons.Filled.Close, "Close", Modifier.align(Alignment.CenterEnd), enabled = !sending) { close() }
        }
        val outcome = done
        when {
            outcome != null -> DoneStep(outcome, picked) { onFinish(outcome) }
            picked == null -> ReasonStep {
                reason = it
                DropsTracking.reportReasonSelected(dropId, it)
            }
            else -> DetailsStep(
                reason = picked,
                details = details,
                onDetails = { details = it.takeCodePoints(REPORT_DETAILS_MAX) },
                sending = sending,
                error = error,
                onSubmit = {
                    sending = true
                    error = null
                    scope.launch {
                        val result = send(clientReportId, picked, details.trim().ifEmpty { null })
                        sending = false
                        if (result is DropReportOutcome.Failed) {
                            error = result.message
                            DropsTracking.reportFailed(dropId, result.kind)
                        } else {
                            done = result
                        }
                    }
                },
            )
        }
    }

    if (confirmDiscard) {
        AlertDialog(
            onDismissRequest = { confirmDiscard = false },
            text = { Text("Discard this report?") },
            confirmButton = { TextButton(onClick = { confirmDiscard = false; abandon() }) { Text("Discard", color = DropSheetPalette.Danger) } },
            dismissButton = { TextButton(onClick = { confirmDiscard = false }) { Text("Keep editing") } },
        )
    }
}

@Composable
private fun HeaderButton(icon: ImageVector, label: String, modifier: Modifier, enabled: Boolean = true, onClick: () -> Unit) {
    Box(
        modifier
            .size(48.dp)
            .alpha(if (enabled) 1f else 0.4f)
            .clip(CircleShape)
            .clickable(enabled = enabled, onClickLabel = null, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) { Icon(icon, null, tint = DropSheetPalette.Text, modifier = Modifier.size(22.dp)) }
}

@Composable
private fun StepTitle(text: String) {
    Text(
        text,
        color = DropSheetPalette.Text,
        fontSize = 22.sp,
        fontWeight = FontWeight.Bold,
        modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 8.dp).semantics { heading() },
    )
}

@Composable
private fun ReasonStep(onPick: (DropReportReason) -> Unit) {
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 16.dp)) {
        StepTitle("Why are you reporting this drop?")
        Text(
            "Your report is anonymous, except for copyright or trademark reports.",
            color = DropSheetPalette.TextDim,
            fontSize = 15.sp,
            modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 6.dp),
        )
        Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 20.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(DropSheetPalette.Group)) {
            DropReportReason.entries.forEachIndexed { i, r ->
                if (i > 0) Box(Modifier.padding(start = 16.dp).fillMaxWidth().height(1.dp).background(DropSheetPalette.Divider))
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 52.dp).clickable(role = Role.Button) { onPick(r) }.padding(horizontal = 16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(r.label, color = DropSheetPalette.Text, fontSize = 17.sp, modifier = Modifier.weight(1f))
                    Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = DropSheetPalette.TextDim, modifier = Modifier.size(18.dp))
                }
            }
        }
    }
}

@Composable
private fun ColumnScope.DetailsStep(
    reason: DropReportReason,
    details: String,
    onDetails: (String) -> Unit,
    sending: Boolean,
    error: String?,
    onSubmit: () -> Unit,
) {
    val uri = LocalUriHandler.current
    val count = details.codePointLength()
    val ready = reportReady(reason, details) && !sending
    Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState())) {
        StepTitle(reason.label)
        Text(reason.hint, color = DropSheetPalette.TextDim, fontSize = 15.sp, modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 6.dp))
        reason.callout?.let {
            Text(
                it,
                color = DropSheetPalette.Text,
                fontSize = 14.sp,
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp).fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(DropSheetPalette.Group).padding(12.dp),
            )
        }
        Text(
            if (reason == DropReportReason.OTHER) "Tell us what's wrong" else "Add details (optional)",
            color = DropSheetPalette.Text,
            fontSize = 15.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 20.dp),
        )
        Box(
            Modifier
                .padding(start = 16.dp, end = 16.dp, top = 8.dp)
                .fillMaxWidth()
                .heightIn(min = 120.dp, max = 200.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(DropSheetPalette.Group)
                .padding(12.dp),
        ) {
            if (details.isEmpty()) Text("Anything that helps our team understand", color = DropSheetPalette.TextDim, fontSize = 16.sp)
            BasicTextField(
                value = details,
                onValueChange = onDetails,
                enabled = !sending,
                textStyle = androidx.compose.ui.text.TextStyle(color = DropSheetPalette.Text, fontSize = 16.sp),
                cursorBrush = SolidColor(DropSheetPalette.Blue),
                modifier = Modifier.fillMaxWidth(),
            )
        }
        if (count >= 400) {
            Text(
                "$count/$REPORT_DETAILS_MAX",
                color = if (count >= REPORT_DETAILS_MAX) DropSheetPalette.Danger else DropSheetPalette.TextDim,
                fontSize = 12.sp,
                textAlign = TextAlign.End,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 16.dp, end = 16.dp, top = 4.dp)
                    .then(if (count >= 450) Modifier.semantics { liveRegion = LiveRegionMode.Polite } else Modifier),
            )
        }
        Text(
            buildAnnotatedString {
                append("Our safety team reviews reports against the Lokips ")
                withStyle(SpanStyle(textDecoration = TextDecoration.Underline, color = DropSheetPalette.Text)) { append("Community Guidelines") }
                append(". You won't see this drop again.")
            },
            color = DropSheetPalette.TextDim,
            fontSize = 14.sp,
            modifier = Modifier
                .padding(start = 16.dp, end = 16.dp, top = 16.dp)
                .clickable(onClickLabel = "Open the Community Guidelines") { uri.openUri(LegalLinks.GUIDELINES) },
        )
    }
    error?.let {
        Text(
            it,
            color = DropSheetPalette.Danger,
            fontSize = 14.sp,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 8.dp).semantics { liveRegion = LiveRegionMode.Assertive },
        )
    }
    BlueButton(enabled = ready, busy = sending, label = "Submit report", onClick = onSubmit)
}

@Composable
private fun ColumnScope.DoneStep(outcome: DropReportOutcome, reason: DropReportReason?, onDone: () -> Unit) {
    Column(
        Modifier.weight(1f).fillMaxWidth().padding(top = 40.dp, start = 32.dp, end = 32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (outcome is DropReportOutcome.Gone) {
            Text(
                "This drop is no longer available.",
                color = DropSheetPalette.Text,
                fontSize = 22.sp,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center,
                modifier = Modifier.semantics { heading() },
            )
        } else {
            Box(Modifier.size(64.dp).background(DropSheetPalette.Success.copy(alpha = 0.15f), CircleShape), contentAlignment = Alignment.Center) {
                Icon(Icons.Filled.Check, null, tint = DropSheetPalette.Success, modifier = Modifier.size(28.dp))
            }
            Text(
                "Thanks for reporting",
                color = DropSheetPalette.Text,
                fontSize = 22.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(top = 20.dp).semantics { heading() },
            )
            val already = (outcome as? DropReportOutcome.Sent)?.alreadyReported == true
            Text(
                if (already) "You've already reported this drop. Our team is reviewing it." else "We'll review this drop. You won't see it again.",
                color = DropSheetPalette.TextDim,
                fontSize = 15.sp,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 8.dp),
            )
            if (reason == DropReportReason.SELF_HARM || reason == DropReportReason.VIOLENCE || reason == DropReportReason.CHILD_SAFETY) {
                Text(
                    "If someone is in immediate danger, contact local emergency services.",
                    color = DropSheetPalette.TextDim,
                    fontSize = 15.sp,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.padding(top = 12.dp),
                )
            }
        }
    }
    BlueButton(enabled = true, busy = false, label = "Done", onClick = onDone)
}

/** 50 dp, fully rounded, Lokips blue; 40% when disabled, 85% pressed, a white spinner while busy. */
@Composable
private fun BlueButton(enabled: Boolean, busy: Boolean, label: String, onClick: () -> Unit) {
    val press = remember { MutableInteractionSource() }
    val pressed by press.collectIsPressedAsState()
    Box(
        Modifier
            .padding(start = 16.dp, end = 16.dp, bottom = 12.dp)
            .fillMaxWidth()
            .height(50.dp)
            .alpha(if (!enabled && !busy) 0.4f else if (pressed) 0.85f else 1f)
            .clip(CircleShape)
            .background(DropSheetPalette.Blue)
            .clickable(enabled = enabled && !busy, interactionSource = press, indication = null, role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        if (busy) {
            CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(22.dp))
        } else {
            Text(label, color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}
