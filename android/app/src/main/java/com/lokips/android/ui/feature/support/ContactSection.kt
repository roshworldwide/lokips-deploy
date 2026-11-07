package com.lokips.android.ui.feature.support

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.SupportTicket
import com.lokips.android.data.model.SupportTicketType
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsPillButton
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.components.lokipsCard
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/** Send is enabled once the subject has 3 characters and the message 10 (the old New-ticket screen's rule). */
internal fun ticketReady(subject: String, message: String): Boolean =
    subject.trim().length >= 3 && message.trim().length >= 10

/** A callback needs a name of 2 and a phone number of 4 characters (the old Request-a-callback rule). */
internal fun callbackReady(name: String, phone: String): Boolean =
    name.trim().length >= 2 && phone.trim().length >= 4

/**
 * "Still need help?" — the whole Support area in one place under the Help Centre's
 * answers: write to the team, or ask for a call, then see your tickets. It replaced
 * four screens (Help Centre → Support hub → New ticket / Request a callback), so
 * getting help is a scroll, not a trip.
 *
 * The account's own email goes with a ticket, so there is no email field to fill.
 * Fields are `rememberSaveable`: scrolling away mid-sentence keeps what was typed.
 *
 * [initialType] preselects the category (Report a problem opens it on "Report a Bug").
 */
@Composable
internal fun ContactSection(
    initialType: SupportTicketType = SupportTicketType.GENERAL,
    support: SupportViewModel = hiltViewModel(),
    ticket: FileTicketViewModel = hiltViewModel(),
    callback: RequestCallbackViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val uriHandler = LocalUriHandler.current
    val tickets by support.ui.collectAsStateWithLifecycle()
    val ticketUi by ticket.ui.collectAsStateWithLifecycle()
    val callbackUi by callback.ui.collectAsStateWithLifecycle()

    var mode by rememberSaveable { mutableStateOf(0) }
    var typeIndex by rememberSaveable { mutableStateOf(TICKET_OPTIONS.indexOf(initialType).coerceAtLeast(0)) }
    var subject by rememberSaveable { mutableStateOf("") }
    var message by rememberSaveable { mutableStateOf("") }
    var name by rememberSaveable { mutableStateOf(callback.prefillName) }
    var phone by rememberSaveable { mutableStateOf(callback.prefillPhone) }
    var note by rememberSaveable { mutableStateOf("") }
    val type = TICKET_OPTIONS[typeIndex]

    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(
            modifier = Modifier.fillMaxWidth().lokipsCard(padding = 20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text("Still need help?", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
            Text(
                "Our team typically responds within 24–48 hours. For urgent issues, please describe your problem in detail.",
                style = LokipsType.sans(14),
                color = colors.muted,
            )
            Segments(listOf("Send a message", "Request a call"), mode) { mode = it }

            if (mode == 0) {
                TypePicker(type) { typeIndex = TICKET_OPTIONS.indexOf(it) }
                Text("This will be sent to ${type.destinationEmail()}", style = LokipsType.sans(12), color = colors.muted)
                LokipsTextField(subject, { subject = it }, placeholder = "Subject")
                LokipsTextField(message, { message = it }, placeholder = "Describe the issue", singleLine = false)
                ticketUi.error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }
                LokipsPillButton(
                    text = if (ticketUi.isSubmitting) "Sending…" else "Send message",
                    onClick = {
                        ticket.submit(type, subject, message) {
                            toast.show("Ticket submitted")
                            subject = ""
                            message = ""
                            support.load()
                        }
                    },
                    enabled = ticketReady(subject, message) && !ticketUi.isSubmitting,
                    modifier = Modifier.fillMaxWidth(),
                )
            } else if (!callback.isPhoneEligible) {
                // Phone support is a paid-plan perk (web ContactSupport.tsx:244-262).
                Text(
                    "Phone support is available for Lokips Portfolio and Bureaucrat subscribers only.",
                    style = LokipsType.sans(13),
                    color = colors.muted,
                )
            } else {
                LokipsTextField(name, { name = it }, placeholder = "Full name")
                LokipsTextField(phone, { phone = it }, placeholder = "Phone number", keyboardType = KeyboardType.Phone)
                LokipsTextField(note, { note = it }, placeholder = "Optional note for the team", singleLine = false)
                callbackUi.error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }
                LokipsPillButton(
                    text = if (callbackUi.isSubmitting) "Sending…" else "Request a call",
                    onClick = {
                        callback.submit(name, phone, note) {
                            toast.show("Callback requested")
                            note = ""
                        }
                    },
                    enabled = callbackReady(name, phone) && !callbackUi.isSubmitting,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }

        // Direct contacts — mirrors web ContactSupport.tsx:320-332.
        Text("You can also reach us directly:", style = LokipsType.sans(13), color = colors.muted, modifier = Modifier.padding(horizontal = 4.dp))
        listOf("General support" to "support@lokips.com", "Business enquiries" to "business@lokips.com").forEach { (label, email) ->
            Text(
                "$label — $email",
                style = LokipsType.sans(13),
                color = colors.blue,
                modifier = Modifier.clickable { uriHandler.openUri("mailto:$email") }.padding(horizontal = 4.dp, vertical = 2.dp),
            )
        }

        if (tickets.tickets.isNotEmpty()) {
            Text(
                "YOUR TICKETS",
                style = LokipsType.sans(12, FontWeight.SemiBold),
                color = colors.muted,
                modifier = Modifier.padding(start = 4.dp, top = 12.dp),
            )
            Column(Modifier.fillMaxWidth().lokipsCard(padding = 0.dp)) {
                tickets.tickets.forEachIndexed { i, t ->
                    if (i > 0) HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 16.dp))
                    TicketRow(t)
                }
            }
        }
    }
}

/** Two options as one pill-shaped switch: the chosen half is filled. */
@Composable
private fun Segments(options: List<String>, selected: Int, onSelect: (Int) -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(50))
            .border(1.dp, colors.border, RoundedCornerShape(50)),
    ) {
        options.forEachIndexed { i, label ->
            val on = i == selected
            Box(
                Modifier
                    .weight(1f)
                    .background(if (on) colors.blue else Color.Transparent)
                    .clickable { onSelect(i) }
                    .padding(vertical = 10.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    label,
                    style = LokipsType.sans(14, if (on) FontWeight.SemiBold else FontWeight.Medium),
                    color = if (on) colors.onBrand else colors.ink,
                )
            }
        }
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
            Text(selected.label(), style = LokipsType.sans(16), color = colors.ink, modifier = Modifier.weight(1f))
            Spacer(Modifier.size(6.dp))
            Icon(Icons.Filled.ArrowDropDown, "Category", tint = colors.muted)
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
internal val TICKET_OPTIONS: List<SupportTicketType> = listOf(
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

@Composable
private fun TicketRow(ticket: SupportTicket) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                ticket.subject,
                style = LokipsType.sans(14, FontWeight.SemiBold),
                color = colors.ink,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Spacer(Modifier.size(8.dp))
            StatusBadge(ticket.status)
        }
        Text(ticket.message, style = LokipsType.sans(13), color = colors.muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Text(RelativeTime.short(ticket.createdAt), style = LokipsType.sans(11), color = colors.muted)
    }
}

@Composable
private fun StatusBadge(status: String) {
    val colors = LokipsTheme.colors
    val color = when (status.lowercase()) {
        "open" -> colors.blue
        "in_progress", "in-progress" -> Color(0xFFFF7A00)
        "resolved", "closed" -> colors.success
        else -> colors.muted
    }
    Text(
        status.replaceFirstChar { it.uppercase() },
        style = LokipsType.sans(10, FontWeight.Bold),
        color = color,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(color.copy(alpha = 0.15f))
            .padding(horizontal = 6.dp, vertical = 2.dp),
    )
}
