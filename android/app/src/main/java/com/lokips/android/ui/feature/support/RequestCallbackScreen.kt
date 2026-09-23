package com.lokips.android.ui.feature.support

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsPillButton
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.components.lokipsCard
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Brief callback-request form — port of iOS `RequestCallbackView`. Prefills name
 * + phone from the session; "Send" enabled once name ≥ 2 and phone ≥ 4 chars.
 * PUSHED → back arrow.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RequestCallbackScreen(
    onBack: () -> Unit,
    vm: RequestCallbackViewModel = hiltViewModel(),
) {
    val toast = LocalToastController.current
    val ui by vm.ui.collectAsStateWithLifecycle()

    RequestCallbackContent(
        prefillName = vm.prefillName,
        prefillPhone = vm.prefillPhone,
        eligible = vm.isPhoneEligible,
        isSubmitting = ui.isSubmitting,
        error = ui.error,
        onBack = onBack,
        onSubmit = { name, phone, note ->
            vm.submit(name, phone, note) { toast.show("Callback requested"); onBack() }
        },
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun RequestCallbackContent(
    prefillName: String,
    prefillPhone: String,
    eligible: Boolean,
    isSubmitting: Boolean,
    error: String?,
    onBack: () -> Unit,
    onSubmit: (String, String, String) -> Unit,
    initialNote: String = "",
) {
    val colors = LokipsTheme.colors

    var name by remember { mutableStateOf(prefillName) }
    var phone by remember { mutableStateOf(prefillPhone) }
    var note by remember { mutableStateOf(initialNote) }

    val canSubmit = eligible && name.trim().length >= 2 && phone.trim().length >= 4 && !isSubmitting

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Request a callback", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            actions = {
                if (!eligible) {
                    // No Send action for ineligible users.
                } else if (isSubmitting) {
                    CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(20.dp).padding(end = 4.dp))
                } else {
                    Text(
                        "Send",
                        style = LokipsType.sans(16, FontWeight.Bold),
                        color = if (canSubmit) colors.blue else colors.muted,
                        modifier = Modifier
                            .clickable(enabled = canSubmit) {
                                onSubmit(name, phone, note)
                            }
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                    )
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (!eligible) {
                // Locked state — mirrors web ContactSupport.tsx:244-262.
                Column(
                    modifier = Modifier.fillMaxWidth().lokipsCard(),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text(
                        "Request a Call Back",
                        style = LokipsType.sans(16, FontWeight.SemiBold),
                        color = colors.ink,
                    )
                    LokipsPillButton(
                        text = "Request Call Back",
                        onClick = {},
                        enabled = false,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Text(
                        "Phone support is available for Lokips Portfolio and Bureaucrate subscribers only.",
                        style = LokipsType.sans(13),
                        color = colors.muted,
                    )
                }
            } else {
                FieldGroup("Your details") {
                    LokipsTextField(name, { name = it }, placeholder = "Full name")
                    LokipsTextField(phone, { phone = it }, placeholder = "Phone number", keyboardType = KeyboardType.Phone)
                }
                FieldGroup("What's this about?") {
                    LokipsTextField(note, { note = it }, placeholder = "Optional note for the team", singleLine = false)
                }
                error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }
            }
        }
    }
}

@Composable
private fun FieldGroup(title: String, content: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title.uppercase(), style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
        content()
    }
}
