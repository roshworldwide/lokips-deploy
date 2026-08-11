package com.lokips.android.ui.feature.services

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.data.model.LokipsService
import com.lokips.android.data.model.UserType
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsPillButton
import com.lokips.android.ui.components.PillKind
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Lokips Services — mirror of web `Services.tsx` list. A flat list of bookable
 * consulting/dev/registration services (the hardcoded [LokipsService.all]
 * client catalog). "View Details" opens the detail screen; the primary CTA opens
 * the booking flow directly. srv-4 ("AI for Everyone") is special-cased: every
 * entry point redirects to the external education site instead. srv-2
 * ("Incorporation Certificate") is company-only. PUSHED from the drawer, so a
 * back arrow.
 *
 * Physical/in-person services (App/Play 3.1.5(a)): booked here, paid offline —
 * NOT gated behind PURCHASES_ENABLED.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ServicesListScreen(
    onBack: () -> Unit,
    onOpenService: (String) -> Unit,
    vm: ServiceDetailViewModel = hiltViewModel(),
) {
    val toast = LocalToastController.current
    val context = LocalContext.current
    val currentUser = LocalCurrentUser.current
    val ui by vm.ui.collectAsStateWithLifecycle()
    var bookingService by remember { mutableStateOf<LokipsService?>(null) }

    LaunchedEffect(ui.toast) {
        ui.toast?.let { toast.show(it); vm.consumeToast() }
    }

    // Issue 1: "Incorporation Certificate" (srv-2) is a company-only benefit —
    // hide it from individual (and club) accounts. Mirrors the web filter.
    val isCompany = currentUser?.type == UserType.COMPANY
    val visibleServices = remember(isCompany) {
        if (isCompany) LokipsService.all else LokipsService.all.filter { it.id != "srv-2" }
    }

    // Issue 2: "AI for Everyone" (srv-4) is a redirect, not an in-app detail.
    // Every entry point (card tap / View Details / Apply Now) opens the external
    // education site in the browser instead of navigating to ServiceDetailScreen.
    val openEducation: () -> Unit = {
        runCatching {
            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(LokipsService.EDUCATION_URL)))
        }
        Unit
    }
    // srv-1 "Developer Help" redirects to its external site, same as srv-4.
    val openDeveloperHelp: () -> Unit = {
        runCatching {
            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(LokipsService.DEVELOPER_HELP_URL)))
        }
        Unit
    }

    ServicesListContent(
        services = visibleServices,
        onBack = onBack,
        onOpenService = { id ->
            when (id) {
                "srv-4" -> openEducation()
                "srv-1" -> openDeveloperHelp()
                else -> onOpenService(id)
            }
        },
        onPrimary = { service ->
            when (service.id) {
                "srv-4" -> openEducation()
                "srv-1" -> openDeveloperHelp()
                else -> bookingService = service
            }
        },
    )

    bookingService?.let { svc ->
        ServiceBookingSheet(
            service = svc,
            vm = vm,
            onDismiss = { bookingService = null },
            onBooked = { bookingService = null },
        )
    }
}

/**
 * STATELESS services list body — the "Services" top bar plus the scrollable
 * catalog of [ServiceCard]s (mirror of web `Services.tsx`). Stateless so the
 * screenshot test can render it directly. [onPrimary] receives the tapped
 * service so the VM-bound shell can route srv-4 to detail vs. open the sheet.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ServicesListContent(
    services: List<LokipsService> = LokipsService.all,
    onBack: () -> Unit = {},
    onOpenService: (String) -> Unit = {},
    onPrimary: (LokipsService) -> Unit = {},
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
            items(services, key = { it.id }) { service ->
                ServiceCard(
                    service = service,
                    onViewDetails = { onOpenService(service.id) },
                    onPrimary = { onPrimary(service) },
                )
                HorizontalDivider(color = colors.border)
            }
        }
    }
}

@Composable
private fun ServiceCard(service: LokipsService, onViewDetails: () -> Unit, onPrimary: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            // A tap anywhere on the card opens its detail page. onViewDetails
            // routes external-redirect services (srv-4, srv-1) to the browser
            // and everything else to the in-app ServiceDetailScreen (issue #15).
            .clickable { onViewDetails() }
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(service.icon, style = LokipsType.sans(22))
            Text(service.name, style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
        }
        Text(service.shortDesc, style = LokipsType.sans(14), color = colors.muted)
        Row(
            verticalAlignment = Alignment.Bottom,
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
                onClick = onViewDetails,
                kind = PillKind.OUTLINE,
                height = 44.dp,
                modifier = Modifier.weight(1f),
            )
            LokipsPillButton(
                text = service.ctaLabel,
                onClick = onPrimary,
                kind = PillKind.FILLED,
                height = 44.dp,
                modifier = Modifier.weight(1f),
            )
        }
    }
}
