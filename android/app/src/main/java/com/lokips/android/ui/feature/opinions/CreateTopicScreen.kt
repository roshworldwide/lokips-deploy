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
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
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
import com.lokips.android.ui.theme.LokipsShapes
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

/**
 * "Create a Topic" (iOS `CreateTopicView`): the logo (tap to pick), the
 * `L.` name and the description in hairline fields, and a full-width blue
 * "Create Topic" at the end. Only the creator can delete a topic later,
 * from its thread.
 */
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
                if (data != null) logo = data
                logoError = if (data == null) "PNG or JPG only." else ""
            }
        }
    }

    val invalidChars = slug.isNotEmpty() && slug.any { !it.isLetterOrDigit() || it.code > 127 }
    val exists = !invalidChars && slug.isNotEmpty() && ui.takenSlug == slug.lowercase()
    val nameOk = SlugPattern.matches(slug) && !exists
    val descOk = description.isNotBlank()
    val canCreate = nameOk && descOk && !ui.saving
    val nameError = when {
        invalidChars -> "Letters and numbers only. No spaces or special characters."
        exists -> "This topic already exists. Try a different name."
        else -> ""
    }
    val field = RoundedCornerShape(12.dp)

    // enableEdgeToEdge() makes adjustResize a no-op, so the form pads for the keyboard itself (as PostDetailScreen does).
    Column(
        Modifier
            .fillMaxSize()
            .background(colors.background)
            .windowInsetsPadding(WindowInsets.ime.union(WindowInsets.navigationBars)),
    ) {
        OpinionsBar(leading = { BackButton(onBack) }, title = { BarTitle("Create a Topic") })

        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text("Topics start with L. and can't be renamed. Choose wisely.", style = LokipsType.sans(15), color = colors.muted)

            Row(
                modifier = Modifier.clickable(onClickLabel = "Choose a logo") {
                    picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                TopicMark(if (slug.isEmpty()) "L" else "L.$slug", logo, size = 64.dp)
                Text(
                    logoError.ifEmpty { "PNG or JPG only." },
                    style = LokipsType.sans(12),
                    color = if (logoError.isNotEmpty()) colors.error else colors.muted,
                )
            }

            Label("Topic name")
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, if (nameError.isNotEmpty()) colors.error else colors.line, field)
                    .padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("L.", style = LokipsType.sans(17), color = colors.muted)
                BasicTextField(
                    value = slug,
                    onValueChange = {
                        slug = it.take(50)
                        vm.check(slug)
                    },
                    singleLine = true,
                    textStyle = LokipsType.sans(17).copy(color = colors.ink),
                    cursorBrush = SolidColor(colors.blue),
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false),
                    modifier = Modifier.weight(1f).padding(start = 8.dp),
                    decorationBox = { inner ->
                        Box {
                            if (slug.isEmpty()) Text("diwali2026", style = LokipsType.sans(17), color = colors.muted)
                            inner()
                        }
                    },
                )
            }
            Text(
                nameError.ifEmpty { "Letters and numbers only. No spaces or special characters." },
                style = LokipsType.sans(12),
                color = if (nameError.isNotEmpty()) colors.error else colors.muted,
            )

            Label("Description")
            BasicTextField(
                value = description,
                // iOS keeps the first 200 characters rather than flagging the excess.
                onValueChange = { description = it.take(200) },
                minLines = 3,
                maxLines = 6,
                textStyle = LokipsType.sans(17).copy(color = colors.ink),
                cursorBrush = SolidColor(colors.blue),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, colors.line, field)
                    .padding(12.dp),
                decorationBox = { inner ->
                    Box {
                        if (description.isEmpty()) Text("What is this topic about?", style = LokipsType.sans(17), color = colors.muted)
                        inner()
                    }
                },
            )

            Box(
                Modifier
                    .fillMaxWidth()
                    .height(48.dp)
                    .clip(LokipsShapes.pill)
                    .background(if (canCreate || ui.saving) colors.blue else colors.blueDisabled)
                    .clickable(enabled = canCreate, role = Role.Button) {
                        vm.create(slug, description, logo) { msg -> toast.show(msg) }
                    },
                contentAlignment = Alignment.Center,
            ) {
                if (ui.saving) {
                    CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(22.dp))
                } else {
                    Text("Create Topic", style = LokipsType.sans(17, FontWeight.SemiBold), color = Color.White)
                }
            }
        }
    }
}

@Composable
private fun Label(text: String) {
    Text(text, style = LokipsType.sans(15, FontWeight.Bold), color = LokipsTheme.colors.ink)
}
