package com.lokips.android.ui.feature.refer

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.ReferGiftDto
import com.lokips.android.ui.components.LocalToastController
import kotlinx.coroutines.delay
import java.time.Instant

/**
 * Refer & User Fest — the hub and its three pages (pack A4–A7, A12).
 *
 * Every screen takes the shared [ReferViewModel] as a parameter rather than
 * building its own, so a page opened from anywhere has the data the one before
 * it had.
 */

// ── Shared page frame ───────────────────────────────────────────────────────

/** A3's header plus A2's margins, and the 768 cap so a tablet is not one long line. */
@Composable
private fun ReferPage(
    onBack: () -> Unit,
    onTitle: (() -> Unit)?,
    topPadding: Int,
    content: @Composable () -> Unit,
) {
    val c = referColors
    Column(Modifier.fillMaxSize().background(c.paper)) {
        ReferHeader(onBack = onBack, onTitle = onTitle)
        Box(Modifier.fillMaxWidth().verticalScroll(rememberScrollState())) {
            Column(
                Modifier
                    .align(Alignment.TopCenter)
                    .widthIn(max = MaxContentWidth)
                    .fillMaxWidth()
                    .padding(
                        PaddingValues(
                            start = SidePadding,
                            end = SidePadding,
                            top = topPadding.dp,
                            bottom = BottomPadding,
                        ),
                    ),
            ) { content() }
        }
    }
}

// ── A4. Hub ─────────────────────────────────────────────────────────────────

@Composable
fun ReferHubScreen(
    vm: ReferViewModel,
    onBack: () -> Unit,
    onOpenJoining: () -> Unit,
    onOpenDiwali: () -> Unit,
    onOpenFest: () -> Unit,
) {
    val c = referColors
    val state by vm.hub.collectAsState()
    LaunchedEffect(Unit) { vm.loadHub() }

    ReferPage(onBack = onBack, onTitle = null, topPadding = 32) {
        Text("Refer & User Fest", style = ReferType.title, color = c.ink)
        Spacer(Modifier.height(8.dp))
        Text(
            "Collect the joining gift after five friends have joined and followed you.",
            style = ReferType.body,
            color = c.muted,
        )
        Spacer(Modifier.height(32.dp))

        when (val s = state) {
            is ReferViewModel.Remote.Loading -> ReferSkeleton()
            is ReferViewModel.Remote.Unavailable -> ReferComingSoonState()
            is ReferViewModel.Remote.Failed -> ReferErrorState(onRetry = { vm.loadHub() })
            is ReferViewModel.Remote.Ready -> {
                val hub = s.value
                JoiningCard(hub.firstName, hub.joining, onOpenJoining)
                val diwali = hub.diwali
                if (diwali != null && diwali.visible) {
                    Spacer(Modifier.height(16.dp))
                    DiwaliCard(diwali, onOpenDiwali)
                }
                Spacer(Modifier.height(16.dp))
                FestCard(onOpenFest)
            }
        }
    }
}

/** A4's card shell: the whole thing is tappable, and the border turns blue while pressed. */
@Composable
private fun HubCardShell(onClick: () -> Unit, content: @Composable () -> Unit) {
    val c = referColors
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    Box(
        Modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(c.surface)
            .border(1.dp, if (pressed) c.blue else c.line, CardShape)
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .padding(16.dp),
    ) { content() }
}

@Composable
private fun JoiningCard(firstName: String?, j: com.lokips.android.data.model.ReferHubJoiningDto, onOpen: () -> Unit) {
    val c = referColors
    val claim = j.claim
    HubCardShell(onOpen) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            CyclingGiftBox(j.gifts, GiftBoxSize.SMALL)
            Column(Modifier.weight(1f)) {
                Text(
                    when {
                        claim != null -> "Joining gift claimed."
                        firstName.isNullOrBlank() -> "Claim your Joining gift now."
                        else -> "Hey $firstName! Claim your Joining gift now."
                    },
                    style = ReferType.section,
                    color = c.ink,
                )
                Spacer(Modifier.height(4.dp))
                when {
                    claim != null -> Text(giftLine(claim.gift), style = ReferType.small, color = c.muted)
                    j.canClaim -> ReferChip("Ready to claim")
                    else -> Text(
                        "${j.joined} of ${j.target} joined · ${j.followed} of ${j.target} followed",
                        style = ReferType.small,
                        color = c.muted,
                    )
                }
            }
            if (claim != null) ReferChip("Claimed") else Chevron()
        }
    }
}

@Composable
private fun DiwaliCard(d: com.lokips.android.data.model.ReferHubDiwaliDto, onOpen: () -> Unit) {
    val c = referColors
    val claim = d.claim
    val ends = shortDate(d.endsAt)
    HubCardShell(onOpen) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            CyclingGiftBox(d.gifts, GiftBoxSize.SMALL)
            Column(Modifier.weight(1f)) {
                Text("Diwali Gift", style = ReferType.section, color = c.ink)
                Text("Have an idea? Let's build it together.", style = ReferType.small, color = c.muted)
                Spacer(Modifier.height(4.dp))
                when {
                    claim != null -> Text(giftLine(claim.gift), style = ReferType.small, color = c.muted)
                    d.canClaim -> ReferChip("Ready to claim")
                    !d.hasUpload -> Text(endsSuffix("Upload a tool to start", ends), style = ReferType.small, color = c.muted)
                    else -> Text(
                        endsSuffix("${d.likes} of ${d.target} likes", ends),
                        style = ReferType.small,
                        color = c.muted,
                    )
                }
            }
            when {
                claim != null -> ReferChip("Claimed")
                // The reference build puts the filled button here when it is
                // ready, and it is the one card where the next action is
                // unambiguous.
                d.canClaim -> ReferFilledButton("Claim gift", icon = Icons.AutoMirrored.Outlined.ArrowForward, onClick = onOpen)
                else -> Chevron()
            }
        }
    }
}

@Composable
private fun FestCard(onOpen: () -> Unit) {
    val c = referColors
    HubCardShell(onOpen) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("User Fest", style = ReferType.section, color = c.ink)
            ReferChip("Coming soon")
            Spacer(Modifier.weight(1f))
            Chevron()
        }
    }
}

@Composable
private fun Chevron() {
    Icon(Icons.Outlined.ChevronRight, null, tint = referColors.blueInk, modifier = Modifier.size(20.dp))
}

// ── A5. Joining gift ────────────────────────────────────────────────────────

@Composable
fun ReferJoiningScreen(
    vm: ReferViewModel,
    onBack: () -> Unit,
    onHome: () -> Unit,
    onOpenProfile: (String) -> Unit,
) {
    val c = referColors
    val state by vm.joining.collectAsState()
    LaunchedEffect(Unit) { vm.loadJoining() }
    var showGifts by remember { mutableStateOf(false) }

    ReferPage(onBack = onBack, onTitle = onHome, topPadding = 24) {
        when (val s = state) {
            is ReferViewModel.Remote.Loading -> ReferSkeleton(count = 2)
            is ReferViewModel.Remote.Unavailable -> ReferComingSoonState()
            is ReferViewModel.Remote.Failed -> ReferErrorState(onRetry = { vm.loadJoining() })
            is ReferViewModel.Remote.Ready -> {
                val d = s.value
                Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                    CyclingGiftBox(d.gifts, GiftBoxSize.STAGE)
                }
                Spacer(Modifier.height(16.dp))
                Text("Joining gift", style = ReferType.title, color = c.ink)
                Spacer(Modifier.height(8.dp))
                Text(
                    "Invite five friends to Lokips. When each of them has joined and followed you, " +
                        "you receive one gift from the list.",
                    style = ReferType.body,
                    color = c.muted,
                )
                Spacer(Modifier.height(16.dp))
                ReferSecondaryButton("See all gifts", modifier = Modifier.fillMaxWidth()) { showGifts = true }

                if (!d.inviteUrl.isNullOrBlank()) {
                    Spacer(Modifier.height(16.dp))
                    InviteLinkBox(
                        label = "Invite link",
                        url = d.inviteUrl,
                        shareText = "Join me on Lokips. ${d.inviteUrl}",
                        copiedMessage = "Invite link copied.",
                    )
                }

                Spacer(Modifier.height(24.dp))
                PeopleTable("Sign up", d.joined, d.target, "Joined", { onOpenProfile(it.handle) })
                Spacer(Modifier.height(24.dp))
                PeopleTable("Followed you", d.followed, d.target, "Following", { onOpenProfile(it.handle) })

                Spacer(Modifier.height(24.dp))
                if (d.claim != null) {
                    ClaimedCard(d.claim.gift, d.claim.deliveryNote, "This joining gift cannot be claimed again.")
                } else {
                    ReferFilledButton(
                        "Claim reward",
                        modifier = Modifier.fillMaxWidth(),
                        enabled = d.canClaim,
                        icon = Icons.AutoMirrored.Outlined.ArrowForward,
                    ) { vm.openGift("joining") }
                    if (!d.canClaim && !d.reason.isNullOrBlank()) {
                        Spacer(Modifier.height(8.dp))
                        Text(
                            d.reason,
                            style = ReferType.small,
                            color = c.muted,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }

                Spacer(Modifier.height(24.dp))
                RulesList(JOINING_RULES)

                if (showGifts) {
                    GiftsSheet(
                        gifts = d.gifts,
                        description = "You receive one of these after five friends have joined and followed you. " +
                            "One gift is picked for you when you open the box.",
                        onClose = { showGifts = false },
                    )
                }
            }
        }
    }
    YourGiftSheet(vm)
}

// ── A6. Diwali Gift ─────────────────────────────────────────────────────────

@Composable
fun ReferDiwaliScreen(
    vm: ReferViewModel,
    onBack: () -> Unit,
    onHome: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenTool: (String) -> Unit,
    onUpload: () -> Unit,
) {
    val c = referColors
    val state by vm.diwali.collectAsState()
    LaunchedEffect(Unit) { vm.loadDiwali() }
    var showGifts by remember { mutableStateOf(false) }

    ReferPage(onBack = onBack, onTitle = onHome, topPadding = 24) {
        when (val s = state) {
            is ReferViewModel.Remote.Loading -> ReferSkeleton(count = 2)
            is ReferViewModel.Remote.Unavailable -> ReferComingSoonState()
            is ReferViewModel.Remote.Failed -> ReferErrorState(onRetry = { vm.loadDiwali() })
            is ReferViewModel.Remote.Ready -> {
                val d = s.value
                // Ended, and nothing claimed: the stage box does not cycle and
                // there is nothing to do but leave.
                val overAndEmpty = d.ended && d.claim == null

                Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                    if (overAndEmpty) {
                        GiftBox(d.gifts.firstOrNull(), GiftBoxSize.STAGE, open = false)
                    } else {
                        CyclingGiftBox(d.gifts, GiftBoxSize.STAGE)
                    }
                }
                Spacer(Modifier.height(16.dp))
                Text("Diwali Gift", style = ReferType.title, color = c.ink)

                if (overAndEmpty) {
                    Spacer(Modifier.height(8.dp))
                    Text("The Diwali Gift has ended.", style = ReferType.body, color = c.muted)
                    Spacer(Modifier.height(24.dp))
                    ReferSecondaryButton("Back", modifier = Modifier.fillMaxWidth(), onClick = onBack)
                    return@ReferPage
                }

                Spacer(Modifier.height(8.dp))
                Text("Have an idea? Let's build it together.", style = ReferType.body, color = c.muted)
                Spacer(Modifier.height(12.dp))
                Text(
                    "Upload your AI tool, agent, or AI project on Web Network. Invite ten friends to like it, " +
                        "and you receive a surprise gift.",
                    style = ReferType.body,
                    color = c.muted,
                )
                val ends = shortDate(d.endsAt)
                if (ends != null) {
                    Spacer(Modifier.height(8.dp))
                    Text("Ends $ends", style = ReferType.smallSemi, color = c.blueInk)
                }
                Spacer(Modifier.height(16.dp))
                ReferSecondaryButton("See all gifts", modifier = Modifier.fillMaxWidth()) { showGifts = true }

                val upload = d.upload
                if (upload == null) {
                    Spacer(Modifier.height(16.dp))
                    ReferCard {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text(
                                "Upload your AI tool, agent or AI project on Web Network to start.",
                                style = ReferType.body,
                                color = c.muted,
                            )
                            ReferFilledButton("Upload on Web Network", modifier = Modifier.fillMaxWidth(), onClick = onUpload)
                        }
                    }
                } else {
                    if (!upload.url.isNullOrBlank()) {
                        Spacer(Modifier.height(16.dp))
                        InviteLinkBox(
                            label = "Share link",
                            url = upload.url,
                            shareText = "Have an idea? Let's build it together. ${upload.url}",
                            copiedMessage = "Link copied.",
                        )
                    }
                    Spacer(Modifier.height(16.dp))
                    ReferCard(Modifier.clickable { onOpenTool(upload.id) }) {
                        Column {
                            Text("On Web Network", style = ReferType.smallSemi, color = c.blueInk)
                            Text(upload.name, style = ReferType.section, color = c.ink)
                            Text(uploadKindLabel(upload.kind), style = ReferType.small, color = c.muted)
                        }
                    }
                    Spacer(Modifier.height(24.dp))
                    PeopleTable("Likes", d.likes, d.target, "Liked", { onOpenProfile(it.handle) })
                }

                Spacer(Modifier.height(24.dp))
                if (d.claim != null) {
                    ClaimedCard(d.claim.gift, d.claim.deliveryNote, "This Diwali gift cannot be claimed again.")
                } else {
                    ReferFilledButton(
                        "Claim gift",
                        modifier = Modifier.fillMaxWidth(),
                        enabled = d.canClaim,
                        icon = Icons.AutoMirrored.Outlined.ArrowForward,
                    ) { vm.openGift("diwali") }
                    if (!d.canClaim && !d.reason.isNullOrBlank()) {
                        Spacer(Modifier.height(8.dp))
                        Text(
                            d.reason,
                            style = ReferType.small,
                            color = c.muted,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }

                Spacer(Modifier.height(24.dp))
                RulesList(DIWALI_RULES)

                Spacer(Modifier.height(32.dp))
                HorizontalDivider(color = c.line, thickness = 1.dp)
                Spacer(Modifier.height(24.dp))
                Text("What is Developer Help?", style = ReferType.section, color = c.ink)
                Spacer(Modifier.height(8.dp))
                Text(
                    "A team of experienced engineers to consult and help you, at no cost, for one month.",
                    style = ReferType.body,
                    color = c.muted,
                )

                if (showGifts) {
                    GiftsSheet(
                        gifts = d.gifts,
                        description = "You receive one of these after ten friends have liked your tool, agent, " +
                            "or project. One gift is picked for you when you open the box.",
                        onClose = { showGifts = false },
                    )
                }
            }
        }
    }
    YourGiftSheet(vm)
}

// ── A7. User Fest ───────────────────────────────────────────────────────────

@Composable
fun ReferFestScreen(onBack: () -> Unit, onHome: () -> Unit) {
    val c = referColors
    ReferPage(onBack = onBack, onTitle = onHome, topPadding = 24) {
        Text("User Fest", style = ReferType.smallSemi, color = c.blueInk)
        Spacer(Modifier.height(8.dp))
        Text("Coming soon", style = ReferType.title, color = c.ink)
        Spacer(Modifier.height(24.dp))
        ReferSecondaryButton("Back to Refer & User Fest", modifier = Modifier.fillMaxWidth(), onClick = onHome)
    }
}

// ── A12. Pop-ups ────────────────────────────────────────────────────────────

@Composable
private fun GiftsSheet(gifts: List<ReferGiftDto>, description: String, onClose: () -> Unit) {
    ReferSheet(title = "Gifts", description = description, onClose = onClose) {
        Column(
            // A12 caps the pop-up at 640 tall and scrolls inside; the title,
            // description and padding take the rest of it.
            Modifier.heightIn(max = 480.dp).verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            gifts.forEach { GiftRow(it) }
        }
    }
}

/**
 * A12's "Your gift". The box is not tappable for the first 0.4 s, so a double
 * tap on Claim cannot open it before the person has seen it.
 */
@Composable
private fun YourGiftSheet(vm: ReferViewModel) {
    val c = referColors
    val phase by vm.claim.collectAsState()
    val toast = LocalToastController.current

    (phase as? ReferViewModel.ClaimPhase.Refused)?.let { refused ->
        LaunchedEffect(refused) {
            toast.show(refused.message)
            vm.clearRefusal()
        }
        return
    }
    if (phase is ReferViewModel.ClaimPhase.Closed) return

    var armed by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        delay(400)
        armed = true
    }

    val opened = phase as? ReferViewModel.ClaimPhase.Opened
    val gift = opened?.claim?.gift
    val still = rememberAnimationsRemoved()

    ReferSheet(
        title = gift?.name ?: "Your gift",
        description = gift?.detail ?: "Tap to open",
        onClose = { vm.closeGift() },
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
            GiftBox(
                gift = gift,
                size = GiftBoxSize.STAGE,
                open = opened != null,
                // Remove-animations still shows the prize here; a box that
                // never opens would read as a claim that failed.
                instant = still,
                modifier = Modifier.clickable(
                    enabled = (armed && phase is ReferViewModel.ClaimPhase.Waiting) ||
                        phase is ReferViewModel.ClaimPhase.Failed,
                ) { vm.drawGift() },
            )
            Spacer(Modifier.height(8.dp))
            when (val p = phase) {
                is ReferViewModel.ClaimPhase.Opening -> Text("Opening…", style = ReferType.smallSemi, color = c.blueInk)
                is ReferViewModel.ClaimPhase.Failed -> Text(
                    "Couldn't open your gift. Tap to try again.",
                    style = ReferType.smallSemi,
                    color = c.blueInk,
                    textAlign = TextAlign.Center,
                )
                is ReferViewModel.ClaimPhase.Opened -> {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(p.claim.gift?.name.orEmpty(), style = ReferType.section, color = c.ink)
                        val detail = p.claim.gift?.detail
                        if (!detail.isNullOrBlank()) Text("· $detail", style = ReferType.section, color = c.muted)
                    }
                    if (!p.claim.deliveryNote.isNullOrBlank()) {
                        Spacer(Modifier.height(8.dp))
                        Text(
                            p.claim.deliveryNote,
                            style = ReferType.small,
                            color = c.muted,
                            textAlign = TextAlign.Center,
                        )
                    }
                }
                else -> Text("Tap to open", style = ReferType.smallSemi, color = c.blueInk)
            }
        }
    }
}

// ── Small helpers ───────────────────────────────────────────────────────────

/** "{gift name} · {gift detail}", the claimed card's one-liner. */
private fun giftLine(gift: ReferGiftDto?): String = when {
    gift == null -> ""
    gift.detail.isNullOrBlank() -> gift.name
    else -> "${gift.name} · ${gift.detail}"
}

private fun endsSuffix(text: String, ends: String?): String =
    if (ends == null) text else "$text · Ends $ends"

/** "12 Nov", in the phone's locale. Null when the server sent no date. */
private fun shortDate(iso: String?): String? =
    iso?.let { runCatching { RelativeTime.absolute(Instant.parse(it).toEpochMilli()) }.getOrNull() }

private fun uploadKindLabel(kind: String): String = when (kind) {
    "agent" -> "Agent"
    "project" -> "AI project"
    else -> "AI tool"
}
