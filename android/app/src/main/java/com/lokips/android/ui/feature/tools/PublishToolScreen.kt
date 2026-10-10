package com.lokips.android.ui.feature.tools

import com.lokips.android.ui.components.iconClickable
import android.content.Context
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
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
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.lokips.android.core.common.ImageUpload
import com.lokips.android.data.model.CreateToolPayload
import com.lokips.android.data.model.UserType
import com.lokips.android.data.repository.ToolRepository
import com.lokips.android.data.repository.UploadRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LokipsPillButton
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import javax.inject.Inject

/**
 * Publish Your AI Innovation — full in-app create form.
 *
 * Mirrors the web `src/pages/Publish.tsx` + `PublishToolForm`
 * (`src/components/Forms.tsx`): a "Listing on" selector (Web Network Live vs
 * Profile Offline), core fields (name/category/custom category/tagline/
 * description), banner upload, technical info (website URL, libraries, tech
 * stacks), contact info (live only), pricing (live only) and keywords (live
 * only), plus a "Publish to Lokips" submit backed by [PublishToolViewModel.create].
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PublishToolScreen(
    onBack: () -> Unit,
    vm: PublishToolViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val ui by vm.ui.collectAsStateWithLifecycle()

    // Authentication Required — mirrors Publish.tsx:212-227.
    if (!vm.isSignedIn) {
        Column(Modifier.fillMaxSize().background(colors.background)) {
            TopAppBar(
                title = { Text("Publish", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
                navigationIcon = {
                    IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
            )
            HorizontalDivider(color = colors.border)
            EmptyStateView(
                icon = Icons.Outlined.Shield,
                title = "Authentication Required",
                message = "Please sign in to your Lokips account to publish AI tools, models, or datasets to the Web Network.",
                actionLabel = "Return Home",
                onAction = onBack,
                modifier = Modifier.fillMaxSize().padding(top = 80.dp),
            )
        }
        return
    }

    // Success state — mirrors ToolPublishSuccessModal (Publish.tsx:232-237).
    ui.publishedToolName?.let { name ->
        PublishSuccessState(
            toolName = name,
            live = ui.publishedLive,
            onDone = onBack,
            onBack = onBack,
        )
        return
    }

    var bannerUri by remember { mutableStateOf<Uri?>(null) }
    val bannerPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { uri -> if (uri != null) bannerUri = uri }

    PublishToolContent(
        isCompany = vm.isCompany,
        error = ui.error,
        isSubmitting = ui.isSubmitting,
        bannerUri = bannerUri,
        onPickBanner = { bannerPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
        onBack = onBack,
        onDismissError = vm::dismissError,
        onCreate = vm::create,
    )
}

/**
 * STATELESS Publish-tool form body. The banner picker launcher stays in the
 * screen (passed as [onPickBanner]); every other form field is local view state.
 * VM-derived flags ([isCompany]/[error]/[isSubmitting]) and the [onCreate] submit
 * hook are params, so the screenshot test renders it directly without a Hilt host.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PublishToolContent(
    isCompany: Boolean,
    error: String?,
    isSubmitting: Boolean,
    bannerUri: Uri?,
    onPickBanner: () -> Unit,
    onBack: () -> Unit = {},
    onDismissError: () -> Unit = {},
    onCreate: (String, String, String, String, String, String?, Int, List<String>, Uri?, Boolean) -> Unit =
        { _, _, _, _, _, _, _, _, _, _ -> },
) {
    val colors = LokipsTheme.colors

    // Form state
    var listingLive by remember { mutableStateOf(true) }
    var name by remember { mutableStateOf("") }
    var category by remember { mutableStateOf(DEFAULT_TOOL_CATEGORY) }
    var customCategory by remember { mutableStateOf("") }
    var tagline by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var websiteUrl by remember { mutableStateOf("") }
    var techStacks by remember { mutableStateOf("") }
    var contactEmail by remember { mutableStateOf("") }
    var contactPhone by remember { mutableStateOf("") }
    var allowMessages by remember { mutableStateOf(true) }
    var isFree by remember { mutableStateOf(false) }
    var price by remember { mutableStateOf("") }
    var keywords by remember { mutableStateOf("") }

    val canSubmit = name.trim().isNotEmpty() && !isSubmitting

    fun submit() {
        val keywordList = keywords.split(",").map { it.trim() }.filter { it.isNotEmpty() }
        onCreate(
            name.trim(),
            tagline.trim(),
            description.trim(),
            category,
            customCategory.trim(),
            websiteUrl.trim().ifEmpty { null },
            if (isFree) 0 else price.filter { it.isDigit() }.toIntOrNull() ?: 0,
            keywordList.take(5),
            bannerUri,
            listingLive,
        )
    }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Publish", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back to Web Network", tint = colors.ink) }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        Column(
            modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            // Header
            Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
                Text(
                    "Publish Your AI Innovation ✨",
                    style = LokipsType.sans(24, FontWeight.Bold),
                    color = colors.ink,
                    textAlign = TextAlign.Center,
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    "Share your tools and models with the global Lokips community. Reach thousands of developers, researchers, and enterprise buyers.",
                    style = LokipsType.sans(14),
                    color = colors.muted,
                    textAlign = TextAlign.Center,
                )
            }

            // Duplicate / error banner — Publish.tsx:240-268.
            error?.let { message ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(colors.error.copy(alpha = 0.10f))
                        .border(1.dp, colors.error, RoundedCornerShape(12.dp))
                        .padding(14.dp),
                    verticalAlignment = Alignment.Top,
                ) {
                    Text(
                        message,
                        style = LokipsType.sans(13, FontWeight.SemiBold),
                        color = colors.error,
                        modifier = Modifier.weight(1f),
                    )
                    Icon(
                        Icons.Filled.Close, "Dismiss", tint = colors.error,
                        modifier = Modifier.size(18.dp).iconClickable { onDismissError() },
                    )
                }
            }

            // Listing on: selector (prominent)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(colors.blue.copy(alpha = 0.06f))
                    .border(2.dp, colors.blue.copy(alpha = 0.20f), RoundedCornerShape(16.dp))
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("Listing on:", style = LokipsType.sans(17, FontWeight.Bold), color = colors.ink)
                SegmentedRow(
                    options = listOf(
                        true to "🌐 Web Network (Live)",
                        false to "🔒 Profile (Offline)",
                    ),
                    selected = listingLive,
                    onSelect = { listingLive = it },
                )
                Text(
                    if (listingLive)
                        "✨ Your tool will be visible to all users on the Web Network and searchable by everyone on platform"
                    else
                        "🔐 Your project will only be visible to your followers on your profile - perfect for work-in-progress",
                    style = LokipsType.sans(13),
                    color = colors.muted,
                )
            }

            FormSection("Details") {
                FieldLabel("Tool Name")
                FormField(name, { name = it }, "e.g. GhostCoder Pro")
                FieldDivider()
                FieldLabel("Category")
                GroupedCategoryPicker(selected = category, onSelect = { category = it })
                if (category == "Other") {
                    FieldDivider()
                    FieldLabel("Custom Category Name")
                    FormField(customCategory, { customCategory = it }, "Enter your custom category (e.g., Quantum Computing, Blockchain AI)")
                }
                FieldDivider()
                FieldLabel("Tagline")
                FormField(tagline, { tagline = it }, "Short, catchy description for search results")
                FieldDivider()
                FieldLabel("Detailed Description")
                FormField(
                    description, { description = it },
                    "Explain how your AI works, use cases, and technical requirements...",
                    singleLine = false, minHeight = 120.dp,
                )
            }

            // Tool Banner
            FormSection("Tool Banner") {
                FieldLabel("Tool Banner *")
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(if (bannerUri != null) 160.dp else 96.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(colors.hover)
                        .border(1.dp, colors.border, RoundedCornerShape(12.dp))
                        .clickable {
                            onPickBanner()
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    if (bannerUri != null) {
                        AsyncImage(bannerUri, null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                    } else {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Icon(Icons.Filled.Image, null, tint = colors.muted, modifier = Modifier.size(28.dp))
                            Spacer(Modifier.height(6.dp))
                            Text("Upload banner", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.blue)
                        }
                    }
                }
                Text(
                    "Upload a banner image for your tool page (required, recommended: 1200x400px)",
                    style = LokipsType.sans(12), color = colors.muted,
                )
            }

            // Technical Information
            FormSection("Technical Information") {
                FieldLabel(if (listingLive) "Website or Tool URL *" else "Website or Tool URL (Optional)")
                FormField(websiteUrl, { websiteUrl = it }, "https://yourtool.com", capitalize = false)
                Text(
                    if (listingLive)
                        "Required for live listings - users will access your tool via this URL"
                    else
                        "Optional for offline projects - add if you want followers to try your tool",
                    style = LokipsType.sans(12), color = colors.muted,
                )
                FieldDivider()
                FieldLabel(if (isCompany) "Libraries Upload (Optional)" else "Libraries Upload *")
                Text(
                    if (isCompany)
                        "Upload code libraries to enable collaboration requests"
                    else
                        "Required — upload your code libraries or project files",
                    style = LokipsType.sans(12), color = colors.muted,
                )
                FieldDivider()
                FieldLabel("Tech Stacks")
                FormField(
                    techStacks, { techStacks = it },
                    "JavaScript, Node.js, Python, React — what languages and resources were used to build this (optional)",
                    singleLine = false, minHeight = 90.dp, capitalize = false,
                )
            }

            // Contact Information — live only
            if (listingLive) {
                FormSection("Contact Information") {
                    FieldLabel("Contact Email (Optional)")
                    FormField(contactEmail, { contactEmail = it }, "contact@yourcompany.com", capitalize = false)
                    Text("Buyers can contact you directly", style = LokipsType.sans(12), color = colors.muted)
                    FieldDivider()
                    FieldLabel("Contact Phone (Optional)")
                    FormField(contactPhone, { contactPhone = it }, "+1 (555) 123-4567", capitalize = false)
                    Text("For enterprise inquiries", style = LokipsType.sans(12), color = colors.muted)
                    FieldDivider()
                    LabeledSwitch(
                        title = "Allow Direct Messages",
                        subtitle = "Users can message you directly through Lokips platform",
                        checked = allowMessages, onCheckedChange = { allowMessages = it },
                    )
                }

                // Pricing — live only
                FormSection("Pricing") {
                    LabeledSwitch(
                        title = "Free of Charge",
                        subtitle = "Make this tool available for free to all users.",
                        checked = isFree, onCheckedChange = { isFree = it },
                    )
                    if (!isFree) {
                        FieldDivider()
                        FieldLabel("Price (USD)")
                        FormField(price, { price = it }, "49.99", capitalize = false, keyboardType = KeyboardType.Number)
                    }
                }

                // Keywords — live only
                FormSection(header = null, footer = "Enter up to 5 keywords separated by commas. These will be used as hashtags for search.") {
                    FieldLabel("Keywords (Max 5)")
                    FormField(keywords, { keywords = it }, "AI, MachineLearning, OpenSource, Python, API", capitalize = false)
                }
            }

            LokipsPillButton(
                text = if (isSubmitting) "Publishing…" else "Publish to Lokips",
                onClick = { submit() },
                enabled = canSubmit,
                fontSize = 16,
            )
            Spacer(Modifier.height(8.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PublishSuccessState(
    toolName: String,
    live: Boolean,
    onDone: () -> Unit,
    onBack: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Publish", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)
        Column(
            modifier = Modifier.fillMaxSize().padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Icon(Icons.Filled.CheckCircle, null, tint = colors.success, modifier = Modifier.size(64.dp))
            Spacer(Modifier.height(16.dp))
            Text("Tool Published! 🎉", style = LokipsType.sans(22, FontWeight.Bold), color = colors.ink, textAlign = TextAlign.Center)
            Spacer(Modifier.height(8.dp))
            Text(
                if (live)
                    "\"$toolName\" is now live on the Web Network and searchable by everyone."
                else
                    "\"$toolName\" is saved to your profile as an offline project.",
                style = LokipsType.sans(15), color = colors.muted, textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(24.dp))
            LokipsPillButton(text = "Done", onClick = onDone, modifier = Modifier.padding(horizontal = 32.dp))
        }
    }
}

// MARK: - Reusable form pieces

@Composable
private fun FormSection(
    header: String?,
    footer: String? = null,
    content: @Composable () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        header?.let { Text(it.uppercase(), style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted) }
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(colors.surface)
                .border(1.dp, colors.border, RoundedCornerShape(12.dp))
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) { content() }
        footer?.let { Text(it, fontSize = 13.sp, fontFamily = InterFamily, color = colors.muted) }
    }
}

@Composable
private fun FieldLabel(text: String) {
    Text(text, style = LokipsType.sans(13, FontWeight.SemiBold), color = LokipsTheme.colors.ink)
}

@Composable
private fun FormField(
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

@Composable
private fun FieldDivider() {
    HorizontalDivider(color = LokipsTheme.colors.border)
}

@Composable
private fun LabeledSwitch(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    val colors = LokipsTheme.colors
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
            Text(subtitle, style = LokipsType.sans(12), color = colors.muted)
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedTrackColor = colors.blue,
                checkedThumbColor = colors.onBrand,
                uncheckedTrackColor = colors.hover,
                uncheckedBorderColor = colors.border,
                uncheckedThumbColor = colors.muted,
            ),
        )
    }
}

/** Inline segmented control — Picker-style choice strip. */
@Composable
private fun <T> SegmentedRow(
    options: List<Pair<T, String>>,
    selected: T,
    onSelect: (T) -> Unit,
) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        options.forEach { (value, label) ->
            val isOn = value == selected
            Text(
                text = label,
                style = LokipsType.sans(13, FontWeight.SemiBold),
                color = if (isOn) colors.onBrand else colors.ink,
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(if (isOn) colors.blue else colors.hover)
                    .clickable { onSelect(value) }
                    .padding(horizontal = 14.dp, vertical = 8.dp),
            )
        }
    }
}

/**
 * Grouped category dropdown — mirrors the web `<Select>` grouped by
 * [TOOL_CATEGORY_GROUPS] with a trailing "Other" option.
 */
@Composable
private fun GroupedCategoryPicker(selected: String, onSelect: (String) -> Unit) {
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
            TOOL_CATEGORY_GROUPS.forEach { group ->
                Text(
                    group.group,
                    style = LokipsType.sans(11, FontWeight.Bold),
                    color = colors.muted,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                )
                group.tasks.forEach { task ->
                    DropdownMenuItem(
                        text = { Text(task, color = colors.ink) },
                        onClick = { onSelect(task); expanded = false },
                    )
                }
            }
            Text(
                "Other",
                style = LokipsType.sans(11, FontWeight.Bold),
                color = colors.muted,
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
            )
            DropdownMenuItem(
                text = { Text("Other (specify below)", color = colors.ink) },
                onClick = { onSelect("Other"); expanded = false },
            )
        }
    }
}

@HiltViewModel
class PublishToolViewModel @Inject constructor(
    @ApplicationContext private val context: Context,
    private val toolRepository: ToolRepository,
    private val uploadRepository: UploadRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val isSubmitting: Boolean = false,
        val error: String? = null,
        val publishedToolName: String? = null,
        val publishedLive: Boolean = true,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    val isSignedIn: Boolean get() = sessionManager.isSignedIn
    val isCompany: Boolean get() = sessionManager.user?.type == UserType.COMPANY

    fun dismissError() = _ui.update { it.copy(error = null) }

    /**
     * Resize+upload the banner (if any), then create the tool. Mirrors the web
     * `createTool()` payload: only name/tagline/description/category/image/
     * websiteUrl/priceInr/isPublished/tags are persisted server-side.
     */
    fun create(
        name: String,
        tagline: String,
        description: String,
        category: String,
        customCategory: String,
        websiteUrl: String?,
        priceInr: Int,
        tags: List<String>,
        imageUri: Uri?,
        isPublished: Boolean,
    ) {
        viewModelScope.launch {
            _ui.update { it.copy(isSubmitting = true, error = null) }
            // Resolve category: "Other" → user's custom category.
            val resolvedCategory = if (category == "Other" && customCategory.isNotEmpty()) customCategory else category
            val imageUrl = imageUri?.let { uri ->
                val bytes = withContext(Dispatchers.IO) { ImageUpload.resizeToJpegBytes(context, uri) } ?: return@let null
                runCatching { uploadRepository.upload(bytes, "tool-cover.jpg", "image/jpeg").url }.getOrNull()
            }
            val result = runCatching {
                toolRepository.create(
                    CreateToolPayload(
                        name = name,
                        tagline = tagline,
                        description = description,
                        category = resolvedCategory.ifEmpty { null },
                        image = imageUrl,
                        websiteUrl = websiteUrl,
                        priceInr = priceInr,
                        isPublished = isPublished,
                        tags = tags,
                    ),
                )
            }
            result.fold(
                onSuccess = { created ->
                    _ui.update { it.copy(isSubmitting = false, publishedToolName = created.name, publishedLive = isPublished) }
                },
                onFailure = { e ->
                    _ui.update { it.copy(isSubmitting = false, error = "Error publishing tool: ${e.message ?: "Please try again."}") }
                },
            )
        }
    }
}
