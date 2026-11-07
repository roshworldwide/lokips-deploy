package com.lokips.android.ui.feature.feed

import android.os.Build
import android.view.WindowManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.BarChart
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat
import coil3.compose.AsyncImage
import androidx.compose.foundation.Canvas
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.Post
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.components.NameWithBadges
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * The X-style reply composer every post's reply button opens — full-screen port
 * of web `XReplyModal.tsx` (which the reply icon opens via
 * `UniversalPostActions`; the thread itself is read on the post page).
 *
 * Layout, top to bottom, matching web exactly:
 *  - header with a lone ✕
 *  - the post being replied to, its avatar continued by a thread connector
 *    line down into the composer, then "Replying to @handle"
 *  - "Post your reply" with the signed-in user's avatar
 *  - any chained thread parts ("Reply 2 of thread…", each deletable)
 *  - footer: reply-permission row, then toolbar (image · video · code · emoji ·
 *    add-to-thread · poll · schedule · location), the 280-char ring, and the
 *    Reply / Reply All / Schedule pill.
 *
 * Poll, schedule and location are collected but not sent — web's
 * `handleReplySubmit` drops them too (`POST /posts/:id/replies` takes only
 * `{content, parentReplyId}`); they're UI parity, kept so the two composers
 * look and feel identical.
 */
private const val CHARACTER_LIMIT = 280
private const val MAX_THREAD_PARTS = 9

@Composable
internal fun XReplyModal(
    post: Post,
    actionsVm: PostCardActionsViewModel?,
    onDismiss: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val currentUser = LocalCurrentUser.current

    var replyContent by remember { mutableStateOf("") }
    val threadParts = remember { mutableStateOf(listOf<String>()) }
    val draft = remember { ReplyDraftAttachments() }

    // Poll (UI parity — see file doc).
    var showPoll by remember { mutableStateOf(false) }
    val pollOptions = remember { mutableStateOf(listOf("", "")) }
    var pollDuration by remember { mutableStateOf(1) }

    // Schedule / location chips (UI parity).
    var showSchedule by remember { mutableStateOf(false) }
    var scheduledDate by remember { mutableStateOf("") }
    var scheduledTime by remember { mutableStateOf("") }
    var scheduleConfirmed by remember { mutableStateOf(false) }
    var showLocation by remember { mutableStateOf(false) }
    var selectedLocation by remember { mutableStateOf("") }

    // Local-only, like web: the endpoint takes no permission field.
    var replyPermission by remember { mutableStateOf("Everyone can reply") }
    var showPermissionMenu by remember { mutableStateOf(false) }

    val attach = rememberReplyAttach(actionsVm)

    val remainingChars = CHARACTER_LIMIT - replyContent.length
    val isOverLimit = remainingChars < 0
    // A reply is postable with attachments alone (a code snippet or an image is
    // a complete reply), matching the post composer.
    val canSubmit = (replyContent.trim().isNotEmpty() || draft.hasAny) && !isOverLimit && !draft.uploading

    fun submit() {
        if (!canSubmit) return
        actionsVm?.submitReplyThread(
            postId = post.id,
            content = draft.buildContent(replyContent),
            threadParts = threadParts.value,
        )
        // Close immediately — web does the same and lets the request settle
        // behind the modal; a failure surfaces as a toast on the card.
        onDismiss()
    }

    val replyFocus = remember { FocusRequester() }

    Dialog(
        onDismissRequest = onDismiss,
        // usePlatformDefaultWidth = TRUE on purpose: with `false`, Compose
        // measures the content against Configuration.screenHeightDp instead of
        // the window — see FullScreenDialogWindow, which sizes the window itself.
        properties = DialogProperties(usePlatformDefaultWidth = true, decorFitsSystemWindows = false),
    ) {
        FullScreenDialogWindow(lightBars = !colors.isDark)
        // Web auto-focuses the textarea on open; without it the keyboard is
        // closed, the footer drops to the bottom edge and the body is one big
        // empty gap. Focused, the footer sits on the keyboard like X's.
        LaunchedEffect(Unit) { replyFocus.requestFocus() }

        Column(
            Modifier
                .fillMaxSize()
                .background(colors.background)
                // status bar + nav bar / gesture area + display cutout + IME,
                // max per side (no double padding) — the same viewport ∪
                // safe-area ∪ keyboard union PostDetailScreen's composer uses.
                .windowInsetsPadding(WindowInsets.safeDrawing),
        ) {
            // ── Header: a lone ✕ ─────────────────────────────────────────
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Filled.Close, "Close", tint = colors.ink)
                }
            }
            HorizontalDivider(color = colors.border)

            // ── Scrollable body ──────────────────────────────────────────
            Column(
                Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()),
            ) {
                // The post being replied to, with the thread connector running
                // from its avatar down to the composer's. IntrinsicSize.Min lets
                // the connector column stretch to the post content's height.
                Row(
                    Modifier
                        .fillMaxWidth()
                        .height(IntrinsicSize.Min)
                        .padding(start = 16.dp, end = 16.dp, top = 16.dp),
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier.fillMaxHeight(),
                    ) {
                        UserAvatar(post.authorName, post.authorAvatar, size = 40.dp)
                        Box(
                            Modifier
                                .padding(vertical = 4.dp)
                                .width(2.dp)
                                .weight(1f)
                                .heightIn(min = 20.dp)
                                .background(colors.border),
                        )
                    }
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f).padding(bottom = 12.dp)) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            NameWithBadges(
                                post.authorName, post.authorIsVerified, post.authorSubscriptionTier,
                                style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink,
                                modifier = Modifier.weight(1f, fill = false),
                            )
                            Text("@${post.authorHandle}", style = LokipsType.sans(12), color = colors.muted, maxLines = 1)
                            Text("·", color = colors.muted)
                            Text(RelativeTime.short(post.createdAt), style = LokipsType.sans(12), color = colors.muted)
                        }
                        Text(
                            post.content,
                            style = LokipsType.sans(15),
                            color = colors.ink,
                            modifier = Modifier.padding(top = 2.dp),
                        )
                        post.heroMediaUrl?.let { url ->
                            AsyncImage(
                                model = url,
                                contentDescription = null,
                                contentScale = ContentScale.FillWidth,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(max = 240.dp)
                                    .padding(top = 8.dp)
                                    .clip(RoundedCornerShape(16.dp)),
                            )
                        }
                        Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("Replying to", style = LokipsType.sans(13), color = colors.muted)
                            Text("@${post.authorHandle}", style = LokipsType.sans(13), color = colors.blue)
                        }
                    }
                }

                // ── "Post your reply" ────────────────────────────────────
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(bottom = 16.dp)) {
                    UserAvatar(currentUser?.name ?: "?", currentUser?.avatar, size = 40.dp)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Box(Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(top = 8.dp)) {
                            if (replyContent.isEmpty()) {
                                Text("Post your reply", style = LokipsType.sans(15), color = colors.muted.copy(alpha = 0.6f))
                            }
                            BasicTextField(
                                value = replyContent,
                                onValueChange = { replyContent = it },
                                textStyle = TextStyle(fontFamily = InterFamily, fontSize = 15.sp, color = colors.ink),
                                cursorBrush = SolidColor(colors.blue),
                                modifier = Modifier.fillMaxWidth().focusRequester(replyFocus),
                            )
                        }

                        ReplyDraftPreviews(draft)

                        if (showPoll) {
                            PollEditor(
                                options = pollOptions.value,
                                duration = pollDuration,
                                onOption = { i, v ->
                                    pollOptions.value = pollOptions.value.toMutableList().also { it[i] = v }
                                },
                                onAddOption = { if (pollOptions.value.size < 4) pollOptions.value = pollOptions.value + "" },
                                onRemoveOption = { i ->
                                    if (pollOptions.value.size > 2) {
                                        pollOptions.value = pollOptions.value.filterIndexed { idx, _ -> idx != i }
                                    }
                                },
                                onDuration = { pollDuration = it },
                                onRemovePoll = { showPoll = false },
                            )
                        }

                        if (scheduleConfirmed && scheduledDate.isNotBlank()) {
                            DismissableChip(
                                text = "Scheduled for $scheduledDate at $scheduledTime",
                                onClear = { scheduleConfirmed = false; scheduledDate = ""; scheduledTime = "" },
                            )
                        }
                        if (selectedLocation.isNotBlank()) {
                            DismissableChip(
                                text = "📍 $selectedLocation",
                                onClear = { selectedLocation = "" },
                            )
                        }
                    }
                }

                // ── Chained replies ("thread") ───────────────────────────
                threadParts.value.forEachIndexed { index, part ->
                    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(bottom = 16.dp)) {
                        UserAvatar(currentUser?.name ?: "?", currentUser?.avatar, size = 40.dp)
                        Spacer(Modifier.width(12.dp))
                        Box(Modifier.weight(1f).heightIn(min = 48.dp).padding(top = 8.dp)) {
                            if (part.isEmpty()) {
                                Text("Reply ${index + 2} of thread…", style = LokipsType.sans(15), color = colors.muted.copy(alpha = 0.6f))
                            }
                            BasicTextField(
                                value = part,
                                onValueChange = { v ->
                                    threadParts.value = threadParts.value.toMutableList().also { it[index] = v }
                                },
                                textStyle = TextStyle(fontFamily = InterFamily, fontSize = 15.sp, color = colors.ink),
                                cursorBrush = SolidColor(colors.blue),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                        IconButton(
                            onClick = {
                                threadParts.value = threadParts.value.filterIndexed { i, _ -> i != index }
                            },
                            modifier = Modifier.size(36.dp),
                        ) {
                            Icon(Icons.Filled.Delete, "Remove reply from thread", tint = colors.muted, modifier = Modifier.size(16.dp))
                        }
                    }
                }
            }

            // ── Footer ───────────────────────────────────────────────────
            HorizontalDivider(color = colors.border)
            Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp)) {
                // Reply permission (local-only, like web).
                Box {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .clickable { showPermissionMenu = true }
                            .padding(vertical = 4.dp),
                    ) {
                        Icon(Icons.Filled.Public, null, tint = colors.blue, modifier = Modifier.size(16.dp))
                        Text(replyPermission, style = LokipsType.sans(13, FontWeight.Medium), color = colors.blue)
                    }
                    DropdownMenu(expanded = showPermissionMenu, onDismissRequest = { showPermissionMenu = false }) {
                        listOf(
                            "Everyone can reply",
                            "People you follow can reply",
                            "Only people you mention can reply",
                        ).forEach { option ->
                            DropdownMenuItem(
                                text = { Text(option, style = LokipsType.sans(14), color = colors.ink) },
                                leadingIcon = { Icon(Icons.Filled.Public, null, tint = colors.ink, modifier = Modifier.size(18.dp)) },
                                onClick = { replyPermission = option; showPermissionMenu = false },
                            )
                        }
                    }
                }

                Row(
                    Modifier.fillMaxWidth().padding(top = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    // Shared toolbar: image · video · code · emoji.
                    ReplyToolbar(draft = draft, attach = attach, onEmoji = { replyContent += it })
                    // Add another reply to this thread (the "+").
                    val canAddPart = threadParts.value.size < MAX_THREAD_PARTS &&
                        (if (threadParts.value.isEmpty()) replyContent.isNotBlank() else threadParts.value.last().isNotBlank())
                    ReplyToolbarIcon(Icons.Outlined.Add, "Add another reply to this thread", enabled = canAddPart) {
                        threadParts.value = threadParts.value + ""
                    }
                    ReplyToolbarIcon(Icons.Outlined.BarChart, "Add poll") { showPoll = !showPoll }
                    ReplyToolbarIcon(Icons.Outlined.CalendarMonth, "Schedule reply") { showSchedule = !showSchedule }
                    ReplyToolbarIcon(Icons.Outlined.LocationOn, "Add location") { showLocation = !showLocation }

                    Spacer(Modifier.weight(1f))

                    if (replyContent.isNotEmpty()) {
                        CharCountRing(count = replyContent.length, limit = CHARACTER_LIMIT)
                        Spacer(Modifier.width(10.dp))
                    }
                    Text(
                        when {
                            scheduleConfirmed && scheduledDate.isNotBlank() -> "Schedule"
                            threadParts.value.any { it.isNotBlank() } -> "Reply All"
                            else -> "Reply"
                        },
                        style = LokipsType.sans(14, FontWeight.Bold),
                        color = colors.onBrand,
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .background(if (canSubmit) colors.blue else colors.blueDisabled)
                            .clickable(enabled = canSubmit) { submit() }
                            .padding(horizontal = 20.dp, vertical = 8.dp),
                    )
                }
            }
        }

        // Location / schedule pickers float over the footer, like web's popups.
        if (showLocation) {
            LocationPickerDialog(
                onSelect = { selectedLocation = it; showLocation = false },
                onDismiss = { showLocation = false },
            )
        }
        if (showSchedule) {
            SchedulePickerDialog(
                date = scheduledDate,
                time = scheduledTime,
                onDate = { scheduledDate = it },
                onTime = { scheduledTime = it },
                onConfirm = { scheduleConfirmed = true; showSchedule = false },
                onDismiss = { showSchedule = false },
            )
        }
    }
}

/**
 * Makes the [Dialog] window a real full-screen, edge-to-edge window on every
 * API level, so the composer's own inset padding is what positions it — the
 * recipe material3's ModalBottomSheet uses for its dialog.
 *
 * Why this is needed: Compose's Dialog only gets a non-floating window below
 * API 31. From 31 on it is a floating window the system insets by the status
 * and navigation bars, so `systemBarsPadding()` inside it sees zero and the
 * keyboard is handled by the platform's adjustUnspecified heuristics (pan vs
 * resize) on top of imePadding(). Worse, on Android 15+ `screenHeightDp`
 * (what Compose sizes the content to when usePlatformDefaultWidth = false)
 * INCLUDES the bars, so the content became taller than the inset window and
 * the footer's bottom rows were clipped under the window edge — the "reply
 * permission row sitting on the home indicator, toolbar cut off" bug.
 *
 *  - MATCH_PARENT + fitInsetsTypes = 0: the window covers the display and
 *    lays out under the bars, so real insets are dispatched to Compose.
 *  - SOFT_INPUT_ADJUST_NOTHING (30+): the IME is an inset for imePadding /
 *    safeDrawing to consume, not a window resize/pan by the framework.
 *    Below 30 Compose already sets ADJUST_RESIZE, which is what AndroidX
 *    needs to synthesise IME insets there — left alone.
 *  - Transparent bars + light/dark icon appearance: parity with the
 *    Activity's enableEdgeToEdge(), so the composer looks like a screen,
 *    not a sheet with black strips.
 */
@Composable
internal fun FullScreenDialogWindow(lightBars: Boolean) {
    val view = LocalView.current
    val window = (view.parent as? DialogWindowProvider)?.window ?: return
    DisposableEffect(window, lightBars) {
        window.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT)
        window.attributes = window.attributes.apply {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) fitInsetsTypes = 0
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            @Suppress("DEPRECATION")
            window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING)
        }
        // Deprecated (and always transparent) from API 35; still what draws the
        // bars on 24-34, where the platform dialog theme paints them black.
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS)
        @Suppress("DEPRECATION")
        window.statusBarColor = android.graphics.Color.TRANSPARENT
        @Suppress("DEPRECATION")
        window.navigationBarColor = android.graphics.Color.TRANSPARENT
        WindowCompat.getInsetsController(window, view).apply {
            isAppearanceLightStatusBars = lightBars
            isAppearanceLightNavigationBars = lightBars
        }
        onDispose { }
    }
}

/**
 * Wires the modal's attach buttons to the system picker + the upload pipeline,
 * so a reply written here carries the same media a post can. Null when there's
 * no ViewModel (preview rendering) — the toolbar then simply does nothing.
 */
@Composable
private fun rememberReplyAttach(actionsVm: PostCardActionsViewModel?): ReplyAttachController? {
    if (actionsVm == null) return null

    var pendingImage by remember { mutableStateOf<Pair<() -> Unit, (String?, String?) -> Unit>?>(null) }
    var pendingVideo by remember { mutableStateOf<Pair<() -> Unit, (String?, String?) -> Unit>?>(null) }

    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        val cbs = pendingImage ?: return@rememberLauncherForActivityResult
        pendingImage = null
        if (uri == null) return@rememberLauncherForActivityResult
        cbs.first()
        actionsVm.uploadReplyImage(uri) { url, err -> cbs.second(url, err) }
    }
    val videoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        val cbs = pendingVideo ?: return@rememberLauncherForActivityResult
        pendingVideo = null
        if (uri == null) return@rememberLauncherForActivityResult
        cbs.first()
        actionsVm.uploadReplyVideo(uri) { url, err -> cbs.second(url, err) }
    }

    return remember(actionsVm) {
        ReplyAttachController(
            onPickImage = { onPicked, onDone ->
                pendingImage = onPicked to onDone
                imagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            },
            onPickVideo = { onPicked, onDone ->
                pendingVideo = onPicked to onDone
                videoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly))
            },
        )
    }
}

/** X's character ring: fills as you type, amber at 80%, red past the limit. */
@Composable
private fun CharCountRing(count: Int, limit: Int) {
    val colors = LokipsTheme.colors
    val fraction = count.toFloat() / limit
    val ringColor = when {
        fraction >= 1f -> colors.error
        fraction >= 0.8f -> Color(0xFFEAB308)
        else -> colors.blue
    }
    val remaining = limit - count
    Box(contentAlignment = Alignment.Center) {
        Canvas(Modifier.size(28.dp)) {
            val stroke = Stroke(width = 3.dp.toPx(), cap = StrokeCap.Round)
            val inset = stroke.width / 2
            drawArc(
                color = ringColor.copy(alpha = 0.2f),
                startAngle = -90f,
                sweepAngle = 360f,
                useCenter = false,
                style = stroke,
                topLeft = Offset(inset, inset),
                size = androidx.compose.ui.geometry.Size(size.width - stroke.width, size.height - stroke.width),
            )
            drawArc(
                color = ringColor,
                startAngle = -90f,
                sweepAngle = 360f * fraction.coerceAtMost(1f),
                useCenter = false,
                style = stroke,
                topLeft = Offset(inset, inset),
                size = androidx.compose.ui.geometry.Size(size.width - stroke.width, size.height - stroke.width),
            )
        }
        if (fraction >= 0.8f) {
            Text(
                "$remaining",
                style = LokipsType.sans(9, FontWeight.SemiBold),
                color = if (remaining < 0) colors.error else Color(0xFFCA8A04),
            )
        }
    }
}

/** Web's inline poll editor: 2–4 options, duration, "Remove poll". */
@Composable
private fun PollEditor(
    options: List<String>,
    duration: Int,
    onOption: (Int, String) -> Unit,
    onAddOption: () -> Unit,
    onRemoveOption: (Int) -> Unit,
    onDuration: (Int) -> Unit,
    onRemovePoll: () -> Unit,
) {
    val colors = LokipsTheme.colors
    var showDuration by remember { mutableStateOf(false) }
    Column(
        Modifier
            .fillMaxWidth()
            .padding(top = 12.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(colors.hover)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        options.forEachIndexed { index, option ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(
                    Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(8.dp))
                        .background(colors.background)
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                ) {
                    if (option.isEmpty()) {
                        Text("Option ${index + 1}", style = LokipsType.sans(13), color = colors.muted)
                    }
                    BasicTextField(
                        value = option,
                        onValueChange = { onOption(index, it) },
                        textStyle = TextStyle(fontFamily = InterFamily, fontSize = 13.sp, color = colors.ink),
                        cursorBrush = SolidColor(colors.blue),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                if (options.size > 2) {
                    IconButton(onClick = { onRemoveOption(index) }, modifier = Modifier.size(28.dp)) {
                        Icon(Icons.Filled.Close, "Remove option", tint = colors.muted, modifier = Modifier.size(14.dp))
                    }
                }
            }
        }
        if (options.size < 4) {
            Text(
                "+ Add option",
                style = LokipsType.sans(13, FontWeight.Medium),
                color = colors.blue,
                modifier = Modifier.clip(RoundedCornerShape(6.dp)).clickable { onAddOption() }.padding(4.dp),
            )
        }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Box {
                Text(
                    "$duration ${if (duration == 1) "day" else "days"} ▾",
                    style = LokipsType.sans(13, FontWeight.Medium),
                    color = colors.ink,
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .background(colors.background)
                        .clickable { showDuration = true }
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                )
                DropdownMenu(expanded = showDuration, onDismissRequest = { showDuration = false }) {
                    listOf(1, 3, 5, 7).forEach { d ->
                        DropdownMenuItem(
                            text = { Text("$d ${if (d == 1) "day" else "days"}", style = LokipsType.sans(13), color = colors.ink) },
                            onClick = { onDuration(d); showDuration = false },
                        )
                    }
                }
            }
            Spacer(Modifier.weight(1f))
            Text(
                "Remove poll",
                style = LokipsType.sans(13, FontWeight.Medium),
                color = colors.error,
                modifier = Modifier.clip(RoundedCornerShape(6.dp)).clickable { onRemovePoll() }.padding(4.dp),
            )
        }
    }
}

/** A removable "Scheduled for…" / location chip under the composer. */
@Composable
private fun DismissableChip(text: String, onClear: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .padding(top = 12.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(colors.hover)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text, style = LokipsType.sans(13), color = colors.ink, modifier = Modifier.weight(1f))
        IconButton(onClick = onClear, modifier = Modifier.size(24.dp)) {
            Icon(Icons.Filled.Close, "Remove", tint = colors.muted, modifier = Modifier.size(14.dp))
        }
    }
}

/** Same mock city list web filters over — placeholder until a places API exists. */
private val MOCK_LOCATIONS = listOf(
    "New York, NY, USA",
    "Los Angeles, CA, USA",
    "Chicago, IL, USA",
    "Mumbai, Maharashtra, India",
    "Delhi, India",
)

@Composable
private fun LocationPickerDialog(onSelect: (String) -> Unit, onDismiss: () -> Unit) {
    val colors = LokipsTheme.colors
    var query by remember { mutableStateOf("") }
    Dialog(onDismissRequest = onDismiss) {
        Column(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(colors.background)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Add location", style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink, modifier = Modifier.weight(1f))
                IconButton(onClick = onDismiss, modifier = Modifier.size(28.dp)) {
                    Icon(Icons.Filled.Close, "Close", tint = colors.ink, modifier = Modifier.size(18.dp))
                }
            }
            Box(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(colors.hover)
                    .padding(horizontal = 12.dp, vertical = 10.dp),
            ) {
                if (query.isEmpty()) {
                    Text("Search locations…", style = LokipsType.sans(14), color = colors.muted)
                }
                BasicTextField(
                    value = query,
                    onValueChange = { query = it },
                    textStyle = TextStyle(fontFamily = InterFamily, fontSize = 14.sp, color = colors.ink),
                    cursorBrush = SolidColor(colors.blue),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            MOCK_LOCATIONS.filter { it.contains(query, ignoreCase = true) }.forEach { location ->
                Text(
                    location,
                    style = LokipsType.sans(14),
                    color = colors.ink,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(8.dp))
                        .clickable { onSelect(location) }
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                )
            }
        }
    }
}

@Composable
private fun SchedulePickerDialog(
    date: String,
    time: String,
    onDate: (String) -> Unit,
    onTime: (String) -> Unit,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Dialog(onDismissRequest = onDismiss) {
        Column(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(colors.background)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Schedule reply", style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink, modifier = Modifier.weight(1f))
                IconButton(onClick = onDismiss, modifier = Modifier.size(28.dp)) {
                    Icon(Icons.Filled.Close, "Close", tint = colors.ink, modifier = Modifier.size(18.dp))
                }
            }
            ScheduleField(label = "Date", value = date, placeholder = "YYYY-MM-DD", onChange = onDate)
            ScheduleField(label = "Time", value = time, placeholder = "HH:MM", onChange = onTime)
            val canConfirm = date.isNotBlank() && time.isNotBlank()
            Text(
                "Confirm",
                style = LokipsType.sans(14, FontWeight.Bold),
                color = colors.onBrand,
                textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(50))
                    .background(if (canConfirm) colors.blue else colors.blueDisabled)
                    .clickable(enabled = canConfirm) { onConfirm() }
                    .padding(vertical = 10.dp),
            )
        }
    }
}

@Composable
private fun ScheduleField(label: String, value: String, placeholder: String, onChange: (String) -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(label, style = LokipsType.sans(13), color = colors.muted)
        Box(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(10.dp))
                .background(colors.hover)
                .padding(horizontal = 12.dp, vertical = 10.dp),
        ) {
            if (value.isEmpty()) {
                Text(placeholder, style = LokipsType.sans(14), color = colors.muted)
            }
            BasicTextField(
                value = value,
                onValueChange = onChange,
                textStyle = TextStyle(fontFamily = InterFamily, fontSize = 14.sp, color = colors.ink),
                cursorBrush = SolidColor(colors.blue),
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}
