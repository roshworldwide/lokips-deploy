package com.lokips.android.ui.feature.ads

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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import android.util.Patterns
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.lokips.android.BuildConfig
import com.lokips.android.core.common.Haptics
import com.lokips.android.data.model.AdCampaign
import com.lokips.android.data.model.AdGoal
import com.lokips.android.data.model.AdStatus
import com.lokips.android.data.model.AdCampaignType
import com.lokips.android.data.model.CreateAdCampaignPayload
import com.lokips.android.data.model.PostMediaType
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.repository.AdRepository
import com.lokips.android.core.payments.userMessage
import com.lokips.android.data.repository.PaymentsRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.ToolRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.components.NameWithBadges
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlin.math.ceil
import javax.inject.Inject

private val WizardBlue = Color(0xFF1D9BF0)

// ─── Pricing config — mirrors web CPM_CONFIG (src/pages/AdsOffice.tsx:25-31). ───
private data class Cpm(val rate: Int, val min: Int, val max: Int)

private fun cpmFor(type: AdCampaignType): Cpm = when (type) {
    AdCampaignType.SOCIAL_FEED -> Cpm(55, 800, 1400)
    AdCampaignType.WEB_NETWORK -> Cpm(95, 800, 1400)
    AdCampaignType.VIDEOS -> Cpm(170, 800, 1000)
    AdCampaignType.CLUBS -> Cpm(40, 800, 1400)
    AdCampaignType.FINANCE_OFFICE -> Cpm(200, 800, 1000)
    AdCampaignType.PROFILE -> Cpm(55, 800, 1400) // boost — CPM unused
}

/** Group-separated rupees, e.g. 12,500. */
private fun grouped(n: Int): String = "%,d".format(n)

/**
 * Ad-campaign creation wizard — parity port of the web Ads Office flow
 * (src/pages/AdsOffice.tsx). Dynamic step count: Web Network skips the Goal step
 * (4 steps), everything else has 5 (Placement / Content / Budget / Goal / Review).
 * Spring Boost & Profile use a per-minute/per-hour boost pricing model.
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
    val toast = LocalToastController.current
    val isSubmitting by vm.isSubmitting.collectAsStateWithLifecycle()
    val content by vm.content.collectAsStateWithLifecycle()

    CampaignWizardContent(
        purchasesEnabled = BuildConfig.PURCHASES_ENABLED,
        isSubmitting = isSubmitting,
        content = content,
        currentUserName = vm.currentUserName,
        currentUserHandle = vm.currentUserHandle,
        currentUserId = vm.currentUserId,
        currentUserIsVerified = vm.currentUserIsVerified,
        currentUserTier = vm.currentUserTier,
        onBack = onBack,
        onLoadContent = { vm.loadContent(it) },
        onSubmit = { type, subType, contentId, amount, durationDays, goal, websiteUrl, billingName, billingEmail, billingGst, onCreated, onError ->
            vm.submit(type, subType, contentId, amount, durationDays, goal, websiteUrl, billingName, billingEmail, billingGst, onCreated, onError)
        },
        onLaunched = {
            toast.show("Campaign launched")
            onBack()
        },
    )
}

/**
 * Stateless body of [CampaignWizardScreen]. All wizard step / form state is UI
 * state and stays local here; only the VM- and env-backed values are hoisted to
 * params so this can render without a Hilt host (initial render = the placement
 * chooser). See [CampaignWizardScreen] for behavior.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun CampaignWizardContent(
    purchasesEnabled: Boolean,
    isSubmitting: Boolean,
    content: CampaignWizardViewModel.ContentState,
    currentUserName: String,
    currentUserHandle: String,
    currentUserId: String?,
    currentUserIsVerified: Boolean = false,
    currentUserTier: SubscriptionTier = SubscriptionTier.FREE,
    onBack: () -> Unit,
    onLoadContent: (AdCampaignType) -> Unit,
    onSubmit: (
        type: AdCampaignType,
        subType: String?,
        contentId: String?,
        amount: Int,
        durationDays: Int,
        goal: AdGoal,
        websiteUrl: String,
        billingName: String,
        billingEmail: String,
        billingGst: String,
        onCreated: (AdCampaign) -> Unit,
        onError: (String) -> Unit,
    ) -> Unit,
    onLaunched: () -> Unit,
) {
    val colors = LokipsTheme.colors

    var step by remember { mutableIntStateOf(0) }
    var type by remember { mutableStateOf<AdCampaignType?>(null) }
    var subType by remember { mutableStateOf<String?>(null) }
    var selectedContentId by remember { mutableStateOf<String?>(null) }
    var amount by remember { mutableIntStateOf(200) }
    var duration by remember { mutableIntStateOf(1) }
    var durationUnit by remember { mutableStateOf("days") }
    var goal by remember { mutableStateOf<AdGoal?>(null) }
    var websiteUrl by remember { mutableStateOf("") }
    var billingName by remember { mutableStateOf("") }
    var billingEmail by remember { mutableStateOf("") }
    var billingGst by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var showSuccess by remember { mutableStateOf(false) }
    var successMessage by remember { mutableStateOf("Ad Placed!") }

    val isWebNetwork = type == AdCampaignType.WEB_NETWORK
    val isBoost = (isWebNetwork && subType == "spring_boost") || type == AdCampaignType.PROFILE
    val totalSteps = if (isWebNetwork) 4 else 5
    val displayStep = if (isWebNetwork && step >= 4) step - 1 else step
    val stepLabel = when (step) {
        1 -> "Placement"
        2 -> "Content"
        3 -> "Budget"
        4 -> if (isWebNetwork) "Review & Pay" else "Goal"
        5 -> "Review & Pay"
        else -> ""
    }

    // Load promotable content when entering the content step (skip web-network
    // sub-type selection and profile, which don't list content).
    LaunchedEffect(step, type, subType) {
        val t = type
        if (step == 1 && t != null && t != AdCampaignType.PROFILE &&
            !(t == AdCampaignType.WEB_NETWORK && subType == null)
        ) {
            onLoadContent(t)
        }
    }

    fun handleBack() {
        when {
            step == 1 && isWebNetwork && subType != null -> subType = null
            step == 4 && isWebNetwork -> step = 2
            step > 0 -> step -= 1
            else -> onBack()
        }
    }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Ads Office", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                TextButton(onClick = { handleBack() }) {
                    Text(if (step == 0) "Cancel" else "Back", style = LokipsType.sans(16), color = colors.blue)
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )

        // Progress bar + "Step X of Y — Label" (only during the wizard).
        if (step > 0) {
            Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    repeat(totalSteps) { i ->
                        val filled = (i + 1) <= displayStep
                        Box(
                            Modifier
                                .weight(1f)
                                .height(3.dp)
                                .clip(RoundedCornerShape(50))
                                .background(if (filled) colors.blue else colors.border),
                        )
                    }
                }
                Spacer(Modifier.height(6.dp))
                Row {
                    Text("Step $displayStep of $totalSteps — ", style = LokipsType.sans(12), color = colors.muted)
                    Text(stepLabel, style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.ink)
                }
            }
        }

        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
        ) {
            when (step) {
                0 -> TypeStep(onSelect = {
                    type = it
                    subType = null
                    selectedContentId = null
                    step = 1
                })

                1 -> {
                    val t = type ?: return@Column
                    when {
                        t == AdCampaignType.WEB_NETWORK && subType == null ->
                            SubTypeStep(onSelect = { subType = it })

                        t == AdCampaignType.PROFILE -> ProfileStep(
                            userName = currentUserName,
                            userHandle = currentUserHandle,
                            isVerified = currentUserIsVerified,
                            tier = currentUserTier,
                            onPromote = {
                                selectedContentId = currentUserId
                                durationUnit = "hours"
                                duration = 4
                                step = 2
                            },
                        )

                        else -> ContentStep(
                            type = t,
                            subType = subType,
                            content = content,
                            selectedId = selectedContentId,
                            onSelect = { selectedContentId = it },
                            onNext = { step = 2 },
                        )
                    }
                }

                2 -> {
                    val t = type ?: return@Column
                    BudgetStep(
                        type = t,
                        isBoost = isBoost,
                        amount = amount,
                        onAmountChange = { amount = it },
                        duration = duration,
                        onDurationChange = { duration = it },
                        onNext = {
                            durationUnit = when {
                                t == AdCampaignType.PROFILE -> "hours"
                                isBoost -> "minutes"
                                else -> "days"
                            }
                            if (isWebNetwork) {
                                goal = AdGoal.PROFILE_VISIT
                                step = 4
                            } else {
                                step = 3
                            }
                        },
                    )
                }

                3 -> GoalStep(
                    goal = goal,
                    onGoalChange = { goal = it },
                    websiteUrl = websiteUrl,
                    onWebsiteChange = { websiteUrl = it },
                    onNext = { step = 4 },
                )

                4 -> {
                    val t = type ?: return@Column
                    val effDuration = if (isBoost) duration.coerceAtLeast(boostMin(t)) else duration.coerceAtLeast(1)
                    val effAmount = amount.coerceAtLeast(200)
                    val totalCost = if (isBoost) boostCost(t, effDuration) else effAmount * effDuration
                    BillingStep(
                        type = t,
                        subType = subType,
                        goal = goal,
                        websiteUrl = websiteUrl,
                        amount = effAmount,
                        duration = effDuration,
                        durationUnit = durationUnit,
                        isBoost = isBoost,
                        totalCost = totalCost,
                        purchasesEnabled = purchasesEnabled,
                        isSubmitting = isSubmitting,
                        billingName = billingName,
                        onBillingNameChange = { billingName = it },
                        billingEmail = billingEmail,
                        onBillingEmailChange = { billingEmail = it },
                        billingGst = billingGst,
                        onBillingGstChange = { billingGst = it },
                        error = error,
                        onPay = pay@{
                            error = null
                            if (billingName.isBlank() || billingEmail.isBlank()) {
                                error = "Please fill in billing name and email."
                                return@pay
                            }
                            if (goal == AdGoal.WEBSITE_VISIT && !isValidUrl(websiteUrl)) {
                                error = "Please enter a valid website URL."
                                return@pay
                            }
                            onSubmit(
                                t,
                                subType,
                                selectedContentId,
                                totalCost,
                                effDuration,
                                goal ?: AdGoal.PROFILE_VISIT,
                                websiteUrl,
                                billingName,
                                billingEmail,
                                billingGst,
                                {
                                    successMessage = if (isBoost) "Boosted!" else "Ad Placed!"
                                    showSuccess = true
                                },
                                { error = it },
                            )
                        },
                    )
                }
            }
        }
    }

    if (showSuccess) {
        SuccessDialog(message = successMessage, onDone = {
            showSuccess = false
            onLaunched()
        })
    }
}

// ─── Step 0: Placement / Type ──────────────────────────────────────────────────

@Composable
private fun TypeStep(onSelect: (AdCampaignType) -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("Where do you want to advertise?", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
        Text("Choose a placement for your campaign.", style = LokipsType.sans(14), color = colors.muted)
        Spacer(Modifier.height(4.dp))
        // Clubs is retired on Android/web (the enum stays so existing campaigns decode).
        AdCampaignType.entries.filter { it != AdCampaignType.CLUBS }.forEach { t ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(50))
                    .border(1.dp, colors.border, RoundedCornerShape(50))
                    .clickable { onSelect(t) }
                    .padding(horizontal = 24.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(wizardTypeName(t), style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink, modifier = Modifier.weight(1f))
                Text("›", style = LokipsType.sans(16), color = colors.muted)
            }
        }
    }
}

// ─── Step 1a: Web Network sub-type ─────────────────────────────────────────────

private data class SubTypeOption(val id: String, val name: String, val desc: String)

private val WEB_NETWORK_SUBTYPES = listOf(
    SubTypeOption(
        "hotspots", "Hotspots",
        "Your tool/project appears at the top of search results when users search relevant categories.",
    ),
    SubTypeOption(
        "spring_boost", "Spring Boost",
        "Your tool/project displayed at the top of the Web Network homepage — visible to all users.",
    ),
    SubTypeOption(
        "recommendation", "Recommendation Spots",
        "Your tool/project appears under the Trending and Recommended sections.",
    ),
)

@Composable
private fun SubTypeStep(onSelect: (String) -> Unit) {
    val colors = LokipsTheme.colors
    var expanded by remember { mutableStateOf<String?>(null) }
    Column(verticalArrangement = Arrangement.spacedBy(0.dp)) {
        Text("Choose advertising type", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
        Spacer(Modifier.height(4.dp))
        Text("Select how your project will be promoted in Web Network.", style = LokipsType.sans(14), color = colors.muted)
        Spacer(Modifier.height(12.dp))
        WEB_NETWORK_SUBTYPES.forEach { sub ->
            val isExpanded = expanded == sub.id
            Column {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onSelect(sub.id) }
                        .padding(vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(sub.name, style = LokipsType.sans(15, FontWeight.Bold), color = colors.ink, modifier = Modifier.weight(1f))
                    Box(
                        modifier = Modifier
                            .size(24.dp)
                            .clip(RoundedCornerShape(50))
                            .border(1.dp, if (isExpanded) colors.blue else colors.border, RoundedCornerShape(50))
                            .background(if (isExpanded) colors.blue.copy(alpha = 0.1f) else Color.Transparent)
                            .clickable { expanded = if (isExpanded) null else sub.id },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(if (isExpanded) "×" else "?", style = LokipsType.sans(13), color = if (isExpanded) colors.blue else colors.muted)
                    }
                }
                if (isExpanded) {
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .background(colors.hover)
                            .padding(14.dp),
                    ) {
                        Text(sub.desc, style = LokipsType.sans(13), color = colors.muted)
                    }
                    Spacer(Modifier.height(4.dp))
                }
                HorizontalDivider(color = colors.border)
            }
        }
    }
}

// ─── Step 1b: Profile promotion ────────────────────────────────────────────────

@Composable
private fun ProfileStep(userName: String, userHandle: String, isVerified: Boolean, tier: SubscriptionTier, onPromote: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Box(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(colors.hover)
                .padding(16.dp),
        ) {
            Text(
                "Your profile will be recommended to users across the platform in \"Who to Follow\" sections — " +
                    "visible in social feed and search results. More visibility means more followers and connections.",
                style = LokipsType.sans(14),
                color = colors.muted,
            )
        }
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            UserAvatar(name = userName, imageUrl = null, size = 64.dp)
            NameWithBadges(userName, isVerified, tier, style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink)
            if (userHandle.isNotEmpty()) Text("@$userHandle", style = LokipsType.sans(14), color = colors.muted)
        }
        PillAction(text = "Promote My Profile →", enabled = true, onClick = onPromote)
    }
}

// ─── Step 1c: Content picker ───────────────────────────────────────────────────

@Composable
private fun ContentStep(
    type: AdCampaignType,
    subType: String?,
    content: CampaignWizardViewModel.ContentState,
    selectedId: String?,
    onSelect: (String) -> Unit,
    onNext: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val label = contentLabel(type)
    val desc = contentDescription(type, subType)

    if (content.loading) {
        Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
            CircularProgressIndicator(color = colors.blue)
        }
        return
    }

    if (content.loaded && content.items.isEmpty()) {
        Column(verticalArrangement = Arrangement.spacedBy(24.dp)) {
            Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(colors.hover).padding(16.dp)) {
                Text(desc, style = LokipsType.sans(14), color = colors.muted)
            }
            Column(Modifier.fillMaxWidth().padding(vertical = 24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("No content found", style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink)
                Text(emptyMessage(type), style = LokipsType.sans(14), color = colors.muted)
            }
            // No Next button — cannot proceed without content.
        }
        return
    }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(label, style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
        Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(colors.hover).padding(horizontal = 16.dp, vertical = 12.dp)) {
            Text(desc, style = LokipsType.sans(13), color = colors.muted)
        }
        Spacer(Modifier.height(4.dp))
        content.items.forEach { item ->
            val isSelected = selectedId == item.id
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(if (isSelected) colors.blue.copy(alpha = 0.08f) else Color.Transparent)
                    .border(
                        if (isSelected) 2.dp else 1.dp,
                        if (isSelected) colors.blue else colors.border,
                        RoundedCornerShape(10.dp),
                    )
                    .clickable { onSelect(item.id) }
                    .padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                RadioDot(isSelected)
                if (item.thumb != null) {
                    AsyncImage(
                        model = item.thumb,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.size(52.dp).clip(RoundedCornerShape(8.dp)).background(colors.hover),
                    )
                }
                Column(Modifier.weight(1f)) {
                    Text(item.name, style = LokipsType.sans(14, FontWeight.Bold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (item.desc.isNotEmpty()) {
                        Text(item.desc, style = LokipsType.sans(12), color = colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
        Spacer(Modifier.height(8.dp))
        PillAction(text = "Next →", enabled = selectedId != null, onClick = onNext)
    }
}

@Composable
private fun RadioDot(selected: Boolean) {
    val colors = LokipsTheme.colors
    Box(
        Modifier
            .size(20.dp)
            .clip(RoundedCornerShape(50))
            .border(if (selected) 6.dp else 2.dp, if (selected) colors.blue else colors.border, RoundedCornerShape(50)),
    )
}

private fun contentLabel(type: AdCampaignType): String = when (type) {
    AdCampaignType.SOCIAL_FEED -> "Select a post to promote"
    AdCampaignType.WEB_NETWORK -> "Select a tool/project to promote"
    AdCampaignType.VIDEOS -> "Select a media post for your ad"
    AdCampaignType.CLUBS -> "Select a club to promote"
    AdCampaignType.FINANCE_OFFICE -> "Select a funding listing to promote"
    AdCampaignType.PROFILE -> ""
}

private fun contentDescription(type: AdCampaignType, subType: String?): String = when (type) {
    AdCampaignType.SOCIAL_FEED ->
        "Your promoted post will appear on targeted users' social feeds, marked as \"Promoted\". " +
            "Reach relevant users based on their interests and activity."
    AdCampaignType.WEB_NETWORK -> when (subType) {
        "hotspots" -> "Your tool will appear at the top of search results when users search matching categories."
        "spring_boost" -> "Your tool will be displayed prominently at the top of the Web Network page."
        else -> "Your tool will appear in the Trending and Recommended sections."
    }
    AdCampaignType.VIDEOS ->
        "Your photo or video will appear as an ad between user videos. Users can skip after a few seconds — just like major platforms."
    AdCampaignType.CLUBS ->
        "Your club will appear at the top of the Clubs page — in relevant categories and on the homepage. Get more members and visibility."
    AdCampaignType.FINANCE_OFFICE ->
        "Your funding listing will appear at the top of the Finance Office page — visible to potential investors before anything else."
    AdCampaignType.PROFILE -> ""
}

private fun emptyMessage(type: AdCampaignType): String = when (type) {
    AdCampaignType.SOCIAL_FEED -> "You need to publish posts on Social Feed first."
    AdCampaignType.WEB_NETWORK -> "You need to publish tools/projects on Web Network first."
    AdCampaignType.VIDEOS -> "You need to post photos or videos on Social Feed first."
    AdCampaignType.CLUBS -> "You need to create a club first."
    AdCampaignType.FINANCE_OFFICE -> "You need to create a fundraising listing in Finance Office first."
    AdCampaignType.PROFILE -> ""
}

// ─── Step 2: Budget ────────────────────────────────────────────────────────────

private fun boostRate(type: AdCampaignType): Int = if (type == AdCampaignType.PROFILE) 40 else 8
private fun boostMin(type: AdCampaignType): Int = if (type == AdCampaignType.PROFILE) 4 else 30
private fun boostUnit(type: AdCampaignType): String = if (type == AdCampaignType.PROFILE) "hours" else "minutes"
private fun boostCost(type: AdCampaignType, duration: Int): Int =
    ceil(duration.coerceAtLeast(boostMin(type)).toDouble() * boostRate(type)).toInt()

@Composable
private fun BudgetStep(
    type: AdCampaignType,
    isBoost: Boolean,
    amount: Int,
    onAmountChange: (Int) -> Unit,
    duration: Int,
    onDurationChange: (Int) -> Unit,
    onNext: () -> Unit,
) {
    val colors = LokipsTheme.colors

    if (isBoost) {
        val unit = boostUnit(type)
        val min = boostMin(type)
        val rate = boostRate(type)
        val dur = duration.coerceAtLeast(min)
        val total = ceil(dur.toDouble() * rate).toInt()
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Boost Duration", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
            Text("Set how long your promotion will be boosted.", style = LokipsType.sans(14), color = colors.muted)
            Spacer(Modifier.height(4.dp))
            Text("Duration ($unit)", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
            LokipsTextField(
                value = dur.toString(),
                onValueChange = { onDurationChange(it.filter(Char::isDigit).toIntOrNull()?.coerceAtLeast(min) ?: min) },
                keyboardType = KeyboardType.Number,
            )
            Text("Minimum: $min $unit", style = LokipsType.sans(12), color = colors.muted)

            EstimateCard {
                Row(horizontalArrangement = Arrangement.spacedBy(32.dp)) {
                    EstimateFigure("$dur $unit", "Boost duration")
                    EstimateFigure("₹${grouped(total)}", "Total cost")
                }
                Spacer(Modifier.height(12.dp))
                HorizontalDivider(color = colors.border)
                Spacer(Modifier.height(12.dp))
                Text(
                    if (type == AdCampaignType.PROFILE) "Rate: ₹40 per hour" else "Rate: ₹8 per minute (₹240 per 30 min)",
                    style = LokipsType.sans(12),
                    color = colors.muted,
                )
            }
            PillAction(text = "Next →", enabled = true, onClick = onNext)
        }
        return
    }

    // CPM: daily budget × duration days.
    val cpm = cpmFor(type)
    val daily = amount.coerceAtLeast(200)
    val days = duration.coerceAtLeast(1)
    val total = daily * days
    val units = total / cpm.rate
    val minImp = units * cpm.min
    val maxImp = units * cpm.max

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Budget & Duration", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
        Text("Set your daily budget and campaign duration.", style = LokipsType.sans(14), color = colors.muted)
        Spacer(Modifier.height(4.dp))

        Text("Daily Budget (₹)", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
        LokipsTextField(
            value = daily.toString(),
            onValueChange = { onAmountChange(it.filter(Char::isDigit).toIntOrNull()?.coerceAtLeast(200) ?: 200) },
            keyboardType = KeyboardType.Number,
        )
        Text("Minimum: ₹200/day", style = LokipsType.sans(12), color = colors.muted)

        Spacer(Modifier.height(4.dp))
        Text("Duration (days)", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf(1, 3, 7, 14, 30).forEach { d ->
                val isOn = days == d
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (isOn) colors.blue else Color.Transparent)
                        .border(1.dp, if (isOn) colors.blue else colors.border, RoundedCornerShape(10.dp))
                        .clickable { onDurationChange(d) }
                        .padding(vertical = 10.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("${d}d", style = LokipsType.sans(14, FontWeight.SemiBold), color = if (isOn) Color.White else colors.ink)
                }
            }
        }

        EstimateCard {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                EstimateFigure("₹${grouped(total)}", "Total cost", Modifier.weight(1f))
                EstimateFigure("${days}d", "Duration", Modifier.weight(1f))
                EstimateFigure("${grouped(minImp)}–${grouped(maxImp)}", "Est. impressions", Modifier.weight(1f), small = true)
            }
        }
        PillAction(text = "Next →", enabled = true, onClick = onNext)
    }
}

@Composable
private fun EstimateCard(content: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(colors.hover)
            .padding(20.dp),
    ) {
        Text("ESTIMATE", style = LokipsType.sans(11, FontWeight.Bold), color = colors.ink)
        Spacer(Modifier.height(14.dp))
        content()
    }
}

@Composable
private fun EstimateFigure(value: String, label: String, modifier: Modifier = Modifier, small: Boolean = false) {
    val colors = LokipsTheme.colors
    Column(modifier) {
        Text(value, style = LokipsType.sans(if (small) 13 else 18, FontWeight.Bold), color = colors.ink)
        Text(label, style = LokipsType.sans(12), color = colors.muted)
    }
}

// ─── Step 3: Goal ──────────────────────────────────────────────────────────────

private data class GoalOption(val goal: AdGoal, val name: String, val desc: String)

private val GOAL_OPTIONS = listOf(
    GoalOption(AdGoal.PROFILE_VISIT, "Profile Visits", "Drive users to visit your Lokips profile."),
    GoalOption(AdGoal.WEBSITE_VISIT, "Website Visits", "Send users to your external website."),
    GoalOption(AdGoal.MESSAGE, "Messages", "Users can message you directly via DM."),
)

@Composable
private fun GoalStep(
    goal: AdGoal?,
    onGoalChange: (AdGoal) -> Unit,
    websiteUrl: String,
    onWebsiteChange: (String) -> Unit,
    onNext: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Campaign Goal", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
        Text("What do you want from this promotion?", style = LokipsType.sans(14), color = colors.muted)
        Spacer(Modifier.height(4.dp))
        GOAL_OPTIONS.forEach { opt ->
            val isSelected = goal == opt.goal
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(if (isSelected) colors.blue.copy(alpha = 0.08f) else Color.Transparent)
                    .border(if (isSelected) 2.dp else 1.dp, if (isSelected) colors.blue else colors.border, RoundedCornerShape(10.dp))
                    .clickable { onGoalChange(opt.goal) }
                    .padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                RadioDot(isSelected)
                Column {
                    Text(opt.name, style = LokipsType.sans(15, FontWeight.Bold), color = colors.ink)
                    Text(opt.desc, style = LokipsType.sans(13), color = colors.muted)
                }
            }
        }
        if (goal == AdGoal.WEBSITE_VISIT) {
            Spacer(Modifier.height(8.dp))
            Text("Website URL", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
            LokipsTextField(
                value = websiteUrl,
                onValueChange = onWebsiteChange,
                placeholder = "https://yourwebsite.com",
                keyboardType = KeyboardType.Uri,
            )
        }
        Spacer(Modifier.height(12.dp))
        val canNext = goal != null && (goal != AdGoal.WEBSITE_VISIT || websiteUrl.isNotBlank())
        PillAction(text = "Next →", enabled = canNext, onClick = onNext)
    }
}

// ─── Step 4: Review & Pay ──────────────────────────────────────────────────────

@Composable
private fun BillingStep(
    type: AdCampaignType,
    subType: String?,
    goal: AdGoal?,
    websiteUrl: String,
    amount: Int,
    duration: Int,
    durationUnit: String,
    isBoost: Boolean,
    totalCost: Int,
    purchasesEnabled: Boolean,
    isSubmitting: Boolean,
    billingName: String,
    onBillingNameChange: (String) -> Unit,
    billingEmail: String,
    onBillingEmailChange: (String) -> Unit,
    billingGst: String,
    onBillingGstChange: (String) -> Unit,
    error: String?,
    onPay: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val typeName = wizardTypeName(type) + subTypeSuffix(subType)

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Review & Pay", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)

        // Invoice card
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).border(1.dp, colors.border, RoundedCornerShape(12.dp))) {
            Column(Modifier.fillMaxWidth().background(colors.ink).padding(horizontal = 16.dp, vertical = 14.dp)) {
                Text("CAMPAIGN INVOICE", style = LokipsType.sans(11), color = colors.background.copy(alpha = 0.7f))
                Text(typeName, style = LokipsType.sans(15, FontWeight.Bold), color = colors.background)
            }
            Column(Modifier.padding(horizontal = 16.dp, vertical = 4.dp)) {
                InvoiceRow("Goal", goal?.let { prettyGoal(it) } ?: "—")
                if (goal == AdGoal.WEBSITE_VISIT && websiteUrl.isNotEmpty()) InvoiceRow("Website", websiteUrl, isLink = true)
                InvoiceRow(
                    "Duration",
                    if (isBoost) "$duration $durationUnit" else "$duration day${if (duration != 1) "s" else ""}",
                )
                if (!isBoost) InvoiceRow("Daily budget", "₹${grouped(amount)}")
                Row(
                    Modifier.fillMaxWidth().padding(top = 14.dp, bottom = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Total", style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink)
                    Spacer(Modifier.weight(1f))
                    Text("₹${grouped(totalCost)}", style = LokipsType.sans(24, FontWeight.Bold), color = colors.ink)
                }
            }
        }

        Text("Billing Details", style = LokipsType.sans(15, FontWeight.Bold), color = colors.ink, modifier = Modifier.padding(top = 8.dp))
        LokipsTextField(value = billingName, onValueChange = onBillingNameChange, placeholder = "Full Name *")
        LokipsTextField(value = billingEmail, onValueChange = onBillingEmailChange, placeholder = "Email *", keyboardType = KeyboardType.Email)
        LokipsTextField(value = billingGst, onValueChange = onBillingGstChange, placeholder = "GST Number (optional)")

        error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }

        if (purchasesEnabled) {
            PillAction(
                text = if (isSubmitting) "Processing..." else "Pay ₹${grouped(totalCost)} →",
                enabled = !isSubmitting,
                loading = isSubmitting,
                onClick = onPay,
            )
        } else {
            Text(
                "Fund campaigns on desktop — they'll appear in your Ads Office here.",
                style = LokipsType.sans(13),
                color = colors.muted,
                modifier = Modifier.padding(top = 6.dp),
            )
        }
    }
}

@Composable
private fun InvoiceRow(label: String, value: String, isLink: Boolean = false) {
    val colors = LokipsTheme.colors
    Row(
        Modifier.fillMaxWidth().padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, style = LokipsType.sans(14), color = colors.muted)
        Spacer(Modifier.weight(1f))
        Text(
            value,
            style = LokipsType.sans(14, FontWeight.SemiBold),
            color = if (isLink) colors.blue else colors.ink,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.width(180.dp),
            textAlign = androidx.compose.ui.text.style.TextAlign.End,
        )
    }
}

// ─── Success dialog ────────────────────────────────────────────────────────────

@Composable
private fun SuccessDialog(message: String, onDone: () -> Unit) {
    val colors = LokipsTheme.colors
    Dialog(onDismissRequest = onDone) {
        Column(
            modifier = Modifier
                .clip(RoundedCornerShape(20.dp))
                .background(colors.background)
                .padding(horizontal = 36.dp, vertical = 32.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                Modifier
                    .size(72.dp)
                    .clip(RoundedCornerShape(50))
                    .background(WizardBlue.copy(alpha = 0.1f))
                    .border(3.dp, WizardBlue, RoundedCornerShape(50)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.Check, null, tint = WizardBlue, modifier = Modifier.size(36.dp))
            }
            Text(message, style = LokipsType.sans(20, FontWeight.Bold), color = colors.ink)
            Text(
                "Your campaign is now live and running.",
                style = LokipsType.sans(14),
                color = colors.muted,
            )
            Spacer(Modifier.height(12.dp))
            PillAction(text = "Done", enabled = true, onClick = onDone)
        }
    }
}

// ─── Shared widgets ────────────────────────────────────────────────────────────

@Composable
private fun PillAction(
    text: String,
    enabled: Boolean,
    modifier: Modifier = Modifier,
    loading: Boolean = false,
    onClick: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(50.dp)
            .clip(RoundedCornerShape(50))
            .background(if (enabled) colors.blue else colors.blueDisabled)
            .clickable(enabled = enabled) { onClick() },
        contentAlignment = Alignment.Center,
    ) {
        if (loading) {
            CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
        } else {
            Text(text, style = LokipsType.sans(15, FontWeight.Bold), color = Color.White)
        }
    }
}

// ─── Display helpers ───────────────────────────────────────────────────────────

/** Wizard type-picker names — mirror web StepTypeSelect (AdsOffice.tsx:70-77). */
private fun wizardTypeName(type: AdCampaignType): String = when (type) {
    AdCampaignType.SOCIAL_FEED -> "Social Feed"
    AdCampaignType.WEB_NETWORK -> "Web Network"
    AdCampaignType.VIDEOS -> "Ads in Clips"
    AdCampaignType.CLUBS -> "Clubs"
    AdCampaignType.FINANCE_OFFICE -> "Finance Office"
    AdCampaignType.PROFILE -> "Profile Enrichment"
}

private fun subTypeSuffix(subType: String?): String = when (subType) {
    "hotspots" -> " — Hotspots"
    "spring_boost" -> " — Spring Boost"
    "recommendation" -> " — Recommendation"
    else -> ""
}

private fun isValidUrl(value: String): Boolean =
    value.isNotBlank() && Patterns.WEB_URL.matcher(value).matches()

// MARK: - ViewModel

@HiltViewModel
class CampaignWizardViewModel @Inject constructor(
    private val adRepository: AdRepository,
    private val paymentsRepository: PaymentsRepository,
    private val postRepository: PostRepository,
    private val toolRepository: ToolRepository,
    private val sessionManager: SessionManager,
    private val haptics: Haptics,
) : ViewModel() {

    data class ContentItem(val id: String, val name: String, val desc: String, val thumb: String? = null)

    data class ContentState(
        val loading: Boolean = false,
        val loaded: Boolean = false,
        val items: List<ContentItem> = emptyList(),
    )

    val currentUserId: String? get() = sessionManager.user?.id
    val currentUserName: String get() = sessionManager.user?.let { it.name.ifEmpty { it.username } } ?: ""
    val currentUserHandle: String get() = sessionManager.user?.username ?: ""
    val currentUserIsVerified: Boolean get() = sessionManager.user?.isVerified ?: false
    val currentUserTier: SubscriptionTier get() = sessionManager.user?.subscriptionTier ?: SubscriptionTier.FREE

    private val _isSubmitting = MutableStateFlow(false)
    val isSubmitting: StateFlow<Boolean> = _isSubmitting.asStateFlow()

    private val _content = MutableStateFlow(ContentState())
    val content: StateFlow<ContentState> = _content.asStateFlow()

    /** Load the user's promotable items for the chosen campaign type. */
    fun loadContent(type: AdCampaignType) {
        val uid = currentUserId
        _content.update { ContentState(loading = true) }
        viewModelScope.launch {
            val items = runCatching {
                when (type) {
                    AdCampaignType.SOCIAL_FEED -> {
                        if (uid == null) emptyList()
                        else postRepository.postsByUser(uid, null, 20).items.take(8).map { p ->
                            ContentItem(
                                id = p.id,
                                name = postName(p.content, p.id),
                                desc = com.lokips.android.core.common.RelativeTime.absolute(p.createdAt),
                                thumb = p.heroMediaUrl,
                            )
                        }
                    }
                    AdCampaignType.VIDEOS -> {
                        if (uid == null) emptyList()
                        else postRepository.postsByUser(uid, null, 20).items
                            .filter { it.media.isNotEmpty() }
                            .take(8)
                            .map { p ->
                                ContentItem(
                                    id = p.id,
                                    name = postName(p.content, p.id),
                                    desc = if (p.mediaType == PostMediaType.VIDEO) "Video" else "Photo",
                                    thumb = p.heroMediaUrl,
                                )
                            }
                    }
                    AdCampaignType.WEB_NETWORK -> {
                        toolRepository.list(ownerId = uid, limit = 50)
                            .filter { it.isPublished }
                            .map { t ->
                                ContentItem(
                                    id = t.id,
                                    name = t.name,
                                    desc = t.tagline.ifEmpty { t.category ?: "" },
                                    thumb = t.image,
                                )
                            }
                    }
                    AdCampaignType.CLUBS -> emptyList()
                    // No Android data source for funding listings — renders the
                    // "No content found" empty state (see report backendGaps).
                    AdCampaignType.FINANCE_OFFICE -> emptyList()
                    AdCampaignType.PROFILE -> emptyList()
                }
            }.getOrDefault(emptyList())
            _content.update { ContentState(loading = false, loaded = true, items = items) }
        }
    }

    private fun postName(content: String, id: String): String = when {
        content.isBlank() -> "Post #$id"
        content.length > 60 -> content.take(60) + "…"
        else -> content
    }

    /**
     * Create the campaign (server creates it as a draft), then fund it through the
     * order flow — it activates only when the ads order is paid (dev auto-settles).
     * Only invoked when `PURCHASES_ENABLED` is true.
     */
    fun submit(
        type: AdCampaignType,
        subType: String?,
        contentId: String?,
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
            val billing = AdCampaign.Billing(
                name = billingName.ifBlank { null },
                email = billingEmail.ifBlank { null },
                gst = billingGst.ifBlank { null },
            )
            val payload = CreateAdCampaignPayload(
                type = type,
                subType = subType,
                contentId = contentId?.ifBlank { null },
                amount = amount,
                durationDays = durationDays,
                goal = goal,
                websiteUrl = websiteUrl.ifBlank { null },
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
                // A dismissed checkout sheet is a cancellation, not a failure —
                // the campaign is created but inactive, and the payer can retry.
                outcome.userMessage()?.let(onError)
            }
        }
    }
}
