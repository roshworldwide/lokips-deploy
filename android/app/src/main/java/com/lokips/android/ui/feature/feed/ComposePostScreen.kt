package com.lokips.android.ui.feature.feed

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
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
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Code
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Mood
import androidx.compose.material.icons.outlined.Poll
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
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

private val COMMON_EMOJIS = listOf("😀","😂","🥰","😎","🤔","👍","🙏","🔥","🎉","❤️","💯","🚀","✨","👀","😅","🤯","💪","🙌","👏","😍")

/** Compose a post — port of iOS `ComposePostView`. Presented full-screen. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ComposePostScreen(
    onClose: () -> Unit,
    clubId: String? = null,
    viewModel: ComposePostViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val currentUser = LocalCurrentUser.current
    val ui by viewModel.ui.collectAsStateWithLifecycle()
    var showCode by remember { mutableStateOf(false) }
    var showEmoji by remember { mutableStateOf(false) }
    var showReplyMenu by remember { mutableStateOf(false) }

    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        uri?.let { viewModel.pickImage(it) }
    }
    val videoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        uri?.let { viewModel.pickVideo(it) }
    }

    val canSubmit = ui.text.length <= viewModel.charLimit &&
        (ui.text.trim().isNotEmpty() || ui.uploadedImageUrl != null || ui.uploadedVideoUrl != null) &&
        !ui.uploading && !ui.isSubmitting

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = {},
            navigationIcon = {
                IconButton(onClick = onClose) { Icon(Icons.Filled.Close, "Close", tint = colors.ink) }
            },
            actions = {
                Box(
                    modifier = Modifier
                        .padding(end = 12.dp)
                        .clip(RoundedCornerShape(50))
                        .background(if (canSubmit) colors.blue else colors.blueDisabled)
                        .clickable(enabled = canSubmit) { viewModel.submit(clubId = clubId, onDone = onClose) }
                        .padding(horizontal = 18.dp, vertical = 7.dp),
                ) {
                    if (ui.isSubmitting) {
                        CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                    } else {
                        Text("Post", style = LokipsType.sans(15, FontWeight.Bold), color = Color.White)
                    }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )

        Column(
            modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                UserAvatar(currentUser?.name ?: "?", currentUser?.avatar, size = 40.dp)
                Box(Modifier.weight(1f)) {
                    if (ui.text.isEmpty()) {
                        Text("What's happening?", style = LokipsType.sans(17), color = colors.muted)
                    }
                    BasicTextField(
                        value = ui.text,
                        onValueChange = viewModel::setText,
                        textStyle = TextStyle(fontFamily = InterFamily, fontSize = 17.sp, color = colors.ink),
                        cursorBrush = SolidColor(colors.blue),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 120.dp),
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
                            .clickable { viewModel.removeImage() }
                            .padding(6.dp),
                    ) {
                        Icon(Icons.Filled.Close, "Remove", tint = Color.White, modifier = Modifier.size(14.dp))
                    }
                }
            }

            ui.error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }

            HorizontalDivider(color = colors.border)

            // Toolbar
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                ToolbarIcon(Icons.Outlined.Image) {
                    imagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                }
                ToolbarIcon(if (ui.uploadedVideoUrl != null) Icons.Filled.Videocam else Icons.Outlined.Videocam) {
                    videoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly))
                }
                ToolbarIcon(Icons.Outlined.Poll) { toast.show("Polls coming soon") }
                Box {
                    ToolbarIcon(Icons.Outlined.Mood) { showEmoji = true }
                    DropdownMenu(expanded = showEmoji, onDismissRequest = { showEmoji = false }) {
                        COMMON_EMOJIS.chunked(5).forEach { row ->
                            Row {
                                row.forEach { e ->
                                    Text(
                                        e,
                                        fontSize = 22.sp,
                                        modifier = Modifier.clickable { viewModel.appendText(e) }.padding(8.dp),
                                    )
                                }
                            }
                        }
                    }
                }
                ToolbarIcon(Icons.Outlined.CalendarMonth) { toast.show("Scheduling coming soon") }
                ToolbarIcon(Icons.Outlined.LocationOn) { toast.show("Location coming soon") }
                ToolbarIcon(Icons.Outlined.Code) { showCode = true }
            }

            Row(verticalAlignment = Alignment.CenterVertically) {
                Box {
                    Row(
                        modifier = Modifier.clickable { showReplyMenu = true },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(Icons.Outlined.Public, null, tint = colors.blue, modifier = Modifier.size(15.dp))
                        Text(replyPermissionLabel(ui.replyPermission), style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.blue)
                    }
                    DropdownMenu(expanded = showReplyMenu, onDismissRequest = { showReplyMenu = false }) {
                        ReplyPermission.entries.forEach { p ->
                            DropdownMenuItem(
                                text = { Text(replyPermissionLabel(p), color = colors.ink) },
                                onClick = { viewModel.setReplyPermission(p); showReplyMenu = false },
                            )
                        }
                    }
                }
                Box(Modifier.weight(1f))
                Text(
                    "${ui.text.length}/${viewModel.charLimit}",
                    style = LokipsType.sans(13),
                    color = if (ui.text.length > viewModel.charLimit) colors.error else colors.muted,
                )
            }
        }
    }

    if (showCode) {
        CodeEditorDialog(
            onDismiss = { showCode = false },
            onAdd = { lang, code -> viewModel.appendText("\n```$lang\n$code\n```\n"); showCode = false },
        )
    }
}

@Composable
private fun ToolbarIcon(icon: ImageVector, onClick: () -> Unit) {
    Icon(icon, null, tint = LokipsTheme.colors.blue, modifier = Modifier.size(18.dp).clickable { onClick() })
}

private fun replyPermissionLabel(permission: ReplyPermission): String = when (permission) {
    ReplyPermission.EVERYONE -> "Everyone"
    ReplyPermission.FOLLOWING -> "Following"
    ReplyPermission.MENTIONED -> "Mentioned"
    ReplyPermission.VERIFIED -> "Verified"
}
