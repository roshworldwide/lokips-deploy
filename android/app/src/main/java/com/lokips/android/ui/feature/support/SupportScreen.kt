package com.lokips.android.ui.feature.support

import androidx.compose.foundation.background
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.HelpOutline
import androidx.compose.material.icons.filled.Phone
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.SupportTicket
import com.lokips.android.ui.components.lokipsCard
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Help & support hub — port of iOS `SupportView`. Two action rows (file a ticket,
 * request a callback) + the viewer's tickets. PUSHED → back arrow. The actions
 * navigate to their own pushed screens.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SupportScreen(
    onBack: () -> Unit,
    onFileTicket: () -> Unit,
    onRequestCallback: () -> Unit,
    vm: SupportViewModel = hiltViewModel(),
) {
    val ui by vm.ui.collectAsStateWithLifecycle()
    SupportContent(
        tickets = ui.tickets,
        isLoading = ui.isLoading,
        onBack = onBack,
        onFileTicket = onFileTicket,
        onRequestCallback = onRequestCallback,
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SupportContent(
    tickets: List<SupportTicket>,
    isLoading: Boolean,
    onBack: () -> Unit,
    onFileTicket: () -> Unit,
    onRequestCallback: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val uriHandler = LocalUriHandler.current

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Help & Support", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(vertical = 12.dp),
        ) {
            // Actions
            item {
                Column(Modifier.padding(horizontal = 16.dp)) {
                    Column(Modifier.fillMaxWidth().lokipsCard(padding = 0.dp)) {
                        ActionRow(Icons.AutoMirrored.Outlined.HelpOutline, "File a support ticket", onFileTicket)
                        HorizontalDivider(color = colors.border)
                        ActionRow(Icons.Filled.Phone, "Request a callback", onRequestCallback)
                    }
                    Text(
                        "Our team typically responds within 24–48 hours. For urgent issues, please describe your problem in detail.",
                        style = LokipsType.sans(12),
                        color = colors.muted,
                        modifier = Modifier.padding(horizontal = 4.dp, vertical = 8.dp),
                    )

                    // Direct contacts — mirrors web ContactSupport.tsx:320-332.
                    Spacer(Modifier.size(8.dp))
                    Text(
                        "You can also reach us directly:",
                        style = LokipsType.sans(13),
                        color = colors.muted,
                        modifier = Modifier.padding(horizontal = 4.dp),
                    )
                    Spacer(Modifier.size(6.dp))
                    Text(
                        "General support — support@lokips.com",
                        style = LokipsType.sans(13),
                        color = colors.blue,
                        modifier = Modifier
                            .clickable { uriHandler.openUri("mailto:support@lokips.com") }
                            .padding(horizontal = 4.dp, vertical = 2.dp),
                    )
                    Text(
                        "Business enquiries — business@lokips.com",
                        style = LokipsType.sans(13),
                        color = colors.blue,
                        modifier = Modifier
                            .clickable { uriHandler.openUri("mailto:business@lokips.com") }
                            .padding(horizontal = 4.dp, vertical = 2.dp),
                    )
                }
            }

            // Tickets header
            item {
                Text(
                    "YOUR TICKETS",
                    style = LokipsType.sans(12, FontWeight.SemiBold),
                    color = colors.muted,
                    modifier = Modifier.padding(start = 20.dp, top = 12.dp, bottom = 6.dp),
                )
            }

            when {
                isLoading && tickets.isEmpty() -> item {
                    Box(Modifier.fillMaxWidth().padding(24.dp), Alignment.Center) {
                        CircularProgressIndicator(color = colors.blue)
                    }
                }
                tickets.isEmpty() -> item {
                    Text(
                        "No tickets yet.",
                        style = LokipsType.sans(13),
                        color = colors.muted,
                        modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp),
                    )
                }
                else -> items(tickets, key = { it.id }) { ticket ->
                    TicketRow(ticket)
                    HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 16.dp))
                }
            }
        }
    }
}

@Composable
private fun ActionRow(icon: ImageVector, label: String, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() }
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(icon, null, tint = colors.blue, modifier = Modifier.size(20.dp))
        Text(label, style = LokipsType.sans(15), color = colors.ink)
    }
}

@Composable
private fun TicketRow(ticket: SupportTicket) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(ticket.subject, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
            Spacer(Modifier.weight(1f))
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
