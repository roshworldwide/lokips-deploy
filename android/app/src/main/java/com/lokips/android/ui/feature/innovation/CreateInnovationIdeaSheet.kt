package com.lokips.android.ui.feature.innovation

import com.lokips.android.ui.components.iconClickable
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Mood
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

private const val MAX_LEN = 1000

private val COMMON_EMOJIS = listOf(
    "😀", "😂", "🥰", "😎", "🤔", "👍", "🙏", "🔥",
    "🎉", "❤️", "💯", "🚀", "✨", "👀", "💡", "🤯",
    "💪", "🙌", "👏", "😍",
)

/**
 * New-idea form — port of web `Innovation` create modal (Innovation.tsx:213-276).
 * A single free-form content field (mapped to the idea title, matching web), an
 * emoji-picker toggle, a live n/1000 counter, and a "Post Idea" submit.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CreateInnovationIdeaSheet(
    vm: InnovationViewModel,
    onDismiss: () -> Unit,
    onCreated: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val ui by vm.ui.collectAsStateWithLifecycle()

    var content by remember { mutableStateOf("") }
    var showEmoji by remember { mutableStateOf(false) }

    val canSubmit = content.trim().isNotEmpty() && !ui.isSubmitting

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = colors.background,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // Header — "Share Your Innovation" + inline submit (Innovation.tsx:228,270-272).
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Share Your Innovation", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink, modifier = Modifier.weight(1f))
                if (ui.isSubmitting) {
                    CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                } else {
                    Text(
                        "Post Idea",
                        style = LokipsType.sans(16, FontWeight.Bold),
                        color = if (canSubmit) colors.blue else colors.muted,
                        modifier = Modifier.clickable(enabled = canSubmit) {
                            vm.create(content.trim(), "", "", onCreated)
                        },
                    )
                }
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 160.dp),
            ) {
                BasicTextField(
                    value = content,
                    onValueChange = { if (it.length <= MAX_LEN) content = it },
                    textStyle = TextStyle(fontFamily = InterFamily, fontSize = 16.sp, color = colors.ink),
                    cursorBrush = SolidColor(colors.blue),
                    modifier = Modifier.fillMaxWidth(),
                )
                if (content.isEmpty()) {
                    Text(
                        "Share your business idea, AI innovation, or problem-solving concept...",
                        style = LokipsType.sans(16),
                        color = colors.muted,
                    )
                }
            }

            // Emoji toggle (left) + live character counter (right) — Innovation.tsx:242-258.
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box {
                    Icon(
                        Icons.Outlined.Mood,
                        "Add emoji",
                        tint = colors.blue,
                        modifier = Modifier
                            .size(34.dp)
                            .clip(RoundedCornerShape(50))
                            .iconClickable { showEmoji = true }
                            .padding(6.dp),
                    )
                    DropdownMenu(expanded = showEmoji, onDismissRequest = { showEmoji = false }) {
                        COMMON_EMOJIS.chunked(5).forEach { rowEmojis ->
                            Row {
                                rowEmojis.forEach { e ->
                                    Text(
                                        e,
                                        fontSize = 22.sp,
                                        modifier = Modifier
                                            .clickable {
                                                if (content.length + e.length <= MAX_LEN) content += e
                                                showEmoji = false
                                            }
                                            .padding(8.dp),
                                    )
                                }
                            }
                        }
                    }
                }
                Text(
                    "${content.length}/$MAX_LEN",
                    style = LokipsType.sans(13),
                    color = colors.muted,
                    modifier = Modifier.weight(1f),
                    textAlign = TextAlign.End,
                )
            }

            ui.error?.let {
                Text(it, style = LokipsType.sans(13), color = colors.error)
            }
        }
    }
}
