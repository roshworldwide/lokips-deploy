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
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.ExpandMore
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
import androidx.compose.runtime.LaunchedEffect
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
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.UpdateToolPayload
import com.lokips.android.data.repository.ToolRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsPillButton
import com.lokips.android.ui.components.PillKind
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Edit Tool — port of web `src/pages/EditTool.tsx`. Prefills from
 * [ToolRepository.fetch], enforces owner-only edit, and saves through
 * [ToolRepository.update]. Fields: Tool Name, Description, Category (8 fixed
 * web options), Website URL, Price ("Free" or ₹value) and comma-separated Tags.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EditToolScreen(
    toolId: String,
    onBack: () -> Unit,
    onSaved: () -> Unit,
    vm: EditToolViewModel = hiltViewModel(),
) {
    val toast = LocalToastController.current
    val ui by vm.ui.collectAsStateWithLifecycle()

    LaunchedEffect(toolId) { vm.load(toolId, onDenied = onBack) }

    EditToolContent(
        ui = ui,
        onBack = onBack,
        onSave = { vm.save { toast.show("Tool updated successfully!"); onSaved() } },
        onNameChange = vm::setName,
        onDescriptionChange = vm::setDescription,
        onCategoryChange = vm::setCategory,
        onWebsiteChange = vm::setWebsite,
        onPriceChange = vm::setPrice,
        onTagsChange = vm::setTags,
    )
}

/**
 * STATELESS Edit-Tool form body. Takes the hydrated [EditToolViewModel.UiState]
 * plus field-setter lambdas — zero VM/repo access — so it can be Roborazzi-rendered
 * with a mock, fully-populated state.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun EditToolContent(
    ui: EditToolViewModel.UiState,
    onBack: () -> Unit = {},
    onSave: () -> Unit = {},
    onNameChange: (String) -> Unit = {},
    onDescriptionChange: (String) -> Unit = {},
    onCategoryChange: (String) -> Unit = {},
    onWebsiteChange: (String) -> Unit = {},
    onPriceChange: (String) -> Unit = {},
    onTagsChange: (String) -> Unit = {},
) {
    val colors = LokipsTheme.colors

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = {
                Column {
                    Text("Edit Tool", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink)
                    Text("Update your tool information", style = LokipsType.sans(12), color = colors.muted)
                }
            },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        if (ui.loading) {
            Column(
                Modifier.fillMaxSize(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                CircularProgressIndicator(color = colors.blue, strokeWidth = 3.dp, modifier = Modifier.size(40.dp))
                Spacer(Modifier.size(12.dp))
                Text("Loading tool...", style = LokipsType.sans(14), color = colors.muted)
            }
            return@Column
        }

        Column(
            modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text("Tool Information", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)

            EditField("Tool Name") {
                EditInput(ui.name, onNameChange, "Enter tool name")
            }
            EditField("Description") {
                EditInput(ui.description, onDescriptionChange, "Describe your tool", singleLine = false, minHeight = 130.dp)
            }
            EditField("Category") {
                CategoryDropdown(ui.category, onCategoryChange)
            }
            EditField("Website URL") {
                EditInput(ui.websiteUrl, onWebsiteChange, "https://example.com", capitalize = false, keyboardType = KeyboardType.Uri)
            }
            EditField("Price") {
                EditInput(ui.price, onPriceChange, "Free or ₹999", capitalize = false)
            }
            EditField("Tags (comma-separated)") {
                EditInput(ui.tags, onTagsChange, "AI, Machine Learning, NLP", capitalize = false)
            }

            ui.error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }

            Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                LokipsPillButton(
                    text = "Cancel",
                    onClick = onBack,
                    kind = PillKind.OUTLINE,
                    modifier = Modifier.weight(1f),
                )
                LokipsPillButton(
                    text = if (ui.isSaving) "Saving…" else "Save Changes",
                    onClick = onSave,
                    enabled = !ui.isSaving,
                    modifier = Modifier.weight(1f),
                )
            }
            Spacer(Modifier.size(8.dp))
        }
    }
}

@Composable
private fun EditField(label: String, content: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink)
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(colors.surface)
                .border(1.dp, colors.border, RoundedCornerShape(12.dp))
                .padding(14.dp),
        ) { content() }
    }
}

@Composable
private fun EditInput(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    singleLine: Boolean = true,
    minHeight: Dp = 0.dp,
    capitalize: Boolean = true,
    keyboardType: KeyboardType = KeyboardType.Text,
) {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxWidth().heightIn(min = minHeight)) {
        if (value.isEmpty()) {
            Text(placeholder, style = LokipsType.sans(15), color = colors.muted)
        }
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = singleLine,
            textStyle = TextStyle(fontFamily = InterFamily, fontSize = 15.sp, color = colors.ink),
            cursorBrush = SolidColor(colors.blue),
            keyboardOptions = KeyboardOptions(
                capitalization = if (capitalize) KeyboardCapitalization.Sentences else KeyboardCapitalization.None,
                keyboardType = keyboardType,
            ),
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/** The 8 fixed category options the web Edit Tool page offers. */
@Composable
private fun CategoryDropdown(selected: String, onSelect: (String) -> Unit) {
    val colors = LokipsTheme.colors
    var expanded by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth().clickable { expanded = true },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(selected.ifEmpty { "Select a category" }, style = LokipsType.sans(15), color = colors.ink)
            Spacer(Modifier.weight(1f))
            Icon(Icons.Filled.ExpandMore, null, tint = colors.muted, modifier = Modifier.size(18.dp))
        }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            EDIT_TOOL_CATEGORIES.forEach { opt ->
                DropdownMenuItem(
                    text = { Text(opt, color = colors.ink) },
                    onClick = { onSelect(opt); expanded = false },
                )
            }
        }
    }
}

@HiltViewModel
class EditToolViewModel @Inject constructor(
    private val toolRepository: ToolRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val loading: Boolean = true,
        val id: String = "",
        val name: String = "",
        val description: String = "",
        val category: String = "AI Tools",
        val websiteUrl: String = "",
        val price: String = "Free",
        val tags: String = "",
        val isSaving: Boolean = false,
        val error: String? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun setName(v: String) = _ui.update { it.copy(name = v) }
    fun setDescription(v: String) = _ui.update { it.copy(description = v) }
    fun setCategory(v: String) = _ui.update { it.copy(category = v) }
    fun setWebsite(v: String) = _ui.update { it.copy(websiteUrl = v) }
    fun setPrice(v: String) = _ui.update { it.copy(price = v) }
    fun setTags(v: String) = _ui.update { it.copy(tags = v) }

    fun load(id: String, onDenied: () -> Unit) {
        if (_ui.value.id == id && !_ui.value.loading) return
        viewModelScope.launch {
            val result = runCatching { toolRepository.fetch(id) }
            val tool = result.getOrNull()
            if (tool == null) {
                onDenied()
                return@launch
            }
            // Owner-only edit (the backend also enforces this on save).
            val meId = sessionManager.user?.id
            if (meId != null && tool.ownerId.isNotEmpty() && tool.ownerId != meId) {
                onDenied()
                return@launch
            }
            _ui.update {
                it.copy(
                    loading = false,
                    id = tool.id,
                    name = tool.name,
                    description = tool.description,
                    category = tool.category ?: "AI Tools",
                    websiteUrl = tool.websiteUrl ?: "",
                    price = if (tool.priceInr == 0) "Free" else "₹${tool.priceInr}",
                    tags = tool.tags.joinToString(", "),
                )
            }
        }
    }

    fun save(onSuccess: () -> Unit) {
        val s = _ui.value
        viewModelScope.launch {
            _ui.update { it.copy(isSaving = true, error = null) }
            val priceInr = if (Regex("(?i)free").containsMatchIn(s.price)) 0
            else s.price.filter { it.isDigit() }.toIntOrNull() ?: 0
            val tags = s.tags.split(",").map { it.trim() }.filter { it.isNotEmpty() }
            val website = s.websiteUrl.trim().takeIf { it.startsWith("http://") || it.startsWith("https://") || it.startsWith("data:") }
            val result = runCatching {
                toolRepository.update(
                    s.id,
                    UpdateToolPayload(
                        name = s.name,
                        description = s.description,
                        category = s.category.ifEmpty { null },
                        websiteUrl = website,
                        priceInr = priceInr,
                        tags = tags,
                    ),
                )
            }
            if (result.isSuccess) {
                _ui.update { it.copy(isSaving = false) }
                onSuccess()
            } else {
                _ui.update {
                    it.copy(isSaving = false, error = "Could not save: ${result.exceptionOrNull()?.message ?: "Please try again."}")
                }
            }
        }
    }
}
