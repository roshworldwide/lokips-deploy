package com.lokips.android.ui.feature.profile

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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/** Edit the signed-in user's profile — port of iOS `EditProfileView`. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EditProfileScreen(
    onClose: () -> Unit,
    viewModel: EditProfileViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val ui by viewModel.ui.collectAsStateWithLifecycle()

    val avatarPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { it?.let(viewModel::pickAvatar) }
    val bannerPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { it?.let(viewModel::pickBanner) }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Edit profile", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = { IconButton(onClick = onClose) { Text("Cancel", style = LokipsType.sans(15), color = colors.ink, modifier = Modifier.padding(start = 8.dp)) } },
            actions = {
                Box(Modifier.padding(end = 16.dp).clickable(enabled = !ui.isSubmitting && !ui.uploading) { viewModel.save(onClose) }) {
                    if (ui.isSubmitting) CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                    else Text("Save", style = LokipsType.sans(15, FontWeight.Bold), color = colors.blue)
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )

        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            // Banner + overlapping avatar, both tappable to change
            Box(Modifier.fillMaxWidth().height(150.dp).clickable { bannerPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }) {
                if (!ui.bannerUrl.isNullOrBlank()) {
                    AsyncImage(ui.bannerUrl, null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                } else {
                    Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(colors.blue.copy(alpha = 0.25f), colors.blue.copy(alpha = 0.08f)))))
                }
                Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.18f)), Alignment.Center) {
                    Icon(Icons.Filled.PhotoCamera, null, tint = Color.White, modifier = Modifier.size(22.dp))
                }
                Box(Modifier.align(Alignment.BottomStart).offset(x = 16.dp, y = 48.dp).clickable { avatarPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }) {
                    Box(Modifier.clip(CircleShape).border(4.dp, colors.background, CircleShape)) {
                        UserAvatar(ui.name, ui.avatarUrl, size = 96.dp)
                    }
                    Box(Modifier.size(96.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.3f)), Alignment.Center) {
                        Icon(Icons.Filled.PhotoCamera, null, tint = Color.White, modifier = Modifier.size(18.dp))
                    }
                }
            }
            Box(Modifier.height(52.dp))

            Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
                Labeled("Name", counter = "${ui.name.length}/50") { LokipsTextField(ui.name, viewModel::setName, placeholder = "Your name") }
                Labeled("Bio", counter = "${ui.bio.length}/160") { LokipsTextField(ui.bio, viewModel::setBio, placeholder = "Tell us about yourself", singleLine = false) }
                Labeled("Location") { LokipsTextField(ui.location, viewModel::setLocation, placeholder = "Where are you based?") }
                Labeled("Website") { LokipsTextField(ui.website, viewModel::setWebsite, placeholder = "https://yourwebsite.com", keyboardType = KeyboardType.Uri) }

                Text("Professional", style = LokipsType.sans(17, FontWeight.Bold), color = colors.ink, modifier = Modifier.padding(top = 4.dp))
                Labeled("Tagline") { LokipsTextField(ui.tagline, viewModel::setTagline, placeholder = "A short headline") }
                Labeled("Current role") { LokipsTextField(ui.currentRole, viewModel::setCurrentRole, placeholder = "e.g. Android Engineer") }
                Labeled("Company") { LokipsTextField(ui.professionalCompany, viewModel::setCompany, placeholder = "Where you work") }
                Labeled("Industry") { LokipsTextField(ui.industry, viewModel::setIndustry, placeholder = "e.g. Technology") }

                ToggleRow("Open to work", ui.openToWork, viewModel::setOpenToWork)
                ToggleRow("Hiring", ui.isHiring, viewModel::setHiring)

                ui.error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }
            }
            Box(Modifier.height(32.dp))
        }
    }
}

@Composable
private fun Labeled(label: String, counter: String? = null, content: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
        content()
        if (counter != null) Text(counter, style = LokipsType.sans(12), color = colors.muted, textAlign = TextAlign.End, modifier = Modifier.fillMaxWidth())
    }
}

@Composable
private fun ToggleRow(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    val colors = LokipsTheme.colors
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = LokipsType.sans(16), color = colors.ink, modifier = Modifier.weight(1f))
        Switch(checked = checked, onCheckedChange = onChange, colors = SwitchDefaults.colors(checkedTrackColor = colors.blue, checkedThumbColor = Color.White))
    }
}
