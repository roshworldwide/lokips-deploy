package com.lokips.android.ui.feature.feed

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

private val LANGUAGES = listOf(
    "swift", "javascript", "typescript", "python", "java", "kotlin", "go",
    "rust", "cpp", "c", "html", "css", "sql", "bash", "json", "ruby", "php",
)

/** Code-snippet editor — port of iOS `CodeEditorSheet`. "Add" inserts a fenced block. */
@Composable
fun CodeEditorDialog(onDismiss: () -> Unit, onAdd: (language: String, code: String) -> Unit) {
    val colors = LokipsTheme.colors
    var language by remember { mutableStateOf("kotlin") }
    var code by remember { mutableStateOf("") }
    var langMenu by remember { mutableStateOf(false) }

    Dialog(onDismissRequest = onDismiss) {
        Surface(color = colors.background, shape = RoundedCornerShape(16.dp)) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Code Snippet", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink)

                Box {
                    Row(
                        modifier = Modifier.clickable { langMenu = true },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(language, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.blue)
                        Icon(Icons.Filled.ArrowDropDown, null, tint = colors.blue)
                    }
                    DropdownMenu(expanded = langMenu, onDismissRequest = { langMenu = false }) {
                        LANGUAGES.forEach { l ->
                            DropdownMenuItem(text = { Text(l, color = colors.ink) }, onClick = { language = l; langMenu = false })
                        }
                    }
                }

                BasicTextField(
                    value = code,
                    onValueChange = { code = it },
                    textStyle = LokipsType.mono(14).copy(color = colors.ink),
                    cursorBrush = SolidColor(colors.blue),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 200.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(colors.hover)
                        .padding(10.dp),
                )

                Row(horizontalArrangement = Arrangement.spacedBy(16.dp), modifier = Modifier.align(Alignment.End)) {
                    Text("Cancel", style = LokipsType.sans(15), color = colors.muted, modifier = Modifier.clickable { onDismiss() }.padding(8.dp))
                    Text(
                        "Add",
                        style = LokipsType.sans(15, FontWeight.Bold),
                        color = if (code.isBlank()) colors.muted else colors.blue,
                        modifier = Modifier.clickable(enabled = code.isNotBlank()) { onAdd(language, code) }.padding(8.dp),
                    )
                }
            }
        }
    }
}
