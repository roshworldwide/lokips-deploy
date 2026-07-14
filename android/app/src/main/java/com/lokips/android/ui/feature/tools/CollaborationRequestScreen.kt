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
import androidx.compose.foundation.shape.CircleShape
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
    var message by remember { mutableStateOf("") }
    var isSubmitting by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        CollaborationRequestContent(
            tool = tool,
            message = message,
            onMessageChange = { message = it },
            isSubmitting = isSubmitting,
            error = error,
            onCancel = onDismiss,
            onSend = {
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
    }
}

/**
 * STATELESS collaboration-request sheet body (the [Dialog] wrapper stays in the
 * screen). All inputs arrive as params so the screenshot test renders it directly.
 */
@Composable
internal fun CollaborationRequestContent(
    tool: Tool,
    message: String,
    onMessageChange: (String) -> Unit,
    isSubmitting: Boolean,
    error: String?,
    onCancel: () -> Unit,
    onSend: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxSize().background(colors.background)) {
        SheetBar(
            title = "Collaborate",
            actionLabel = "Send",
            actionEnabled = !isSubmitting,
            isLoading = isSubmitting,
            onCancel = onCancel,
            onAction = onSend,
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
                    onValueChange = onMessageChange,
                    placeholder = "Why you'd be a great collaborator (optional)",
                )
            }

            error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }
        }
    }
}

/** Predefined report reasons — mirrors web `reportReasons` (ToolDetail.tsx:71-78). */
private val REPORT_REASONS = listOf(
    "Spam or misleading",
    "Inappropriate content",
    "Broken or not working",
    "Wrong category",
    "Fake or scam",
    "Copyrighted Content",
)

/**
 * Sheet for reporting a tool — port of the web `ReportToolModal`. Presents the 6
 * selectable reasons with a single-select radio, plus a conditional additional-
 * details field (copyright-specific copy for the "Copyrighted Content" reason).
 * The chosen reason (and any details) are combined into the 1–500 char reason
 * string the backend expects.
 */
@Composable
internal fun ReportToolSheet(
    onDismiss: () -> Unit,
    onSubmit: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    var selectedReason by remember { mutableStateOf("") }
    var additionalInfo by remember { mutableStateOf("") }
    val canSubmit = selectedReason.isNotEmpty()

    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(Modifier.fillMaxSize().background(colors.background)) {
            SheetBar(
                title = "Report Tool",
                actionLabel = "Submit",
                actionEnabled = canSubmit,
                isLoading = false,
                onCancel = onDismiss,
                onAction = {
                    val detail = additionalInfo.trim()
                    val combined = if (detail.isNotEmpty()) "$selectedReason — $detail" else selectedReason
                    onSubmit(combined.take(500))
                },
            )
            Column(
                modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text("Why are you reporting this tool?", style = LokipsType.sans(14), color = colors.muted)
                Spacer(Modifier.size(2.dp))
                REPORT_REASONS.forEach { reason ->
                    val isSelected = selectedReason == reason
                    val isCopyright = reason == "Copyrighted Content"
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (isSelected) colors.blue.copy(alpha = 0.08f) else colors.background)
                            .border(
                                if (isSelected) 2.dp else 1.dp,
                                if (isSelected) colors.blue else colors.border,
                                RoundedCornerShape(10.dp),
                            )
                            .clickable { selectedReason = reason }
                            .padding(14.dp),
                    ) {
                        Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Box(
                                modifier = Modifier
                                    .padding(top = 2.dp)
                                    .size(18.dp)
                                    .clip(CircleShape)
                                    .background(colors.background)
                                    .border(
                                        if (isSelected) 5.dp else 2.dp,
                                        if (isSelected) colors.blue else colors.border,
                                        CircleShape,
                                    ),
                            )
                            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(
                                    reason,
                                    style = LokipsType.sans(14, if (isSelected) FontWeight.SemiBold else FontWeight.Normal),
                                    color = colors.ink,
                                )
                                if (isCopyright) {
                                    Text(
                                        "This project contains files or content copied from another project without permission.",
                                        style = LokipsType.sans(12),
                                        color = colors.muted,
                                    )
                                }
                            }
                        }
                    }
                }
                if (selectedReason.isNotEmpty()) {
                    Spacer(Modifier.size(6.dp))
                    Text(
                        if (selectedReason == "Copyrighted Content")
                            "Which project was copied? Provide the original project name or link."
                        else "Additional details (optional)",
                        style = LokipsType.sans(13, FontWeight.SemiBold),
                        color = colors.ink,
                    )
                    SheetTextArea(
                        value = additionalInfo,
                        onValueChange = { additionalInfo = it },
                        placeholder = if (selectedReason == "Copyrighted Content")
                            "e.g., Original project: \"AI Dashboard Pro\" by @username"
                        else "Tell us more about the issue...",
                    )
                }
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
