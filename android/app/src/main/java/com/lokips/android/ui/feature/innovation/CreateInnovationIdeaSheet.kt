package com.lokips.android.ui.feature.innovation

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * New-idea form — port of iOS `CreateInnovationIdeaView`. Title + body + comma
 * tags; "Share" enabled once title ≥ 3 chars.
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

    var title by remember { mutableStateOf("") }
    var body by remember { mutableStateOf("") }
    var tagsRaw by remember { mutableStateOf("") }

    val canSubmit = title.trim().length >= 3 && !ui.isSubmitting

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
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("New idea", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink, modifier = Modifier.weight(1f))
                if (ui.isSubmitting) {
                    CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                } else {
                    Text(
                        "Share",
                        style = LokipsType.sans(16, FontWeight.Bold),
                        color = if (canSubmit) colors.blue else colors.muted,
                        modifier = Modifier.clickable(enabled = canSubmit) {
                            vm.create(title.trim(), body, tagsRaw, onCreated)
                        },
                    )
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("IDEA", style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
                LokipsTextField(title, { title = it }, placeholder = "Title")
                LokipsTextField(body, { body = it }, placeholder = "Describe it", singleLine = false)
            }

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("TAGS", style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
                LokipsTextField(tagsRaw, { tagsRaw = it }, placeholder = "comma,separated")
            }

            ui.error?.let {
                Text(it, style = LokipsType.sans(13), color = colors.error)
            }
        }
    }
}
