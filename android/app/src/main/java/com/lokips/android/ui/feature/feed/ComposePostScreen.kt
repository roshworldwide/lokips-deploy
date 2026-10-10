package com.lokips.android.ui.feature.feed

import com.lokips.android.ui.components.iconClickable
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.PlayCircle
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Code
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Mood
import androidx.compose.material.icons.outlined.Poll
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import java.text.DateFormat
import java.util.Date

// Shared with the reply composers in PostDetailScreen (same package).
internal val COMMON_EMOJIS = listOf("😀","😂","🥰","😎","🤔","👍","🙏","🔥","🎉","❤️","💯","🚀","✨","👀","😅","🤯","💪","🙌","👏","😍")

/** "MMM d, yyyy, h:mm a" in the device locale/zone — used by chip + toast. */
internal fun formatScheduledAt(millis: Long): String =
    DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(millis))

/** Compose a post — port of iOS `ComposePostView`. Presented full-screen. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ComposePostScreen(
    onClose: () -> Unit,
    clubId: String? = null,
    viewModel: ComposePostViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsStateWithLifecycle()
    val toast = LocalToastController.current

    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        uri?.let { viewModel.pickImage(it) }
    }
    val videoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        uri?.let { viewModel.pickVideo(it) }
    }

    ComposePostContent(
        ui = ui,
        charLimit = viewModel.charLimit,
        onClose = onClose,
        onSubmit = {
            viewModel.submit(clubId = clubId) { scheduledAt ->
                if (scheduledAt != null) {
                    toast.show("Scheduled for ${formatScheduledAt(scheduledAt)}")
                }
                onClose()
            }
        },
        onSetText = viewModel::setText,
        onAppendText = viewModel::appendText,
        onSetReplyPermission = viewModel::setReplyPermission,
        onRemoveImage = viewModel::removeImage,
        onRemoveVideo = viewModel::removeVideo,
        onAddThreadPost = viewModel::addThreadPost,
        onRemoveThreadPost = viewModel::removeThreadPost,
        onUpdateThreadPost = viewModel::updateThreadPost,
        onSetScheduledAt = viewModel::setScheduledAt,
        onClearSchedule = viewModel::clearSchedule,
        onSetLocation = viewModel::setLocation,
        onClearLocation = viewModel::clearLocation,
        onTogglePoll = viewModel::togglePoll,
        onAddPollOption = viewModel::addPollOption,
        onRemovePollOption = viewModel::removePollOption,
        onUpdatePollOption = viewModel::updatePollOption,
        onRemovePoll = viewModel::removePoll,
        onPickImage = {
            imagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
        },
        onPickVideo = {
            videoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly))
        },
    )
}

/** Stateless body of [ComposePostScreen] — composer, toolbar, reply-audience + dialogs. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ComposePostContent(
    ui: ComposePostViewModel.UiState,
    charLimit: Int,
    onClose: () -> Unit,
    onSubmit: () -> Unit,
    onSetText: (String) -> Unit,
    onAppendText: (String) -> Unit,
    onSetReplyPermission: (ReplyPermission) -> Unit,
    onRemoveImage: () -> Unit,
    onRemoveVideo: () -> Unit,
    onAddThreadPost: () -> Unit,
    onRemoveThreadPost: (Int) -> Unit,
    onUpdateThreadPost: (Int, String) -> Unit,
    onSetScheduledAt: (Long?) -> Unit,
    onClearSchedule: () -> Unit,
    onSetLocation: (String?) -> Unit,
    onClearLocation: () -> Unit,
    onTogglePoll: () -> Unit,
    onAddPollOption: () -> Unit,
    onRemovePollOption: (Int) -> Unit,
    onUpdatePollOption: (Int, String) -> Unit,
    onRemovePoll: () -> Unit,
    onPickImage: () -> Unit,
    onPickVideo: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val currentUser = LocalCurrentUser.current
    var showCode by remember { mutableStateOf(false) }
    var showEmoji by remember { mutableStateOf(false) }
    var showReplyMenu by remember { mutableStateOf(false) }
    var showSchedule by remember { mutableStateOf(false) }
    var showLocation by remember { mutableStateOf(false) }

    val canSubmit = ui.text.length <= charLimit &&
        (ui.text.trim().isNotEmpty() || ui.uploadedImageUrl != null || ui.uploadedVideoUrl != null) &&
        !ui.uploading && !ui.isSubmitting

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = {},
            navigationIcon = {
                IconButton(onClick = onClose) { Icon(Icons.Filled.Close, "Close", tint = colors.ink) }
            },
            actions = {
                Text(
                    "Cancel",
                    style = LokipsType.sans(14, FontWeight.SemiBold),
                    color = colors.ink,
                    modifier = Modifier
                        .clip(RoundedCornerShape(50))
                        .clickable(enabled = !ui.isSubmitting) { onClose() }
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                )
                Box(
                    modifier = Modifier
                        .padding(end = 12.dp)
                        .clip(RoundedCornerShape(50))
                        .background(if (canSubmit) colors.blue else colors.blueDisabled)
                        .clickable(enabled = canSubmit) { onSubmit() }
                        .padding(horizontal = 16.dp, vertical = 6.dp),
                ) {
                    if (ui.isSubmitting) {
                        CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                    } else {
                        Text(
                            if (ui.threadPosts.isNotEmpty()) "Post All" else "Post",
                            style = LokipsType.sans(14, FontWeight.SemiBold),
                            color = Color.White,
                        )
                    }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )

        Column(
            modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                UserAvatar(currentUser?.name ?: "?", currentUser?.avatar, size = 48.dp)
                Box(Modifier.weight(1f)) {
                    if (ui.text.isEmpty()) {
                        Text("What's going on?", style = LokipsType.sans(18), color = colors.muted)
                    }
                    BasicTextField(
                        value = ui.text,
                        onValueChange = onSetText,
                        textStyle = TextStyle(fontFamily = InterFamily, fontSize = 18.sp, color = colors.ink),
                        cursorBrush = SolidColor(colors.blue),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 120.dp),
                    )
                }
            }

            // Thread posts — chained "add another post" rows.
            ui.threadPosts.forEachIndexed { index, tp ->
                HorizontalDivider(color = colors.border.copy(alpha = 0.5f))
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    UserAvatar(currentUser?.name ?: "?", currentUser?.avatar, size = 48.dp)
                    Box(Modifier.weight(1f)) {
                        if (tp.content.isEmpty()) {
                            Text("Post ${index + 2} of thread...", style = LokipsType.sans(18), color = colors.muted)
                        }
                        BasicTextField(
                            value = tp.content,
                            onValueChange = { onUpdateThreadPost(index, it) },
                            textStyle = TextStyle(fontFamily = InterFamily, fontSize = 18.sp, color = colors.ink),
                            cursorBrush = SolidColor(colors.blue),
                            modifier = Modifier.fillMaxWidth().heightIn(min = 80.dp),
                        )
                    }
                    Icon(
                        Icons.Filled.Close,
                        "Remove thread post",
                        tint = colors.muted,
                        modifier = Modifier.size(16.dp).iconClickable { onRemoveThreadPost(index) },
                    )
                }
            }

            if (ui.attachedImageUri != null) {
                Box {
                    AsyncImage(
                        model = ui.attachedImageUri,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxWidth().heightIn(max = 240.dp).clip(RoundedCornerShape(12.dp)),
                    )
                    if (ui.uploading) {
                        Box(Modifier.size(240.dp).background(Color.Black.copy(alpha = 0.4f)), Alignment.Center) {
                            CircularProgressIndicator(color = Color.White)
                        }
                    }
                    Box(
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .padding(8.dp)
                            .clip(RoundedCornerShape(50))
                            .background(Color.Black.copy(alpha = 0.6f))
                            .clickable { onRemoveImage() }
                            .padding(6.dp),
                    ) {
                        Icon(Icons.Filled.Close, "Remove", tint = Color.White, modifier = Modifier.size(14.dp))
                    }
                }
            }

            if (ui.attachedVideoUri != null) {
                Box {
                    AsyncImage(
                        model = ui.attachedVideoUri,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxWidth().heightIn(max = 240.dp).clip(RoundedCornerShape(12.dp)),
                    )
                    // Play glyph marks it as a video (the frame above is a still preview).
                    Box(Modifier.fillMaxWidth().heightIn(max = 240.dp), Alignment.Center) {
                        if (ui.uploading) {
                            Box(Modifier.fillMaxWidth().heightIn(max = 240.dp).background(Color.Black.copy(alpha = 0.4f)), Alignment.Center) {
                                CircularProgressIndicator(color = Color.White)
                            }
                        } else {
                            Icon(Icons.Filled.PlayCircle, "Video", tint = Color.White.copy(alpha = 0.9f), modifier = Modifier.size(48.dp))
                        }
                    }
                    Box(
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .padding(8.dp)
                            .clip(RoundedCornerShape(50))
                            .background(Color.Black.copy(alpha = 0.6f))
                            .clickable { onRemoveVideo() }
                            .padding(6.dp),
                    ) {
                        Icon(Icons.Filled.Close, "Remove", tint = Color.White, modifier = Modifier.size(14.dp))
                    }
                }
            }

            ui.error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }

            HorizontalDivider(color = colors.border)

            // Toolbar
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                ToolbarIcon(Icons.Outlined.Image) { onPickImage() }
                ToolbarIcon(if (ui.uploadedVideoUrl != null) Icons.Filled.Videocam else Icons.Outlined.Videocam) {
                    onPickVideo()
                }
                ToolbarIcon(Icons.Outlined.Poll) { onTogglePoll() }
                ToolbarIcon(Icons.Filled.Add) { onAddThreadPost() }
                Box {
                    ToolbarIcon(Icons.Outlined.Mood) { showEmoji = true }
                    DropdownMenu(expanded = showEmoji, onDismissRequest = { showEmoji = false }) {
                        COMMON_EMOJIS.chunked(5).forEach { row ->
                            Row {
                                row.forEach { e ->
                                    Text(
                                        e,
                                        fontSize = 22.sp,
                                        modifier = Modifier.clickable { onAppendText(e) }.padding(8.dp),
                                    )
                                }
                            }
                        }
                    }
                }
                ToolbarIcon(if (ui.scheduledAt != null) Icons.Filled.CalendarMonth else Icons.Outlined.CalendarMonth) { showSchedule = true }
                ToolbarIcon(if (ui.location != null) Icons.Filled.LocationOn else Icons.Outlined.LocationOn) { showLocation = true }
                ToolbarIcon(Icons.Outlined.Code) { showCode = true }
            }

            if (ui.pollOptions.isNotEmpty()) {
                PollEditor(
                    options = ui.pollOptions,
                    onUpdateOption = onUpdatePollOption,
                    onRemoveOption = onRemovePollOption,
                    onAddOption = onAddPollOption,
                    onRemovePoll = onRemovePoll,
                )
            }

            // Scheduled / location chips
            if (ui.scheduledAt != null) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(Icons.Outlined.CalendarMonth, null, tint = colors.blue, modifier = Modifier.size(14.dp))
                    Text(
                        "Scheduled for ${formatScheduledAt(ui.scheduledAt!!)}",
                        style = LokipsType.sans(14),
                        color = colors.blue,
                    )
                    Box(Modifier.weight(1f))
                    Icon(
                        Icons.Filled.Close, "Remove schedule", tint = colors.blue,
                        modifier = Modifier.size(14.dp).iconClickable { onClearSchedule() },
                    )
                }
            }
            if (ui.location != null) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(Icons.Outlined.LocationOn, null, tint = colors.blue, modifier = Modifier.size(14.dp))
                    Text(ui.location!!, style = LokipsType.sans(14), color = colors.blue)
                    Box(Modifier.weight(1f))
                    Icon(
                        Icons.Filled.Close, "Remove location", tint = colors.blue,
                        modifier = Modifier.size(14.dp).iconClickable { onClearLocation() },
                    )
                }
            }

            Row(verticalAlignment = Alignment.CenterVertically) {
                Box {
                    Row(
                        modifier = Modifier.clickable { showReplyMenu = true },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(Icons.Outlined.Public, null, tint = colors.blue, modifier = Modifier.size(16.dp))
                        Text(replyPermissionTriggerLabel(ui.replyPermission), style = LokipsType.sans(14, FontWeight.Medium), color = colors.blue)
                    }
                    DropdownMenu(expanded = showReplyMenu, onDismissRequest = { showReplyMenu = false }) {
                        ReplyPermission.entries.forEach { p ->
                            DropdownMenuItem(
                                text = {
                                    Column {
                                        Text(replyPermissionOptionTitle(p), style = LokipsType.sans(14, FontWeight.Medium), color = colors.ink)
                                        Text(replyPermissionOptionDesc(p), style = LokipsType.sans(12), color = colors.muted)
                                    }
                                },
                                leadingIcon = { Icon(Icons.Outlined.Public, null, tint = colors.blue, modifier = Modifier.size(20.dp)) },
                                onClick = { onSetReplyPermission(p); showReplyMenu = false },
                            )
                        }
                    }
                }
                Box(Modifier.weight(1f))
                Text(
                    "${ui.text.length}/$charLimit",
                    style = LokipsType.sans(13),
                    color = if (ui.text.length > charLimit) colors.error else colors.muted,
                )
            }
        }
    }

    if (showCode) {
        CodeEditorDialog(
            onDismiss = { showCode = false },
            onAdd = { lang, code -> onAppendText("\n```$lang\n$code\n```\n"); showCode = false },
        )
    }

    if (showSchedule) {
        SchedulePostDialog(
            initialMillis = ui.scheduledAt,
            onDismiss = { showSchedule = false },
            onConfirm = { millis -> onSetScheduledAt(millis); showSchedule = false },
        )
    }

    if (showLocation) {
        var loc by remember { mutableStateOf(ui.location.orEmpty()) }
        AlertDialog(
            onDismissRequest = { showLocation = false },
            title = { Text("Add location", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            text = {
                OutlinedTextField(
                    value = loc,
                    onValueChange = { loc = it },
                    placeholder = { Text("Where are you?", color = colors.muted) },
                    singleLine = true,
                )
            },
            confirmButton = {
                TextButton(onClick = { onSetLocation(loc); showLocation = false }) { Text("Add", color = colors.blue) }
            },
            dismissButton = {
                TextButton(onClick = { showLocation = false }) { Text("Cancel", color = colors.muted) }
            },
        )
    }
}

@Composable
private fun ToolbarIcon(icon: ImageVector, onClick: () -> Unit) {
    Icon(
        icon,
        null,
        tint = LokipsTheme.colors.blue,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .iconClickable { onClick() }
            .padding(8.dp)
            .size(20.dp),
    )
}

/** Poll draft editor in the composer — 2-4 option fields, port of iOS's inline poll block. */
@Composable
private fun PollEditor(
    options: List<String>,
    onUpdateOption: (Int, String) -> Unit,
    onRemoveOption: (Int) -> Unit,
    onAddOption: () -> Unit,
    onRemovePoll: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(colors.surface, RoundedCornerShape(12.dp))
            .border(1.dp, colors.border, RoundedCornerShape(12.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        options.forEachIndexed { index, value ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = value,
                    onValueChange = { onUpdateOption(index, it) },
                    placeholder = { Text("Option ${index + 1}", color = colors.muted) },
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                )
                if (options.size > 2) {
                    Icon(
                        Icons.Filled.Close,
                        "Remove option ${index + 1}",
                        tint = colors.muted,
                        modifier = Modifier.size(18.dp).iconClickable { onRemoveOption(index) },
                    )
                }
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (options.size < 4) {
                Text(
                    "+ Add option",
                    style = LokipsType.sans(13, FontWeight.SemiBold),
                    color = colors.blue,
                    modifier = Modifier.clickable { onAddOption() },
                )
            }
            Box(Modifier.weight(1f))
            Text(
                "Remove poll",
                style = LokipsType.sans(13),
                color = colors.muted,
                modifier = Modifier.clickable { onRemovePoll() },
            )
        }
    }
}

private fun replyPermissionTriggerLabel(permission: ReplyPermission): String = when (permission) {
    ReplyPermission.EVERYONE -> "Everyone can reply"
    ReplyPermission.FOLLOWING -> "People you follow"
    ReplyPermission.MENTIONED -> "Only people you mention"
    ReplyPermission.VERIFIED -> "Verified accounts only"
}

private fun replyPermissionOptionTitle(permission: ReplyPermission): String = when (permission) {
    ReplyPermission.EVERYONE -> "Everyone"
    ReplyPermission.FOLLOWING -> "People you follow"
    ReplyPermission.MENTIONED -> "Only people you mention"
    ReplyPermission.VERIFIED -> "Verified accounts only"
}

private fun replyPermissionOptionDesc(permission: ReplyPermission): String = when (permission) {
    ReplyPermission.EVERYONE -> "Anyone can reply"
    ReplyPermission.FOLLOWING -> "Only people you follow"
    ReplyPermission.MENTIONED -> "Only mentioned users"
    ReplyPermission.VERIFIED -> "Only verified users"
}
