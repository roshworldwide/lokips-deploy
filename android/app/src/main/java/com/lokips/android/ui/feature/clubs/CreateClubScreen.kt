package com.lokips.android.ui.feature.clubs

import android.content.Context
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.Upload
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.lokips.android.core.common.ImageUpload
import com.lokips.android.data.model.Club
import com.lokips.android.data.model.CreateClubPayload
import com.lokips.android.data.repository.ClubRepository
import com.lokips.android.data.repository.UploadRepository
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsPillButton
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.components.PillKind
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import javax.inject.Inject

// The 14 fixed categories from web CreateClub.tsx `categories`.
private val CLUB_CATEGORIES = listOf(
    "Technology", "Business", "Art", "Finance", "Gaming", "Sports",
    "Entertainment", "Science", "Education", "Health", "Travel", "Food",
    "Music", "Other",
)

// The 7 fixed locations from web CreateClub.tsx `locations`.
private val CLUB_LOCATIONS = listOf(
    "Global", "Asia", "Europe", "North America", "South America", "Africa", "Oceania",
)

private data class Validation(val valid: Boolean, val message: String)

/** Port of web `validateClubName`: 3-50 chars, no special chars, not only numbers. */
private fun validateClubName(name: String): Validation {
    val t = name.trim()
    if (t.length < 3 || t.length > 50) {
        return Validation(false, "Club name must be 3-50 characters.")
    }
    if (Regex("[@#$%^*!?/\\\\|{}\\[\\]()=+~`<>:;\"]").containsMatchIn(t)) {
        return Validation(
            false,
            "Club name contains invalid characters. Special characters like @, #, $, etc. are not allowed.",
        )
    }
    if (Regex("^\\d+$").matches(t)) {
        return Validation(false, "Club name cannot be only numbers.")
    }
    return Validation(true, "")
}

/** Port of web `validateClubId`: `^[a-z][a-z0-9_-]{2,29}$`. */
private fun validateClubId(clubId: String): Validation {
    return if (Regex("^[a-z][a-z0-9_-]{2,29}$").matches(clubId)) {
        Validation(true, "")
    } else {
        Validation(
            false,
            "Club ID must be 3-30 characters. Only lowercase letters, numbers, underscores, and hyphens allowed. Must start with a letter.",
        )
    }
}

/** Port of web `generateClubId`. */
private fun generateClubId(clubName: String): String {
    return clubName
        .lowercase()
        .trim()
        .replace(Regex("[^a-z0-9\\s-]"), "")
        .replace(Regex("\\s+"), "-")
        .replace(Regex("-+"), "-")
        .take(30)
}

/** Port of web `validateRules`: min 20 / max 1000 chars. */
private fun validateRules(rules: String): Validation {
    val t = rules.trim()
    if (t.length < 20) {
        return Validation(false, "Club rules must be at least 20 characters. Set clear guidelines for your community.")
    }
    if (t.length > 1000) {
        return Validation(false, "Club rules cannot exceed 1000 characters.")
    }
    return Validation(true, "")
}

/**
 * Form to create a new club — mirrors the web `CreateClub.tsx` page (STEP 1-4).
 * On success it shows a confirmation modal, then navigates into the new club's
 * detail via [onCreated] (parent wires this to push ClubDetail and pop the form).
 *
 * Note: Club ID, Rules, Location and Website are UI-only fields on web (they are
 * not sent in the createClub payload and the backend has no columns for them);
 * this screen mirrors that — they are validated/collected but not persisted.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun CreateClubScreen(
    onBack: () -> Unit,
    onCreated: (Club) -> Unit,
    viewModel: CreateClubViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val ui by viewModel.ui.collectAsStateWithLifecycle()

    var showDiscardDialog by remember { mutableStateOf(false) }

    // On success: show the confirmation modal, then auto-redirect after 3s.
    LaunchedEffect(ui.created) {
        val club = ui.created ?: return@LaunchedEffect
        delay(3000)
        onCreated(club)
    }

    val requestCancel = {
        if (viewModel.hasFormData(ui)) showDiscardDialog = true else onBack()
    }

    val avatarPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { it?.let(viewModel::pickAvatar) }
    val bannerPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { it?.let(viewModel::pickBanner) }

    // Tag helper — validation/toasts live here where the toast controller exists.
    fun addTag(raw: String) {
        var tag = raw.trim().replace(",", "")
        if (tag.isEmpty()) return
        if (!tag.startsWith("#")) tag = "#$tag"
        tag = "#" + tag.substring(1).replace(Regex("[^a-zA-Z0-9_]"), "")
        if (tag.length < 3) {
            toast.show("Tag must be at least 2 characters (excluding #).")
            return
        }
        if (ui.tags.size >= 5) {
            toast.show("Maximum 5 tags allowed.")
            return
        }
        if (ui.tags.contains(tag)) {
            toast.show("Tag already added.")
            return
        }
        viewModel.setTags(ui.tags + tag)
        viewModel.setTagInput("")
    }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Create Your Club", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = requestCancel) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back to Clubs", tint = colors.ink)
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        CreateClubContent(
            ui = ui,
            canSubmit = viewModel.canSubmit(ui),
            onSetName = viewModel::setName,
            onSetClubId = viewModel::setClubId,
            onApplyClubIdSuggestion = viewModel::applyClubIdSuggestion,
            onSetDescription = viewModel::setDescription,
            onSetCategory = viewModel::setCategory,
            onSetTagInput = viewModel::setTagInput,
            onAddTag = { addTag(it) },
            onRemoveTag = { tag -> viewModel.setTags(ui.tags - tag) },
            onPickAvatar = {
                avatarPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            },
            onPickBanner = {
                bannerPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            },
            onSetVisibilityPrivate = viewModel::setVisibilityPrivate,
            onSetRules = viewModel::setRules,
            onSetLocation = viewModel::setLocation,
            onSetWebsite = viewModel::setWebsite,
            onCancel = requestCancel,
            onSubmit = viewModel::submit,
        )
    }

    // Discard dialog
    if (showDiscardDialog) {
        AlertDialog(
            onDismissRequest = { showDiscardDialog = false },
            containerColor = colors.background,
            title = { Text("Discard changes?", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink) },
            text = { Text("Your club won't be created.", style = LokipsType.sans(14), color = colors.muted) },
            confirmButton = {
                TextButton(onClick = { showDiscardDialog = false; onBack() }) {
                    Text("Discard", color = colors.error, style = LokipsType.sans(15, FontWeight.SemiBold))
                }
            },
            dismissButton = {
                TextButton(onClick = { showDiscardDialog = false }) {
                    Text("Keep editing", color = colors.ink, style = LokipsType.sans(15))
                }
            },
        )
    }

    // Success modal
    ui.created?.let { club ->
        AlertDialog(
            onDismissRequest = { onCreated(club) },
            containerColor = colors.background,
            title = {
                Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
                    Box(
                        Modifier.size(56.dp).clip(CircleShape).background(colors.blue.copy(alpha = 0.1f)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.Filled.Check, null, tint = colors.blue, modifier = Modifier.size(28.dp))
                    }
                    Spacer(Modifier.height(12.dp))
                    Text(
                        "Club Created Successfully! 🎉",
                        style = LokipsType.sans(20, FontWeight.Bold),
                        color = colors.ink,
                    )
                }
            },
            text = {
                Text(
                    "Your club ${club.name} has been created and is now live.",
                    style = LokipsType.sans(14),
                    color = colors.muted,
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                TextButton(onClick = { onCreated(club) }) {
                    Text("View Club", color = colors.blue, style = LokipsType.sans(15, FontWeight.SemiBold))
                }
            },
        )
    }
}

/**
 * Stateless create-club form body — everything below the top bar (STEP 1-4
 * fields, appearance uploads, privacy options and footer actions). Takes the
 * [CreateClubViewModel.UiState] plus event lambdas so it can be Roborazzi-rendered.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun CreateClubContent(
    ui: CreateClubViewModel.UiState,
    canSubmit: Boolean,
    onSetName: (String) -> Unit,
    onSetClubId: (String) -> Unit,
    onApplyClubIdSuggestion: (String) -> Unit,
    onSetDescription: (String) -> Unit,
    onSetCategory: (String) -> Unit,
    onSetTagInput: (String) -> Unit,
    onAddTag: (String) -> Unit,
    onRemoveTag: (String) -> Unit,
    onPickAvatar: () -> Unit,
    onPickBanner: () -> Unit,
    onSetVisibilityPrivate: (Boolean) -> Unit,
    onSetRules: (String) -> Unit,
    onSetLocation: (String) -> Unit,
    onSetWebsite: (String) -> Unit,
    onCancel: () -> Unit,
    onSubmit: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            Spacer(Modifier.height(4.dp))

            // Header
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("Create Your Club", style = LokipsType.sans(24, FontWeight.Bold), color = colors.ink)
                Text(
                    "Build a community around your passion",
                    style = LokipsType.sans(14),
                    color = colors.muted,
                )
            }

            // ---- STEP 1: Basic Information ----
            SectionLabel("STEP 1: Basic Information")

            Labeled("Club Name", required = true) {
                LokipsTextField(ui.name, onSetName, placeholder = "Enter club name", imeAction = ImeAction.Next)
                CharCount(ui.name.length, 50)
                if (ui.name.isNotEmpty()) {
                    val v = validateClubName(ui.name)
                    if (!v.valid) InlineError(v.message)
                }
            }

            Labeled(
                "Club ID",
                required = true,
                hint = "(unique, cannot be changed later)",
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("@", style = LokipsType.sans(18), color = colors.muted, modifier = Modifier.padding(end = 8.dp))
                    Box(Modifier.weight(1f)) {
                        LokipsTextField(ui.clubId, onSetClubId, placeholder = "club-id", imeAction = ImeAction.Next)
                    }
                }
                if (ui.clubId.isNotEmpty()) {
                    when {
                        ui.clubIdChecking -> Row(verticalAlignment = Alignment.CenterVertically) {
                            CircularProgressIndicator(color = colors.muted, strokeWidth = 2.dp, modifier = Modifier.size(14.dp))
                            Spacer(Modifier.width(8.dp))
                            Text("Checking availability...", style = LokipsType.sans(13), color = colors.muted)
                        }
                        !validateClubId(ui.clubId).valid -> InlineError(validateClubId(ui.clubId).message)
                        ui.clubIdAvailable == true -> Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Filled.Check, null, tint = colors.blue, modifier = Modifier.size(14.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Available", style = LokipsType.sans(13), color = colors.blue)
                        }
                        ui.clubIdAvailable == false -> Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Filled.Close, null, tint = colors.error, modifier = Modifier.size(14.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Already taken. Try:", style = LokipsType.sans(13), color = colors.error)
                            }
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                ui.clubIdSuggestions.forEach { s ->
                                    Text(
                                        "@$s",
                                        style = LokipsType.sans(13, FontWeight.SemiBold),
                                        color = colors.blue,
                                        modifier = Modifier.clickable { onApplyClubIdSuggestion(s) },
                                    )
                                }
                            }
                        }
                    }
                }
            }

            Labeled("Description", required = true) {
                MultilineField(
                    ui.description,
                    onSetDescription,
                    placeholder = "Describe your club's purpose and what members can expect...",
                )
                CharCount(ui.description.length, 500)
            }

            Labeled("Category", required = true) {
                PickerField(
                    value = ui.category,
                    placeholder = "Select a category",
                    options = CLUB_CATEGORIES,
                    onSelect = onSetCategory,
                )
            }

            Labeled("Tags (optional)", hint = "— max 5 tags") {
                TagInputField(
                    value = ui.tagInput,
                    onValueChange = { v ->
                        if (v.endsWith(",") || v.endsWith("\n")) {
                            onAddTag(v.dropLast(1))
                        } else {
                            onSetTagInput(v)
                        }
                    },
                    onSubmit = { onAddTag(ui.tagInput) },
                )
                if (ui.tags.isNotEmpty()) {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        ui.tags.forEach { tag ->
                            Row(
                                Modifier
                                    .clip(LokipsShapes.pill)
                                    .background(colors.blue.copy(alpha = 0.1f))
                                    .padding(horizontal = 12.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(tag, style = LokipsType.sans(13), color = colors.blue)
                                Spacer(Modifier.width(6.dp))
                                Icon(
                                    Icons.Filled.Close,
                                    "Remove $tag",
                                    tint = colors.blue,
                                    modifier = Modifier
                                        .size(14.dp)
                                        .clickable { onRemoveTag(tag) },
                                )
                            }
                        }
                    }
                }
            }

            // ---- STEP 2: Club Appearance ----
            SectionLabel("STEP 2: Club Appearance")

            Labeled("Club Avatar") {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        Modifier
                            .size(64.dp)
                            .clip(CircleShape)
                            .background(colors.surface)
                            .border(1.dp, colors.border, CircleShape)
                            .clickable { onPickAvatar() },
                        contentAlignment = Alignment.Center,
                    ) {
                        if (!ui.avatarUrl.isNullOrBlank()) {
                            UserAvatar(ui.name.ifBlank { "Club" }, ui.avatarUrl, size = 64.dp)
                        } else {
                            Icon(Icons.Filled.Upload, "Upload avatar", tint = colors.muted, modifier = Modifier.size(22.dp))
                        }
                    }
                    Spacer(Modifier.width(16.dp))
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text("Click to upload club icon", style = LokipsType.sans(14), color = colors.ink)
                        Text("Recommended: 200x200px, JPG/PNG", style = LokipsType.sans(12), color = colors.muted)
                    }
                }
            }

            Labeled("Banner Image") {
                Box(
                    Modifier
                        .fillMaxWidth()
                        .height(120.dp)
                        .clip(LokipsShapes.card)
                        .background(colors.surface)
                        .border(1.dp, colors.border, LokipsShapes.card)
                        .clickable { onPickBanner() },
                    contentAlignment = Alignment.Center,
                ) {
                    if (!ui.bannerUrl.isNullOrBlank()) {
                        AsyncImage(ui.bannerUrl, null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                    } else {
                        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Icon(Icons.Filled.Upload, "Upload banner", tint = colors.muted, modifier = Modifier.size(22.dp))
                            Text("Click to upload banner", style = LokipsType.sans(13), color = colors.muted)
                            Text("Recommended: 1500x500px", style = LokipsType.sans(12), color = colors.muted)
                        }
                    }
                }
            }

            // ---- STEP 3: Privacy & Access ----
            SectionLabel("STEP 3: Privacy & Access")

            Labeled("Club Visibility") {
                VisibilityOption(
                    selected = !ui.isPrivate,
                    icon = Icons.Filled.Public,
                    title = "Public Club",
                    bullets = listOf(
                        "Anyone can see the club page and read all posts",
                        "Member list is only visible to Owner and Admins",
                        "Anyone can join instantly by clicking \"Join\" (no approval)",
                        "Only joined members can create posts in the club",
                        "Non-members can see posts but CANNOT post, like, reply, or repost",
                    ),
                    onClick = { onSetVisibilityPrivate(false) },
                )
                Spacer(Modifier.height(10.dp))
                VisibilityOption(
                    selected = ui.isPrivate,
                    icon = Icons.Filled.Lock,
                    title = "Private Club",
                    bullets = listOf(
                        "Only approved members can see posts",
                        "Member list is only visible to Owner and Admins",
                        "Users must request to join — Owner/Admin approves or denies",
                        "Non-members see ONLY: club name, avatar, description, member count, and a message: \"This club is private. Request to join to see posts.\"",
                        "Once approved, members can see posts and create posts",
                    ),
                    onClick = { onSetVisibilityPrivate(true) },
                )
            }

            // ---- STEP 4: Rules & Guidelines (Required) ----
            SectionLabel("STEP 4: Rules & Guidelines (Required)")

            Labeled("Club Rules", required = true) {
                MultilineField(
                    ui.rules,
                    onSetRules,
                    placeholder = "Set rules for your community. Example:\n1. Be respectful to all members\n2. No spam or self-promotion\n3. Stay on topic\n4. No hate speech or harassment",
                    minHeight = 120.dp,
                )
                CharCount(ui.rules.length, 1000)
                if (ui.rules.isNotEmpty()) {
                    val v = validateRules(ui.rules)
                    if (!v.valid) InlineError(v.message)
                }
                Text(
                    "Good rules help maintain a healthy community. Include guidelines on behavior, content, and what's not allowed.",
                    style = LokipsType.sans(12),
                    color = colors.muted,
                )
            }

            Labeled("Location (Optional)") {
                PickerField(
                    value = ui.location,
                    placeholder = "Global",
                    options = CLUB_LOCATIONS,
                    onSelect = onSetLocation,
                )
                Text(
                    "Options: Global, Asia, Europe, North America, etc.",
                    style = LokipsType.sans(12),
                    color = colors.muted,
                )
            }

            Labeled("Website URL (Optional)") {
                LokipsTextField(
                    ui.website,
                    onSetWebsite,
                    placeholder = "https://",
                    keyboardType = KeyboardType.Uri,
                    imeAction = ImeAction.Done,
                )
            }

            HorizontalDivider(color = colors.border, modifier = Modifier.padding(top = 6.dp))

            // Footer: guidelines + actions
            Text(
                "By creating a club, you agree to our Community Guidelines",
                style = LokipsType.sans(12),
                color = colors.muted,
                modifier = Modifier.fillMaxWidth(),
            )
            ui.error?.let {
                Text(it, style = LokipsType.sans(13), color = colors.error, modifier = Modifier.fillMaxWidth())
            }
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                LokipsPillButton(
                    text = "Cancel",
                    onClick = onCancel,
                    kind = PillKind.OUTLINE,
                    modifier = Modifier.weight(1f),
                )
                Box(Modifier.weight(1f)) {
                    LokipsPillButton(
                        text = if (ui.isSubmitting) "Creating..." else "Create Club",
                        onClick = onSubmit,
                        enabled = canSubmit && !ui.isSubmitting,
                    )
                }
            }

            Spacer(Modifier.height(24.dp))
        }
}

@Composable
private fun SectionLabel(text: String) {
    val colors = LokipsTheme.colors
    Text(
        text.uppercase(),
        style = LokipsType.sans(12, FontWeight.SemiBold),
        color = colors.muted,
        modifier = Modifier.padding(top = 4.dp),
    )
}

@Composable
private fun Labeled(
    label: String,
    required: Boolean = false,
    hint: String? = null,
    content: @Composable () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(label, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
            if (required) Text(" *", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.error)
            if (hint != null) {
                Spacer(Modifier.width(6.dp))
                Text(hint, style = LokipsType.sans(12), color = colors.muted)
            }
        }
        content()
    }
}

@Composable
private fun CharCount(current: Int, max: Int) {
    val colors = LokipsTheme.colors
    val pct = if (max == 0) 0f else current.toFloat() / max * 100f
    val color = when {
        pct >= 90f -> colors.error
        pct >= 80f -> Color(0xFFEAB308) // yellow-500
        else -> colors.muted
    }
    Text(
        "$current/$max characters",
        style = LokipsType.sans(12),
        color = color,
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
private fun InlineError(message: String) {
    val colors = LokipsTheme.colors
    Text(message, style = LokipsType.sans(12), color = colors.error)
}

/** Multiline bordered input mirroring LokipsTextField styling. */
@Composable
private fun MultilineField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    minHeight: Dp = 96.dp,
) {
    val colors = LokipsTheme.colors
    Box(
        Modifier
            .fillMaxWidth()
            .heightIn(min = minHeight)
            .clip(LokipsShapes.input)
            .background(colors.surface)
            .border(1.dp, colors.border, LokipsShapes.input)
            .padding(horizontal = 12.dp, vertical = 12.dp),
    ) {
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            textStyle = TextStyle(fontFamily = InterFamily, fontSize = 15.sp, color = colors.ink),
            cursorBrush = SolidColor(colors.blue),
            modifier = Modifier.fillMaxWidth(),
        )
        if (value.isEmpty()) {
            Text(placeholder, style = TextStyle(fontFamily = InterFamily, fontSize = 15.sp), color = colors.muted)
        }
    }
}

/** Single-line tag entry — adds on IME "Done" as the Enter-key equivalent. */
@Composable
private fun TagInputField(
    value: String,
    onValueChange: (String) -> Unit,
    onSubmit: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Box(
        Modifier
            .fillMaxWidth()
            .clip(LokipsShapes.input)
            .background(colors.surface)
            .border(1.dp, colors.border, LokipsShapes.input)
            .padding(horizontal = 12.dp, vertical = 14.dp),
    ) {
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = true,
            textStyle = TextStyle(fontFamily = InterFamily, fontSize = 17.sp, color = colors.ink),
            cursorBrush = SolidColor(colors.blue),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
            keyboardActions = KeyboardActions(onDone = { onSubmit() }),
            modifier = Modifier.fillMaxWidth(),
        )
        if (value.isEmpty()) {
            Text(
                "Type a tag and press Enter...",
                style = TextStyle(fontFamily = InterFamily, fontSize = 17.sp),
                color = colors.muted,
            )
        }
    }
}

/** Dropdown picker mirroring a web `<select>`. */
@Composable
private fun PickerField(
    value: String,
    placeholder: String,
    options: List<String>,
    onSelect: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    var expanded by remember { mutableStateOf(false) }
    Box {
        Row(
            Modifier
                .fillMaxWidth()
                .clip(LokipsShapes.input)
                .background(colors.surface)
                .border(1.dp, colors.border, LokipsShapes.input)
                .clickable { expanded = true }
                .padding(horizontal = 12.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                value.ifBlank { placeholder },
                style = LokipsType.sans(17),
                color = if (value.isBlank()) colors.muted else colors.ink,
                modifier = Modifier.weight(1f),
            )
            Icon(Icons.Filled.ArrowDropDown, "Select", tint = colors.muted)
        }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            options.forEach { opt ->
                DropdownMenuItem(
                    text = { Text((if (opt == value) "✓ " else "") + opt, color = colors.ink) },
                    onClick = { expanded = false; onSelect(opt) },
                )
            }
        }
    }
}

/** Selectable Public/Private option card with bullet list. */
@Composable
private fun VisibilityOption(
    selected: Boolean,
    icon: ImageVector,
    title: String,
    bullets: List<String>,
    onClick: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .clip(LokipsShapes.card)
            .background(if (selected) colors.blue.copy(alpha = 0.06f) else colors.surface)
            .border(
                width = if (selected) 2.dp else 1.dp,
                color = if (selected) colors.blue else colors.border,
                shape = LokipsShapes.card,
            )
            .clickable(onClick = onClick)
            .padding(14.dp),
    ) {
        Box(
            Modifier
                .padding(top = 2.dp)
                .size(18.dp)
                .clip(CircleShape)
                .border(2.dp, if (selected) colors.blue else colors.border, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            if (selected) {
                Box(Modifier.size(9.dp).clip(CircleShape).background(colors.blue))
            }
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(icon, null, tint = colors.ink, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(8.dp))
                Text(title, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
            }
            bullets.forEach { b ->
                Row {
                    Text("•  ", style = LokipsType.sans(12), color = colors.muted)
                    Text(b, style = LokipsType.sans(12), color = colors.muted)
                }
            }
        }
    }
}

@HiltViewModel
class CreateClubViewModel @Inject constructor(
    @ApplicationContext private val context: Context,
    private val clubRepository: ClubRepository,
    private val uploadRepository: UploadRepository,
) : ViewModel() {

    data class UiState(
        val name: String = "",
        val clubId: String = "",
        val clubIdTouched: Boolean = false,
        val clubIdChecking: Boolean = false,
        val clubIdAvailable: Boolean? = null,
        val clubIdSuggestions: List<String> = emptyList(),
        val description: String = "",
        val category: String = "",
        val isPrivate: Boolean = false,
        val requiresApproval: Boolean = false,
        val tagInput: String = "",
        val tags: List<String> = emptyList(),
        val rules: String = "",
        val location: String = "Global",
        val website: String = "",
        val avatarUrl: String? = null,
        val bannerUrl: String? = null,
        val uploading: Boolean = false,
        val isSubmitting: Boolean = false,
        val error: String? = null,
        val created: Club? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var clubIdCheckJob: Job? = null

    fun setName(v: String) {
        if (v.length > 50) return
        _ui.update { st ->
            val newId = if (!st.clubIdTouched && v.isNotBlank()) {
                generateClubId(v).ifEmpty { st.clubId }
            } else {
                st.clubId
            }
            st.copy(name = v, clubId = newId)
        }
        if (!_ui.value.clubIdTouched) scheduleClubIdCheck()
    }

    fun setClubId(v: String) {
        val lower = v.lowercase().take(30)
        _ui.update { it.copy(clubId = lower, clubIdTouched = true) }
        scheduleClubIdCheck()
    }

    fun applyClubIdSuggestion(s: String) = setClubId(s)

    private fun scheduleClubIdCheck() {
        clubIdCheckJob?.cancel()
        val id = _ui.value.clubId
        if (id.isBlank() || !validateClubId(id).valid) {
            _ui.update { it.copy(clubIdChecking = false, clubIdAvailable = null, clubIdSuggestions = emptyList()) }
            return
        }
        _ui.update { it.copy(clubIdChecking = true) }
        clubIdCheckJob = viewModelScope.launch {
            delay(500)
            // `GET /clubs/availability` slugifies server-side and hands back the
            // first free variants. If the check itself fails we let the ID
            // through rather than blocking submission on a flaky network — the
            // create call is the real authority and 409s on a collision.
            val result = runCatching { clubRepository.checkNameAvailability(id) }.getOrNull()
            _ui.update {
                it.copy(
                    clubIdChecking = false,
                    clubIdAvailable = result?.available ?: true,
                    clubIdSuggestions = result?.suggestions.orEmpty(),
                )
            }
        }
    }

    fun setDescription(v: String) = _ui.update { it.copy(description = v.take(500)) }
    fun setCategory(v: String) = _ui.update { it.copy(category = v) }
    fun setRules(v: String) = _ui.update { it.copy(rules = v.take(1000)) }
    fun setLocation(v: String) = _ui.update { it.copy(location = v) }
    fun setWebsite(v: String) = _ui.update { it.copy(website = v) }
    fun setVisibilityPrivate(v: Boolean) = _ui.update { it.copy(isPrivate = v, requiresApproval = v) }
    fun setTagInput(v: String) = _ui.update { it.copy(tagInput = v) }
    fun setTags(v: List<String>) = _ui.update { it.copy(tags = v) }

    fun hasFormData(s: UiState): Boolean =
        s.name.isNotEmpty() || s.description.isNotEmpty() || s.category.isNotEmpty() ||
            s.tags.isNotEmpty() || s.avatarUrl != null || s.bannerUrl != null ||
            s.rules.isNotEmpty() || s.website.isNotEmpty()

    /** Mirrors web `isFormValid`: name, id (available), description, category, rules. */
    fun canSubmit(state: UiState): Boolean =
        validateClubName(state.name).valid &&
            validateClubId(state.clubId).valid &&
            state.clubIdAvailable == true &&
            state.description.trim().length in 1..500 &&
            state.category.isNotEmpty() &&
            validateRules(state.rules).valid

    fun pickAvatar(uri: Uri) = upload(uri) { url -> _ui.update { it.copy(avatarUrl = url) } }
    fun pickBanner(uri: Uri) = upload(uri) { url -> _ui.update { it.copy(bannerUrl = url) } }

    private fun upload(uri: Uri, onUrl: (String) -> Unit) {
        _ui.update { it.copy(uploading = true, error = null) }
        viewModelScope.launch {
            val bytes = withContext(Dispatchers.IO) { ImageUpload.resizeToJpegBytes(context, uri) }
            val url = bytes?.let {
                runCatching { uploadRepository.upload(it, "image.jpg", "image/jpeg").url }.getOrNull()
            }
            _ui.update {
                if (url != null) {
                    onUrl(url)
                    it.copy(uploading = false)
                } else {
                    it.copy(uploading = false, error = "Image upload failed.")
                }
            }
        }
    }

    fun submit() {
        val s = _ui.value
        if (!canSubmit(s) || s.isSubmitting) return
        viewModelScope.launch {
            _ui.update { it.copy(isSubmitting = true, error = null) }
            // Strip the leading # each chip carries (web `tags.map(t => t.replace(/^#/, ''))`).
            val tags = s.tags.map { it.removePrefix("#") }.filter { it.isNotEmpty() }
            val payload = CreateClubPayload(
                name = s.name.trim(),
                description = s.description.trim(),
                category = s.category.takeIf { it.isNotEmpty() },
                isPrivate = s.isPrivate,
                requiresApproval = s.isPrivate,
                avatar = s.avatarUrl,
                banner = s.bannerUrl,
                // The form has always collected rules; until `clubs.rules`
                // existed they were dropped on the floor at submit.
                rules = s.rules.trim(),
                tags = tags,
            )
            val result = runCatching { clubRepository.create(payload) }
            result
                .onSuccess { club -> _ui.update { it.copy(isSubmitting = false, created = club) } }
                .onFailure { e -> _ui.update { it.copy(isSubmitting = false, error = e.message ?: "Couldn't create club.") } }
        }
    }
}
