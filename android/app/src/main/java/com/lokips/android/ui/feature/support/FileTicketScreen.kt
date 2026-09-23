package com.lokips.android.ui.feature.support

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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.ArrowDropDown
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.data.model.SupportTicketType
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * New support ticket — port of iOS `FileTicketView`. Category picker + subject +
 * message; "Send" enabled once subject ≥ 3 and message ≥ 10 chars. PUSHED → back.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FileTicketScreen(
    onBack: () -> Unit,
    vm: FileTicketViewModel = hiltViewModel(),
) {
    val toast = LocalToastController.current
    val ui by vm.ui.collectAsStateWithLifecycle()

    FileTicketContent(
        prefillEmail = vm.prefillEmail,
        isSubmitting = ui.isSubmitting,
        error = ui.error,
        onBack = onBack,
        onSubmit = { type, subject, message ->
            vm.submit(type, subject, message) { toast.show("Ticket submitted"); onBack() }
        },
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun FileTicketContent(
    prefillEmail: String,
    isSubmitting: Boolean,
    error: String?,
    onBack: () -> Unit,
    onSubmit: (SupportTicketType, String, String) -> Unit,
    initialType: SupportTicketType = SupportTicketType.GENERAL,
    initialSubject: String = "",
    initialMessage: String = "",
) {
    val colors = LokipsTheme.colors

    var type by remember { mutableStateOf(initialType) }
    var email by remember { mutableStateOf(prefillEmail) }
    var subject by remember { mutableStateOf(initialSubject) }
    var message by remember { mutableStateOf(initialMessage) }

    val emailValid = email.trim().let { it.contains("@") && it.contains(".") }
    val canSubmit = emailValid && subject.trim().length >= 3 && message.trim().length >= 10 && !isSubmitting

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("New ticket", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            actions = {
                if (isSubmitting) {
                    CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(20.dp).padding(end = 4.dp))
                } else {
                    Text(
                        "Send",
                        style = LokipsType.sans(16, FontWeight.Bold),
                        color = if (canSubmit) colors.blue else colors.muted,
                        modifier = Modifier
                            .clickable(enabled = canSubmit) {
                                onSubmit(type, subject, message)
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
            FieldGroup("Category") {
                TypePicker(type) { type = it }
                Text(
                    "This will be sent to ${type.destinationEmail()}",
                    style = LokipsType.sans(12),
                    color = colors.muted,
                )
            }
            FieldGroup("Your email address") {
                LokipsTextField(
                    email,
                    { email = it },
                    placeholder = "you@example.com",
                    keyboardType = KeyboardType.Email,
                )
            }
            FieldGroup("Subject") {
                LokipsTextField(subject, { subject = it }, placeholder = "One-line summary")
            }
            FieldGroup("Message") {
                LokipsTextField(message, { message = it }, placeholder = "Describe the issue", singleLine = false)
            }
            error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }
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

@Composable
private fun TypePicker(selected: SupportTicketType, onSelect: (SupportTicketType) -> Unit) {
    val colors = LokipsTheme.colors
    var expanded by remember { mutableStateOf(false) }
    Box {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(8.dp))
                .background(colors.surface)
                .border(1.dp, colors.border, RoundedCornerShape(8.dp))
                .clickable { expanded = true }
                .padding(horizontal = 12.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(selected.label(), style = LokipsType.sans(17), color = colors.ink, modifier = Modifier.weight(1f))
            Spacer(Modifier.size(6.dp))
            Icon(Icons.Filled.ArrowDropDown, "Type", tint = colors.muted)
        }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            TICKET_OPTIONS.forEach { t ->
                DropdownMenuItem(
                    text = { Text((if (t == selected) "✓ " else "") + t.label(), color = colors.ink) },
                    onClick = { expanded = false; onSelect(t) },
                )
            }
        }
    }
}

/**
 * The five selectable request types, matching web `ticketOptions`
 * (ContactSupport.tsx:27-33). SUPPORT is intentionally excluded.
 */
private val TICKET_OPTIONS: List<SupportTicketType> = listOf(
    SupportTicketType.GENERAL,
    SupportTicketType.BUG,
    SupportTicketType.ACCOUNT,
    SupportTicketType.BILLING,
    SupportTicketType.BUSINESS,
)

/** Web `ticketOptions` labels (ContactSupport.tsx:27-33). */
private fun SupportTicketType.label(): String = when (this) {
    SupportTicketType.GENERAL -> "General Support"
    SupportTicketType.BUG -> "Report a Bug"
    SupportTicketType.ACCOUNT -> "Account Issue"
    SupportTicketType.BILLING -> "Billing / Subscription"
    SupportTicketType.BUSINESS -> "Business Enquiry"
    SupportTicketType.SUPPORT -> "General Support"
}

/** Destination inbox — business@ for a Business Enquiry, otherwise support@. */
private fun SupportTicketType.destinationEmail(): String =
    if (this == SupportTicketType.BUSINESS) "business@lokips.com" else "support@lokips.com"
