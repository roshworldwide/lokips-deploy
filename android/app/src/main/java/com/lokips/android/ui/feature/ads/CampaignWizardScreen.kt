package com.lokips.android.ui.feature.ads

import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.outlined.Circle
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import android.util.Patterns
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.BuildConfig
import com.lokips.android.core.common.Haptics
import com.lokips.android.data.model.AdCampaign
import com.lokips.android.data.model.AdGoal
import com.lokips.android.data.model.AdStatus
import com.lokips.android.data.model.AdCampaignType
import com.lokips.android.data.model.CreateAdCampaignPayload
import com.lokips.android.data.repository.AdRepository
import com.lokips.android.data.repository.PaymentsRepository
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

private val WizardBlue = Color(0xFF1D9BF0)

private enum class WizardStep { TYPE, CONTENT, BUDGET, REVIEW }

/**
 * 4-step ad-campaign creation wizard — port of iOS `CampaignWizardView`. Each step
 * validates locally; the final "Pay" CTA funds the campaign through the payment
 * order flow (dev auto-settles).
 *
 * Digital-goods gating (App/Play 3.1.1): funding a campaign triggers a payment
 * order, so when [BuildConfig.PURCHASES_ENABLED] is false the review step shows a
 * read-only "Fund campaigns on the web" note instead of an active Pay button.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CampaignWizardScreen(
    onBack: () -> Unit,
    vm: CampaignWizardViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val purchasesEnabled = BuildConfig.PURCHASES_ENABLED

    var step by remember { mutableStateOf(WizardStep.TYPE) }
    var type by remember { mutableStateOf(AdCampaignType.SOCIAL_FEED) }
    var contentId by remember { mutableStateOf("") }
    var amount by remember { mutableIntStateOf(500) }
    var durationDays by remember { mutableIntStateOf(7) }
    var goal by remember { mutableStateOf(AdGoal.PROFILE_VISIT) }
    var websiteUrl by remember { mutableStateOf("") }
    var billingName by remember { mutableStateOf("") }
    var billingEmail by remember { mutableStateOf("") }
    var billingGst by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    val isSubmitting by vm.isSubmitting.collectAsStateWithLifecycle()

    val total = amount * durationDays

    val canAdvance = when (step) {
        WizardStep.TYPE -> true
        WizardStep.CONTENT -> goal != AdGoal.WEBSITE_VISIT || isValidUrl(websiteUrl)
        WizardStep.BUDGET -> amount > 0 && durationDays > 0
        WizardStep.REVIEW -> true
    }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text(stepTitle(step), style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                TextButton(onClick = onBack) { Text("Cancel", style = LokipsType.sans(16), color = colors.blue) }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        ProgressBar(step)

        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(20.dp),
        ) {
            when (step) {
                WizardStep.TYPE -> TypeStep(selected = type, onSelect = { type = it })
                WizardStep.CONTENT -> ContentStep(
                    goal = goal,
                    onGoalChange = { goal = it },
                    websiteUrl = websiteUrl,
                    onWebsiteChange = { websiteUrl = it },
                    contentId = contentId,
                    onContentIdChange = { contentId = it },
                )
                WizardStep.BUDGET -> BudgetStep(
                    amount = amount,
                    onAmountChange = { amount = it.coerceIn(100, 100_000) },
                    durationDays = durationDays,
                    onDurationChange = { durationDays = it.coerceIn(1, 90) },
                )
                WizardStep.REVIEW -> ReviewStep(
                    type = type,
                    goal = goal,
                    websiteUrl = websiteUrl,
                    contentId = contentId,
                    amount = amount,
                    durationDays = durationDays,
                    total = total,
                    purchasesEnabled = purchasesEnabled,
                    billingName = billingName,
                    onBillingNameChange = { billingName = it },
                    billingEmail = billingEmail,
                    onBillingEmailChange = { billingEmail = it },
                    billingGst = billingGst,
                    onBillingGstChange = { billingGst = it },
                    error = error,
                )
            }
        }

        // Footer
        Row(
            modifier = Modifier.fillMaxWidth().padding(16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (step != WizardStep.TYPE) {
                FooterButton(
                    text = "Back",
                    filled = false,
                    enabled = !isSubmitting,
                    modifier = Modifier.weight(1f),
                    onClick = { step = previousStep(step) },
                )
            }
            // On the review step with purchases disabled there's no active Pay CTA.
            if (step != WizardStep.REVIEW || purchasesEnabled) {
                FooterButton(
                    text = if (step == WizardStep.REVIEW) "Pay ₹$total" else "Continue",
                    filled = true,
                    loading = isSubmitting,
                    enabled = canAdvance && !isSubmitting,
                    modifier = Modifier.weight(1f),
                    onClick = {
                        if (step == WizardStep.REVIEW) {
                            error = null
                            vm.submit(
                                type = type,
                                contentId = contentId,
                                amount = amount,
                                durationDays = durationDays,
                                goal = goal,
                                websiteUrl = websiteUrl,
                                billingName = billingName,
                                billingEmail = billingEmail,
                                billingGst = billingGst,
                                onCreated = {
                                    toast.show("Campaign launched")
                                    onBack()
                                },
                                onError = { error = it },
                            )
                        } else {
                            step = nextStep(step)
                        }
                    },
                )
            }
        }
    }
}

private fun stepTitle(step: WizardStep): String = when (step) {
    WizardStep.TYPE -> "Step 1 of 4 — Format"
    WizardStep.CONTENT -> "Step 2 of 4 — Content"
    WizardStep.BUDGET -> "Step 3 of 4 — Budget"
    WizardStep.REVIEW -> "Step 4 of 4 — Review"
}

private fun nextStep(step: WizardStep): WizardStep =
    WizardStep.entries.getOrElse(step.ordinal + 1) { step }

private fun previousStep(step: WizardStep): WizardStep =
    WizardStep.entries.getOrElse(step.ordinal - 1) { step }

@Composable
private fun ProgressBar(step: WizardStep) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        WizardStep.entries.forEach { s ->
            val filled = s.ordinal <= step.ordinal
            val color by animateColorAsState(if (filled) colors.ink else colors.border, label = "step")
            Box(
                Modifier.weight(1f).height(4.dp).clip(RoundedCornerShape(50)).background(color),
            )
        }
    }
}

// MARK: - Step 1: Type

@Composable
private fun TypeStep(selected: AdCampaignType, onSelect: (AdCampaignType) -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Where should this ad run?", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink)
        AdCampaignType.entries.forEach { t ->
            val isOn = selected == t
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (isOn) WizardBlue.copy(alpha = 0.08f) else colors.hover)
                    .clickable { onSelect(t) }
                    .padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(prettyType(t), style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
                    Text(typeDescription(t), style = LokipsType.sans(13), color = colors.muted)
                }
                Icon(
                    if (isOn) Icons.Filled.CheckCircle else Icons.Outlined.Circle,
                    null,
                    tint = if (isOn) WizardBlue else colors.muted,
                    modifier = Modifier.size(22.dp),
                )
            }
        }
    }
}

private fun typeDescription(type: AdCampaignType): String = when (type) {
    AdCampaignType.SOCIAL_FEED -> "Native ads in users' feeds."
    AdCampaignType.WEB_NETWORK -> "Display ads across Lokips Web Network."
    AdCampaignType.VIDEOS -> "Pre-roll on video posts."
    AdCampaignType.CLUBS -> "Sponsored posts inside relevant clubs."
    AdCampaignType.FINANCE_OFFICE -> "Finance-vertical placements."
    AdCampaignType.PROFILE -> "Sponsored profile suggestions."
}

// MARK: - Step 2: Content

/** Wizard goal labels — match iOS `CampaignWizardView.prettyGoal` (full forms). */
private fun wizardGoalLabel(goal: AdGoal): String = when (goal) {
    AdGoal.PROFILE_VISIT -> "Profile visit"
    AdGoal.WEBSITE_VISIT -> "Website visit"
    AdGoal.MESSAGE -> "Direct message"
}

@Composable
private fun ContentStep(
    goal: AdGoal,
    onGoalChange: (AdGoal) -> Unit,
    websiteUrl: String,
    onWebsiteChange: (String) -> Unit,
    contentId: String,
    onContentIdChange: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("What's the call to action?", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink)
        SegmentedRow(
            options = AdGoal.entries.map { wizardGoalLabel(it) to it },
            selected = goal,
            onSelect = onGoalChange,
        )
        if (goal == AdGoal.WEBSITE_VISIT) {
            LokipsTextField(
                value = websiteUrl,
                onValueChange = onWebsiteChange,
                placeholder = "Website URL",
                keyboardType = KeyboardType.Uri,
            )
        }
        LokipsTextField(
            value = contentId,
            onValueChange = onContentIdChange,
            placeholder = "Promoted content ID (optional)",
        )
        Text(
            "Leave content ID blank to promote your profile in general.",
            style = LokipsType.sans(13),
            color = colors.muted,
        )
    }
}

// MARK: - Step 3: Budget

@Composable
private fun BudgetStep(
    amount: Int,
    onAmountChange: (Int) -> Unit,
    durationDays: Int,
    onDurationChange: (Int) -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text("Budget", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink)

        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Daily budget", style = LokipsType.sans(14), color = colors.muted)
            StepperRow(
                value = "₹$amount",
                onMinus = { onAmountChange(amount - 100) },
                onPlus = { onAmountChange(amount + 100) },
                minusEnabled = amount > 100,
                plusEnabled = amount < 100_000,
            )
        }
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Duration", style = LokipsType.sans(14), color = colors.muted)
            StepperRow(
                value = "$durationDays day${if (durationDays == 1) "" else "s"}",
                onMinus = { onDurationChange(durationDays - 1) },
                onPlus = { onDurationChange(durationDays + 1) },
                minusEnabled = durationDays > 1,
                plusEnabled = durationDays < 90,
            )
        }

        HorizontalDivider(color = colors.border)

        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("Estimated total", style = LokipsType.sans(14), color = colors.muted)
            Text("₹${amount * durationDays}", style = LokipsType.sans(28, FontWeight.Bold), color = colors.ink)
        }
    }
}

@Composable
private fun StepperRow(
    value: String,
    onMinus: () -> Unit,
    onPlus: () -> Unit,
    minusEnabled: Boolean,
    plusEnabled: Boolean,
) {
    val colors = LokipsTheme.colors
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(value, style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink)
        Spacer(Modifier.weight(1f))
        StepperGlyph("−", enabled = minusEnabled, onClick = onMinus)
        Spacer(Modifier.size(12.dp))
        StepperGlyph("+", enabled = plusEnabled, onClick = onPlus)
    }
}

@Composable
private fun StepperGlyph(glyph: String, enabled: Boolean, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(
        modifier = Modifier
            .size(32.dp)
            .clip(RoundedCornerShape(50))
            .background(colors.hover)
            .clickable(enabled = enabled) { onClick() },
        contentAlignment = Alignment.Center,
    ) {
        Text(glyph, style = LokipsType.sans(18, FontWeight.SemiBold), color = if (enabled) colors.ink else colors.muted)
    }
}

// MARK: - Step 4: Review

@Composable
private fun ReviewStep(
    type: AdCampaignType,
    goal: AdGoal,
    websiteUrl: String,
    contentId: String,
    amount: Int,
    durationDays: Int,
    total: Int,
    purchasesEnabled: Boolean,
    billingName: String,
    onBillingNameChange: (String) -> Unit,
    billingEmail: String,
    onBillingEmailChange: (String) -> Unit,
    billingGst: String,
    onBillingGstChange: (String) -> Unit,
    error: String?,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text("Review & pay", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink)
        ReviewRow("Format", prettyType(type))
        ReviewRow("Goal", wizardGoalLabel(goal))
        if (goal == AdGoal.WEBSITE_VISIT && websiteUrl.isNotEmpty()) ReviewRow("Website", websiteUrl)
        if (contentId.isNotEmpty()) ReviewRow("Content", contentId)
        ReviewRow("Daily budget", "₹$amount")
        ReviewRow("Duration", "$durationDays days")
        HorizontalDivider(color = colors.border)
        ReviewRow("Total", "₹$total", emphasized = true)

        Text(
            "Billing (optional)",
            style = LokipsType.sans(14, FontWeight.SemiBold),
            color = colors.muted,
            modifier = Modifier.padding(top = 8.dp),
        )
        LokipsTextField(value = billingName, onValueChange = onBillingNameChange, placeholder = "Name on invoice")
        LokipsTextField(value = billingEmail, onValueChange = onBillingEmailChange, placeholder = "Email", keyboardType = KeyboardType.Email)
        LokipsTextField(value = billingGst, onValueChange = onBillingGstChange, placeholder = "GST number")

        error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }

        Text(
            if (purchasesEnabled) "Payment is mocked in dev — the campaign activates immediately."
            else "Fund campaigns on the web — they'll appear in your Ads Office here.",
            style = LokipsType.sans(13),
            color = colors.muted,
            modifier = Modifier.padding(top = 6.dp),
        )
    }
}

@Composable
private fun ReviewRow(label: String, value: String, emphasized: Boolean = false) {
    val colors = LokipsTheme.colors
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = LokipsType.sans(14), color = colors.muted)
        Spacer(Modifier.weight(1f))
        Text(
            value,
            style = LokipsType.sans(if (emphasized) 17 else 14, if (emphasized) FontWeight.Bold else FontWeight.Normal),
            color = colors.ink,
        )
    }
}

// MARK: - Shared widgets

@Composable
private fun <T> SegmentedRow(
    options: List<Pair<String, T>>,
    selected: T,
    onSelect: (T) -> Unit,
) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(9.dp))
            .background(colors.hover)
            .padding(2.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        options.forEach { (label, value) ->
            val isOn = value == selected
            Box(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(7.dp))
                    .background(if (isOn) colors.surface else Color.Transparent)
                    .clickable { onSelect(value) }
                    .padding(vertical = 7.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(label, style = LokipsType.sans(13, if (isOn) FontWeight.SemiBold else FontWeight.Normal), color = colors.ink)
            }
        }
    }
}

@Composable
private fun FooterButton(
    text: String,
    filled: Boolean,
    enabled: Boolean,
    modifier: Modifier = Modifier,
    loading: Boolean = false,
    onClick: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Box(
        modifier = modifier
            .height(50.dp)
            .clip(RoundedCornerShape(12.dp))
            .then(
                if (filled) Modifier.background(if (enabled) colors.blue else colors.blueDisabled)
                else Modifier.background(colors.hover),
            )
            .clickable(enabled = enabled) { onClick() },
        contentAlignment = Alignment.Center,
    ) {
        if (loading) {
            CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
        } else {
            Text(
                text,
                style = LokipsType.sans(15, FontWeight.SemiBold),
                color = if (filled) Color.White else colors.ink,
            )
        }
    }
}

private fun isValidUrl(value: String): Boolean =
    value.isNotBlank() && Patterns.WEB_URL.matcher(value).matches()

// MARK: - ViewModel

@HiltViewModel
class CampaignWizardViewModel @Inject constructor(
    private val adRepository: AdRepository,
    private val paymentsRepository: PaymentsRepository,
    private val haptics: Haptics,
) : ViewModel() {

    private val _isSubmitting = MutableStateFlow(false)
    val isSubmitting: StateFlow<Boolean> = _isSubmitting.asStateFlow()

    /**
     * Create the campaign (server creates it as a draft), then fund it through the
     * order flow — it activates only when the ads order is paid (dev auto-settles).
     * Only invoked when `PURCHASES_ENABLED` is true.
     */
    fun submit(
        type: AdCampaignType,
        contentId: String,
        amount: Int,
        durationDays: Int,
        goal: AdGoal,
        websiteUrl: String,
        billingName: String,
        billingEmail: String,
        billingGst: String,
        onCreated: (AdCampaign) -> Unit,
        onError: (String) -> Unit,
    ) {
        viewModelScope.launch {
            _isSubmitting.update { true }
            val billing = if (billingName.isEmpty() && billingEmail.isEmpty() && billingGst.isEmpty()) {
                null
            } else {
                AdCampaign.Billing(
                    name = billingName.ifEmpty { null },
                    email = billingEmail.ifEmpty { null },
                    gst = billingGst.ifEmpty { null },
                )
            }
            val payload = CreateAdCampaignPayload(
                type = type,
                subType = null,
                contentId = contentId.ifEmpty { null },
                amount = amount,
                durationDays = durationDays,
                goal = goal,
                websiteUrl = websiteUrl.ifEmpty { null },
                billing = billing,
                status = AdStatus.ACTIVE,
            )
            val result = runCatching {
                val campaign = adRepository.create(payload)
                val outcome = paymentsRepository.purchase(kind = "ads", ref = mapOf("campaignId" to campaign.id))
                campaign to outcome
            }.getOrNull()

            _isSubmitting.update { false }
            if (result == null) {
                onError("Couldn't create campaign.")
                return@launch
            }
            val (campaign, outcome) = result
            if (outcome == PaymentsRepository.PaymentOutcome.PAID) {
                haptics.lightTap()
                onCreated(campaign)
            } else {
                onError("Payment not completed.")
            }
        }
    }
}
