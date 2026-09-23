package com.lokips.android.ui.feature.services

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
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
 * Service detail — mirror of web `ServiceDetailPage`. VM-bound shell that
 * delegates to the stateless [ServiceDetailContent]. Non-srv-4 services get a
 * pinned bottom Book/Get-Started CTA opening the booking sheet; srv-4
 * (AI for Everyone) shows the 3-track section whose Apply buttons open the
 * track application sheets. PUSHED → close arrow.
 *
 * Real-world service (App/Play 3.1.5(a)): the Book/Apply CTA + booking forms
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
    var applyTrack by remember { mutableStateOf<String?>(null) }
    val ui by vm.ui.collectAsStateWithLifecycle()

    LaunchedEffect(ui.toast) {
        ui.toast?.let { toast.show(it); vm.consumeToast() }
    }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text(service?.name ?: "Service", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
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
            ServiceDetailContent(service = service, onApplyTrack = { applyTrack = it })
        }

        // Sticky bottom CTA — not shown for srv-4 (AI section has its own Apply buttons).
        if (service.id != "srv-4") {
            HorizontalDivider(color = colors.border)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(colors.background)
                    .padding(horizontal = 20.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        if (service.price <= 0) "FREE" else service.priceLabel,
                        style = LokipsType.sans(22, FontWeight.Bold),
                        color = if (service.price <= 0) colors.success else colors.ink,
                    )
                    Text(service.priceNote, style = LokipsType.sans(11), color = colors.muted)
                }
                LokipsPillButton(
                    text = if (service.price <= 0) "Get Started →" else "Book Now →",
                    onClick = { showBooking = true },
                    kind = PillKind.FILLED,
                    modifier = Modifier.width(180.dp),
                )
            }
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

    val track = applyTrack
    if (service != null && track != null) {
        AiTrackSheet(
            track = track,
            vm = vm,
            onDismiss = { applyTrack = null },
            onBooked = { applyTrack = null },
        )
    }
}

/**
 * STATELESS service-detail body — mirror of the scrollable web `ServiceDetailPage`
 * marketing layout. [onApplyTrack] is only used by srv-4's AI section (opens a
 * track application sheet); it defaults to a no-op so the screenshot test can
 * render the content directly.
 */
@Composable
internal fun ServiceDetailContent(
    service: LokipsService,
    modifier: Modifier = Modifier,
    onApplyTrack: (String) -> Unit = {},
) {
    val colors = LokipsTheme.colors
    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(bottom = 24.dp),
    ) {
        // ── HERO ──
        Column(
            modifier = Modifier.padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // Category pill.
            Box(
                Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(colors.surface)
                    .padding(horizontal = 12.dp, vertical = 4.dp),
            ) {
                Text(service.category, style = LokipsType.sans(12), color = colors.muted)
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(service.icon, style = LokipsType.sans(40))
                Text(service.name, style = LokipsType.sans(24, FontWeight.Bold), color = colors.ink)
            }
            Text(service.tagline, style = LokipsType.sans(16), color = colors.muted)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                Text(
                    if (service.price <= 0) "FREE" else service.priceLabel,
                    style = LokipsType.sans(30, FontWeight.Bold),
                    color = if (service.price <= 0) colors.success else colors.ink,
                )
                Box(
                    Modifier.clip(RoundedCornerShape(8.dp)).background(colors.surface).padding(horizontal = 12.dp, vertical = 6.dp),
                ) {
                    Text(service.responseTime, style = LokipsType.sans(13), color = colors.muted)
                }
            }
        }
        HorizontalDivider(color = colors.border)

        if (service.id == "srv-4") {
            AiForEveryoneSection(onApply = onApplyTrack)
            return@Column
        }

        // ── THE PROBLEM (dark block) ──
        service.problemText?.let { text ->
            Column(
                Modifier.fillMaxWidth().background(Color(0xFF0F1419)).padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text("THE PROBLEM", style = LokipsType.sans(11, FontWeight.SemiBold), color = Color(0xFF9CA3AF))
                Text(text, style = LokipsType.sans(18, FontWeight.Bold), color = Color.White)
            }
        }

        // ── HOW LOKIPS SOLVES IT ──
        service.solutionText?.let { text ->
            SectionBlock("How Lokips Solves It") {
                Text(text, style = LokipsType.sans(16), color = colors.ink)
            }
            HorizontalDivider(color = colors.border)
        }

        // ── STATS ROW ──
        if (service.stats.isNotEmpty()) {
            Row(Modifier.fillMaxWidth()) {
                service.stats.forEach { stat ->
                    Column(
                        modifier = Modifier.weight(1f).padding(vertical = 24.dp, horizontal = 16.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(stat.value, style = LokipsType.sans(26, FontWeight.Bold), color = colors.ink)
                        Text(stat.label, style = LokipsType.sans(12), color = colors.muted)
                    }
                }
            }
            HorizontalDivider(color = colors.border)
        }

        // ── WHAT'S INCLUDED ──
        if (service.includes.isNotEmpty()) {
            SectionBlock("What's Included") {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    service.includes.forEach { item ->
                        Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Box(
                                Modifier.size(24.dp).clip(RoundedCornerShape(999.dp)).background(colors.success.copy(alpha = 0.12f)),
                                contentAlignment = Alignment.Center,
                            ) { Icon(Icons.Filled.Check, null, tint = colors.success, modifier = Modifier.size(14.dp)) }
                            Text(item, style = LokipsType.sans(14), color = colors.ink)
                        }
                    }
                }
            }
            HorizontalDivider(color = colors.border)
        }

        // ── WHY LOKIPS? (comparison) ──
        service.comparison?.let { comp ->
            SectionBlock("Why Lokips?") {
                Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    ComparisonColumn("❌ Others", comp.others, Color(0xFFFFF5F5), Color(0xFF7F1D1D), Color(0xFFDC2626))
                    ComparisonColumn("✓ Lokips", comp.lokips, Color(0xFFF0FFF4), Color(0xFF14532D), Color(0xFF2E7D32))
                }
            }
            HorizontalDivider(color = colors.border)
        }

        // ── HOW IT WORKS (numbered steps) ──
        if (service.steps.isNotEmpty()) {
            SectionBlock("How It Works") {
                Column(verticalArrangement = Arrangement.spacedBy(20.dp)) {
                    service.steps.forEachIndexed { i, step ->
                        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                            Box(
                                Modifier.size(36.dp).clip(RoundedCornerShape(999.dp)).background(colors.ink),
                                contentAlignment = Alignment.Center,
                            ) { Text("${i + 1}", style = LokipsType.sans(14, FontWeight.Bold), color = colors.background) }
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(step.title, style = LokipsType.sans(15, FontWeight.Bold), color = colors.ink)
                                Text(step.desc, style = LokipsType.sans(13), color = colors.muted)
                            }
                        }
                    }
                }
            }
            HorizontalDivider(color = colors.border)
        }

        // ── TRUST SIGNALS ──
        Row(
            modifier = Modifier.fillMaxWidth().padding(20.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally),
        ) {
            listOf("🔒 Secure Payment", "💬 24hr Support", "⭐ 4.8/5 Rating").forEach { signal ->
                Box(
                    Modifier.clip(RoundedCornerShape(8.dp)).background(colors.surface).padding(horizontal = 12.dp, vertical = 6.dp),
                ) {
                    Text(signal, style = LokipsType.sans(12), color = colors.muted)
                }
            }
        }
    }
}

@Composable
private fun SectionBlock(title: String, content: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text(title.uppercase(), style = LokipsType.sans(11, FontWeight.SemiBold), color = colors.muted)
        content()
    }
}

@Composable
private fun ComparisonColumn(
    title: String,
    items: List<String>,
    bg: Color,
    textColor: Color,
    headerColor: Color,
) {
    Column(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(bg).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(title.uppercase(), style = LokipsType.sans(12, FontWeight.Bold), color = headerColor)
        items.forEach { item ->
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("•", style = LokipsType.sans(13), color = textColor)
                Text(item, style = LokipsType.sans(13), color = textColor)
            }
        }
    }
}
