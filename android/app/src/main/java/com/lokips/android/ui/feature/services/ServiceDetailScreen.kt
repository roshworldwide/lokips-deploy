package com.lokips.android.ui.feature.services

import androidx.compose.foundation.background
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccessTime
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.CurrencyRupee
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.data.model.LokipsService
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsPillButton
import com.lokips.android.ui.components.PillKind
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Service detail — port of iOS `ServiceDetailView`. VM-bound shell that delegates
 * to the stateless [ServiceDetailContent] (which the screenshot test renders
 * directly). Bottom CTA opens the booking sheet. PUSHED → back arrow.
 *
 * Real-world service (App/Play 3.1.5(a)): the Book/Get-Started CTA + booking form
 * are allowed and NOT gated behind PURCHASES_ENABLED.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ServiceDetailScreen(
    serviceId: String,
    onBack: () -> Unit,
    vm: ServiceDetailViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val service = remember(serviceId) { LokipsService.byId(serviceId) }
    var showBooking by remember { mutableStateOf(false) }
    val ui by vm.ui.collectAsStateWithLifecycle()

    LaunchedEffect(ui.toast) {
        ui.toast?.let { toast.show(it); vm.consumeToast() }
    }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Service", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.Filled.Close, "Close", tint = colors.ink) }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        if (service == null) {
            Box(Modifier.fillMaxSize(), Alignment.Center) {
                Text("Service not found", style = LokipsType.sans(15), color = colors.muted)
            }
            return@Column
        }

        Box(Modifier.weight(1f)) {
            ServiceDetailContent(service = service)
        }

        // safeAreaInset(.bottom) — pinned CTA.
        HorizontalDivider(color = colors.border)
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .background(colors.background)
                .padding(horizontal = 20.dp, vertical = 10.dp),
        ) {
            LokipsPillButton(
                text = if (service.price <= 0) "Get Started" else "Book Now",
                onClick = { showBooking = true },
                kind = PillKind.FILLED,
            )
        }
    }

    if (service != null && showBooking) {
        ServiceBookingSheet(
            service = service,
            vm = vm,
            onDismiss = { showBooking = false },
            onBooked = { showBooking = false; onBack() },
        )
    }
}

/**
 * STATELESS service-detail body — every datum arrives as a param so the
 * screenshot test can render it directly. No VM / repo access. Mirrors the
 * scrollable body of iOS `ServiceDetailView`.
 */
@Composable
internal fun ServiceDetailContent(
    service: LokipsService,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    val howItWorks = listOf(
        "Submit your details below",
        "Our team reviews and reaches out (${service.responseTime.lowercase()})",
        "You get the service — pay securely with the expert",
    )
    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(service.icon, style = LokipsType.sans(40))
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(service.name, style = LokipsType.sans(22, FontWeight.Bold), color = colors.ink)
                if (service.tagline.isNotEmpty()) {
                    Text(service.tagline, style = LokipsType.sans(14), color = colors.muted)
                }
            }
        }

        // Price label — "FREE · note" or "₹x note".
        LabelRow(
            icon = Icons.Filled.CurrencyRupee,
            text = if (service.priceLabel == "FREE") "Free · ${service.priceNote}"
            else "${service.priceLabel} ${service.priceNote}",
            tint = colors.ink,
            weight = FontWeight.SemiBold,
        )
        LabelRow(
            icon = Icons.Filled.AccessTime,
            text = service.responseTime,
            tint = colors.muted,
            weight = FontWeight.Normal,
        )

        HorizontalDivider(color = colors.border)

        Text(service.shortDesc, style = LokipsType.sans(15), color = colors.ink)

        Text(
            "How it works",
            style = LokipsType.sans(16, FontWeight.Bold),
            color = colors.ink,
            modifier = Modifier.padding(top = 4.dp),
        )
        howItWorks.forEach { step ->
            Row(
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(Icons.Filled.Check, null, tint = colors.blue, modifier = Modifier.size(13.dp).padding(top = 2.dp))
                Text(step, style = LokipsType.sans(14), color = colors.muted)
            }
        }
    }
}

@Composable
private fun LabelRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    text: String,
    tint: androidx.compose.ui.graphics.Color,
    weight: FontWeight,
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(16.dp))
        Spacer(Modifier.size(0.dp))
        Text(text, style = LokipsType.sans(14, weight), color = tint)
    }
}
