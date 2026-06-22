package com.lokips.android.ui.feature.tools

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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.Tool
import com.lokips.android.data.repository.ToolRepository
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Sheet to send a collaboration request to a tool owner — port of iOS
 * `CollaborationRequestView` (a Form sheet with Cancel / Send). Presented from
 * [ToolDetailScreen]; a full-screen [Dialog] mirrors the iOS sheet.
 */
@Composable
fun CollaborationRequestScreen(
    tool: Tool,
    onDismiss: () -> Unit,
    onSent: () -> Unit,
    vm: CollaborationRequestViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    var message by remember { mutableStateOf("") }
    var isSubmitting by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(Modifier.fillMaxSize().background(colors.background)) {
            SheetBar(
                title = "Collaborate",
                actionLabel = "Send",
                actionEnabled = !isSubmitting,
                isLoading = isSubmitting,
                onCancel = onDismiss,
                onAction = {
                    isSubmitting = true
                    error = null
                    vm.submit(
                        toolId = tool.id,
                        message = message.trim().takeIf { it.isNotEmpty() },
                        onSuccess = { isSubmitting = false; onSent() },
                        onError = { isSubmitting = false; error = it },
                    )
                },
            )

            Column(
                modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                // Tool summary
                Column(
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(colors.surface)
                        .border(1.dp, colors.border, RoundedCornerShape(12.dp)).padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(tool.name, style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink)
                    if (tool.tagline.isNotEmpty()) {
                        Text(tool.tagline, fontSize = 14.sp, fontFamily = InterFamily, color = colors.muted)
                    }
                }

                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("YOUR MESSAGE", style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
                    SheetTextArea(
                        value = message,
                        onValueChange = { message = it },
                        placeholder = "Why you'd be a great collaborator (optional)",
                    )
                }

                error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }
            }
        }
    }
}

/**
 * Small sheet for reporting a tool — port of iOS `ReportToolView`. The owner
 * never sees this entry (gated by the detail menu). Backend expects a 3–500 char
 * reason.
 */
@Composable
internal fun ReportToolSheet(
    onDismiss: () -> Unit,
    onSubmit: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    var reason by remember { mutableStateOf("") }
    val canSubmit = reason.trim().length >= 3

    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(Modifier.fillMaxSize().background(colors.background)) {
            SheetBar(
                title = "Report",
                actionLabel = "Submit",
                actionEnabled = canSubmit,
                isLoading = false,
                onCancel = onDismiss,
                onAction = { onSubmit(reason.trim()) },
            )
            Column(
                modifier = Modifier.fillMaxWidth().padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text("WHY ARE YOU REPORTING THIS?", style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
                SheetTextArea(
                    value = reason,
                    onValueChange = { reason = it },
                    placeholder = "Spam / scam / harmful content / other",
                )
            }
        }
    }
}

@Composable
private fun SheetBar(
    title: String,
    actionLabel: String,
    actionEnabled: Boolean,
    isLoading: Boolean,
    onCancel: () -> Unit,
    onAction: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text("Cancel", style = LokipsType.sans(16), color = colors.blue, modifier = Modifier.clickable { onCancel() })
        Spacer(Modifier.weight(1f))
        Text(title, style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink)
        Spacer(Modifier.weight(1f))
        if (isLoading) {
            CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
        } else {
            Text(
                actionLabel,
                style = LokipsType.sans(16, FontWeight.Bold),
                color = if (actionEnabled) colors.blue else colors.muted,
                modifier = Modifier.clickable(enabled = actionEnabled) { onAction() },
            )
        }
    }
}

@Composable
private fun SheetTextArea(value: String, onValueChange: (String) -> Unit, placeholder: String) {
    val colors = LokipsTheme.colors
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 120.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(colors.surface)
            .border(1.dp, colors.border, RoundedCornerShape(12.dp))
            .padding(12.dp),
    ) {
        if (value.isEmpty()) {
            Text(placeholder, style = LokipsType.sans(15), color = colors.muted)
        }
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            textStyle = TextStyle(fontFamily = InterFamily, fontSize = 15.sp, color = colors.ink),
            cursorBrush = SolidColor(colors.blue),
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@HiltViewModel
class CollaborationRequestViewModel @Inject constructor(
    private val toolRepository: ToolRepository,
) : ViewModel() {
    fun submit(
        toolId: String,
        message: String?,
        onSuccess: () -> Unit,
        onError: (String) -> Unit,
    ) {
        viewModelScope.launch {
            runCatching { toolRepository.requestCollaboration(toolId, message) }
                .onSuccess { onSuccess() }
                .onFailure { onError(it.message ?: "Couldn't send request") }
        }
    }
}
