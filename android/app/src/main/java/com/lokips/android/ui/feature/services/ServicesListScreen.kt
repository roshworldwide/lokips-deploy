package com.lokips.android.ui.feature.services

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.lokips.android.data.model.LokipsService
import com.lokips.android.ui.components.LokipsPillButton
import com.lokips.android.ui.components.PillKind
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Lokips Services — port of iOS `ServicesView`. A flat list of bookable
 * consulting/dev/registration services (the hardcoded [LokipsService.all]
 * client catalog). Each card → detail. PUSHED from the drawer, so a back arrow.
 *
 * Physical/in-person services (App/Play 3.1.5(a)): booked here, paid offline —
 * NOT gated behind PURCHASES_ENABLED.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ServicesListScreen(
    onBack: () -> Unit,
    onOpenService: (String) -> Unit,
) {
    val colors = LokipsTheme.colors

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Services", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        LazyColumn(Modifier.fillMaxSize()) {
            items(LokipsService.all, key = { it.id }) { service ->
                ServiceCard(service = service, onOpen = { onOpenService(service.id) })
                HorizontalDivider(color = colors.border)
            }
        }
    }
}

@Composable
private fun ServiceCard(service: LokipsService, onOpen: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(service.icon, style = LokipsType.sans(22))
            Text(service.name, style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
        }
        Text(service.shortDesc, style = LokipsType.sans(14), color = colors.muted)
        Row(
            verticalAlignment = androidx.compose.ui.Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            if (service.price <= 0) {
                Text("FREE", style = LokipsType.sans(15, FontWeight.Bold), color = colors.success)
            } else {
                Text(service.priceLabel, style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
                Text(service.priceNote, style = LokipsType.sans(12), color = colors.muted)
            }
        }
        Row(
            modifier = Modifier.padding(top = 2.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            LokipsPillButton(
                text = "View Details",
                onClick = onOpen,
                kind = PillKind.OUTLINE,
                height = 44.dp,
                modifier = Modifier.weight(1f),
            )
            LokipsPillButton(
                text = service.ctaLabel,
                onClick = onOpen,
                kind = PillKind.FILLED,
                height = 44.dp,
                modifier = Modifier.weight(1f),
            )
        }
    }
}
