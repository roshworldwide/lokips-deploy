package com.lokips.android.ui.feature.opinions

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
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.network.ApiError
import com.lokips.android.core.network.userMessage
import com.lokips.android.data.model.LTopic
import com.lokips.android.data.repository.OpinionRepository
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

private val SlugPattern = Regex("^[a-zA-Z0-9]{1,50}$")

@HiltViewModel
class CreateTopicViewModel @Inject constructor(
    private val repository: OpinionRepository,
) : ViewModel() {

    data class UiState(
        /** Lower-cased slug the server said is taken (topic names are case-insensitive). */
        val takenSlug: String? = null,
        val saving: Boolean = false,
        val created: LTopic? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()
    private var checkJob: Job? = null

    /** Live "already exists" check, debounced. */
    fun check(slug: String) {
        checkJob?.cancel()
        if (!SlugPattern.matches(slug)) return
        checkJob = viewModelScope.launch {
            delay(300)
            runCatching { repository.slugAvailable(slug) }.onSuccess { available ->
                if (!available) _ui.update { it.copy(takenSlug = slug.lowercase()) }
            }
        }
    }

    fun create(slug: String, description: String, logo: String?, onError: (String) -> Unit) {
        if (_ui.value.saving) return
        _ui.update { it.copy(saving = true) }
        viewModelScope.launch {
            runCatching { repository.create(slug, description.trim(), logo) }
                .onSuccess { t -> _ui.update { it.copy(saving = false, created = t) } }
                .onFailure { e ->
                    _ui.update { it.copy(saving = false, takenSlug = if (e is ApiError.Conflict) slug.lowercase() else it.takenSlug) }
                    if (e !is ApiError.Conflict) onError(e.userMessage("Couldn't create the topic."))
                }
        }
    }
}

/** "Create a Topic" (the prototype's `CreateTopicPage`). Topics are permanent — there's no edit or delete. */
@Composable
fun CreateTopicScreen(
    onBack: () -> Unit,
    onCreated: () -> Unit,
    vm: CreateTopicViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val ui by vm.ui.collectAsStateWithLifecycle()

    var slug by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var logo by remember { mutableStateOf<String?>(null) }
    var logoError by remember { mutableStateOf("") }

    LaunchedEffect(ui.created) {
        if (ui.created != null) {
            toast.show("Topic created")
            onCreated()
        }
    }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            scope.launch {
                val data = readTopicLogo(context, uri)
                logo = data
                logoError = if (data == null) "PNG or JPG only." else ""
            }
        }
    }

    val invalidChars = slug.isNotEmpty() && slug.any { !it.isLetterOrDigit() || it.code > 127 }
    val exists = !invalidChars && slug.isNotEmpty() && ui.takenSlug == slug.lowercase()
    val descOver = description.length > 200
    val nameOk = SlugPattern.matches(slug) && !exists
    val descOk = description.isNotBlank() && !descOver
    val nameError = when {
        invalidChars -> "Letters and numbers only. No spaces or special characters."
        exists -> "This topic already exists. Try a different name."
        else -> ""
    }
    val canCreate = nameOk && descOk && !ui.saving

    Column(Modifier.fillMaxSize().background(colors.background)) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.size(44.dp).clip(PillShape).clickable(onClick = onBack), contentAlignment = Alignment.Center) {
                Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft, "Back", tint = colors.ink, modifier = Modifier.size(28.dp))
            }
            Text(
                "Create a Topic",
                style = LokipsType.sans(18, FontWeight.Bold),
                color = colors.ink,
                textAlign = TextAlign.Center,
                modifier = Modifier.weight(1f),
            )
            Spacer(Modifier.size(44.dp))
        }
        HorizontalDivider(color = colors.line)

        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 20.dp)) {
            Text("Topics start with L. and are permanent. Choose wisely.", style = LokipsType.sans(14), color = colors.muted)

            Label("Topic logo", Modifier.padding(top = 20.dp))
            Row(
                modifier = Modifier.padding(top = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                TopicMark(if (slug.isEmpty()) "L" else "L.$slug", logo, size = 64.dp)
                Column {
                    OutlinePill(if (logo != null) "Change logo" else "Upload logo") {
                        picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                    }
                    Text(
                        logoError.ifEmpty { "PNG or JPG only." },
                        style = LokipsType.sans(12),
                        color = if (logoError.isNotEmpty()) colors.error else colors.muted,
                        modifier = Modifier.padding(top = 4.dp),
                    )
                }
            }

            Label("Topic name", Modifier.padding(top = 20.dp))
            Row(
                modifier = Modifier
                    .padding(top = 8.dp)
                    .fillMaxWidth()
                    .height(48.dp)
                    .clip(AvatarShape)
                    .border(1.dp, if (nameError.isNotEmpty()) colors.error else colors.line, AvatarShape)
                    .padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("L.", style = LokipsType.sans(15), color = colors.muted)
                BasicTextField(
                    value = slug,
                    onValueChange = {
                        slug = it.take(50)
                        vm.check(slug)
                    },
                    singleLine = true,
                    textStyle = LokipsType.sans(15).copy(color = colors.ink),
                    cursorBrush = SolidColor(colors.blue),
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false),
                    modifier = Modifier.weight(1f).padding(start = 4.dp),
                    decorationBox = { field ->
                        Box {
                            if (slug.isEmpty()) Text("diwali2026", style = LokipsType.sans(15), color = colors.muted)
                            field()
                        }
                    },
                )
            }
            Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    nameError.ifEmpty { "Letters and numbers only. No spaces or special characters." },
                    style = LokipsType.sans(12),
                    color = if (nameError.isNotEmpty()) colors.error else colors.muted,
                    modifier = Modifier.weight(1f),
                )
                Text("${slug.length}/50", style = LokipsType.sans(12), color = colors.muted)
            }

            Label("Description", Modifier.padding(top = 20.dp))
            BasicTextField(
                value = description,
                onValueChange = { description = it },
                textStyle = LokipsType.sans(15, FontWeight.SemiBold).copy(color = colors.ink),
                cursorBrush = SolidColor(colors.blue),
                modifier = Modifier
                    .padding(top = 8.dp)
                    .fillMaxWidth()
                    .heightIn(min = 112.dp)
                    .clip(AvatarShape)
                    .border(1.dp, if (descOver) colors.error else colors.line, AvatarShape)
                    .padding(12.dp),
                decorationBox = { field ->
                    Box {
                        if (description.isEmpty()) {
                            Text(
                                "What's this topic about? Max 200 characters.",
                                style = LokipsType.sans(15, FontWeight.SemiBold),
                                color = colors.muted,
                            )
                        }
                        field()
                    }
                },
            )
            Row(Modifier.fillMaxWidth().padding(top = 4.dp)) {
                Text(
                    if (descOver) "Max 200 characters." else "",
                    style = LokipsType.sans(12),
                    color = colors.error,
                    modifier = Modifier.weight(1f),
                )
                Text("${description.length}/200", style = LokipsType.sans(12), color = if (descOver) colors.error else colors.muted)
            }

            Box(
                modifier = Modifier
                    .padding(top = 24.dp)
                    .fillMaxWidth()
                    .height(40.dp)
                    .alpha(if (canCreate) 1f else 0.4f)
                    .clip(PillShape)
                    .background(colors.blue)
                    .clickable(enabled = canCreate) { vm.create(slug, description, logo) { msg -> toast.show(msg) } },
                contentAlignment = Alignment.Center,
            ) {
                Text("Create Topic", style = LokipsType.sans(14, FontWeight.Bold), color = colors.onBrand)
            }
        }
    }
}

@Composable
private fun Label(text: String, modifier: Modifier = Modifier) {
    Text(text, style = LokipsType.sans(14, FontWeight.Bold), color = LokipsTheme.colors.ink, modifier = modifier)
}
