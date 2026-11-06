package com.lokips.android.ui.feature.refer

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.outlined.ArrowBackIosNew
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.lokips.android.core.common.ShareLinks
import com.lokips.android.data.model.ReferGiftDto
import com.lokips.android.data.model.ReferPersonDto
import com.lokips.android.ui.components.LokipsIcons

/**
 * The pieces every Refer screen shares (pack A2, A3, A9–A12).
 *
 * None of these reach the network or decide anything; they render what the
 * view-model was given.
 */

// ── A3. Header ──────────────────────────────────────────────────────────────

/**
 * The 56-tall bar. Tapping the title goes back to the hub, which is the only
 * way out of a page three taps deep without a back stack full of pop-ups.
 */
@Composable
fun ReferHeader(onBack: () -> Unit, onTitle: (() -> Unit)? = null) {
    val c = referColors
    Column {
        Row(
            Modifier.fillMaxWidth().height(56.dp).background(c.surface),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                Modifier.size(44.dp).clickable(onClick = onBack).semantics { contentDescription = "Back" },
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Outlined.ArrowBackIosNew, null, tint = c.blueInk, modifier = Modifier.size(18.dp))
            }
            if (onTitle != null) {
                Text(
                    "Refer & User Fest",
                    style = ReferType.section,
                    color = c.blueInk,
                    modifier = Modifier.clickable(onClick = onTitle),
                )
            }
        }
        HorizontalDivider(color = c.line, thickness = 1.dp)
    }
}

// ── A2. Buttons and chips ───────────────────────────────────────────────────

@Composable
fun ReferFilledButton(
    label: String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    icon: ImageVector? = null,
    onClick: () -> Unit,
) {
    val c = referColors
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    Row(
        modifier
            .height(44.dp)
            .clip(ButtonShape)
            .background(if (pressed && enabled) c.bluePressed else c.blue)
            .alpha(if (enabled) 1f else 0.5f)
            .clickable(enabled = enabled, interactionSource = interaction, indication = null, onClick = onClick)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        Text(label, style = ReferType.smallSemi, color = c.onBlue)
        if (icon != null) {
            Spacer(Modifier.size(8.dp))
            Icon(icon, null, tint = c.onBlue, modifier = Modifier.size(16.dp))
        }
    }
}

@Composable
fun ReferSecondaryButton(
    label: String?,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    describedAs: String? = null,
    onClick: () -> Unit,
) {
    val c = referColors
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    Row(
        modifier
            .height(44.dp)
            .clip(ButtonShape)
            .background(if (pressed) c.blueWash else c.surface)
            .border(1.dp, c.line, ButtonShape)
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .padding(horizontal = if (label == null) 0.dp else 16.dp)
            // Held in a local: inside `semantics` the name resolves to the
            // write-only property, whose getter throws.
            .let { base -> if (describedAs == null) base else base.semantics { contentDescription = describedAs } },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        if (icon != null) Icon(icon, null, tint = c.ink, modifier = Modifier.size(16.dp))
        if (label != null) {
            if (icon != null) Spacer(Modifier.size(8.dp))
            Text(label, style = ReferType.smallSemi, color = c.ink)
        }
    }
}

/** "Claimed", "Coming soon", "Ready to claim". */
@Composable
fun ReferChip(label: String, modifier: Modifier = Modifier) {
    val c = referColors
    Box(
        modifier.height(24.dp).clip(ChipShape).background(c.blueSoft).padding(horizontal = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, style = ReferType.tiny, color = c.blueInk)
    }
}

/** A2's card: surface, corner 28, 1dp line border, 16 padding. */
@Composable
fun ReferCard(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val c = referColors
    Box(
        modifier.fillMaxWidth().clip(CardShape).background(c.surface).border(1.dp, c.line, CardShape).padding(16.dp),
    ) { content() }
}

// ── A9. The invite link box ─────────────────────────────────────────────────

/**
 * [label] is "Invite link" on the Joining page and "Share link" on Diwali;
 * [copiedMessage] and [shareText] differ with it.
 */
@Composable
fun InviteLinkBox(
    label: String,
    url: String,
    shareText: String,
    copiedMessage: String,
    modifier: Modifier = Modifier,
) {
    val c = referColors
    val context = androidx.compose.ui.platform.LocalContext.current
    val toast = com.lokips.android.ui.components.LocalToastController.current

    Row(
        modifier
            .fillMaxWidth()
            .clip(RowShape)
            .background(c.surface)
            .border(1.dp, c.line, RowShape)
            .padding(start = 12.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Column(Modifier.weight(1f)) {
            Text(label, style = ReferType.tiny, color = c.blueInk)
            Text(
                // Without the scheme: the row is narrow and "https://" is the
                // least useful eight characters in it.
                url.removePrefix("https://").removePrefix("http://"),
                style = ReferType.smallMedium,
                color = c.ink,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        ReferSecondaryButton(
            label = null,
            icon = LokipsIcons.Share,
            describedAs = "Share invite link",
            modifier = Modifier.size(44.dp),
        ) { ShareLinks.send(context, shareText) }
        ReferFilledButton("Copy") {
            copyToClipboard(context, label, url)
            // Android 13+ shows its own "Copied" confirmation; a second toast
            // on top of it is just noise.
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) toast.show(copiedMessage)
        }
    }
}

private fun copyToClipboard(context: Context, label: String, text: String) {
    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    cm.setPrimaryClip(ClipData.newPlainText(label, text))
}

// ── A10. Tables ─────────────────────────────────────────────────────────────

/**
 * A heading with its count, a progress bar, and the table of people — padded
 * out with "Waiting" rows to [target] so the shape of what is left is visible
 * from the first friend onwards.
 */
@Composable
fun PeopleTable(
    heading: String,
    people: List<ReferPersonDto>,
    target: Int,
    status: String,
    onOpenPerson: (ReferPersonDto) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = referColors
    val shown = people.take(target)
    Column(modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(heading, style = ReferType.section, color = c.ink, modifier = Modifier.weight(1f))
            Text("${shown.size} of $target", style = ReferType.smallMedium, color = c.muted)
        }
        Spacer(Modifier.height(8.dp))
        ProgressBar(shown.size, target)
        Spacer(Modifier.height(8.dp))
        Column(
            Modifier.fillMaxWidth().clip(CardShape).background(c.surface).border(1.dp, c.line, CardShape),
        ) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp).height(24.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Name", style = ReferType.tiny, color = c.faint, modifier = Modifier.weight(1f))
                Text("Status", style = ReferType.tiny, color = c.faint)
            }
            val rows = target.coerceAtLeast(shown.size)
            repeat(rows) { i ->
                val person = shown.getOrNull(i)
                if (person == null) {
                    WaitingRow()
                } else {
                    PersonRow(person, status) { onOpenPerson(person) }
                }
                if (i < rows - 1) HorizontalDivider(color = c.line, thickness = 1.dp)
            }
        }
    }
}

@Composable
fun ProgressBar(value: Int, target: Int, modifier: Modifier = Modifier) {
    val c = referColors
    val fraction by animateFloatAsState(
        if (target <= 0) 0f else (value.toFloat() / target).coerceIn(0f, 1f),
        tween(250),
        label = "progress",
    )
    Box(modifier.fillMaxWidth().height(8.dp).clip(CircleShape).background(c.blueSoft)) {
        Box(Modifier.fillMaxWidth(fraction).height(8.dp).clip(CircleShape).background(c.blue))
    }
}

@Composable
private fun PersonRow(person: ReferPersonDto, status: String, onClick: () -> Unit) {
    val c = referColors
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(person.name, style = ReferType.smallSemi, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("@${person.handle}", style = ReferType.small, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Text(status, style = ReferType.smallMedium, color = c.blueInk)
    }
}

@Composable
private fun WaitingRow() {
    val c = referColors
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text("Waiting", style = ReferType.small, color = c.faint, modifier = Modifier.weight(1f))
        Text("—", style = ReferType.small, color = c.faint)
    }
}

// ── A11. Rules ──────────────────────────────────────────────────────────────

@Composable
fun RulesList(rules: List<String>, modifier: Modifier = Modifier) {
    val c = referColors
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Rules", style = ReferType.section, color = c.ink)
        rules.forEach { rule ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(Modifier.padding(top = 7.dp).size(4.dp).clip(CircleShape).background(c.muted))
                Text(rule, style = ReferType.small, color = c.muted)
            }
        }
    }
}

val JOINING_RULES = listOf(
    "Invite five friends who are new to Lokips. Each one signs up with your link and follows you.",
    "Each friend signs up on their own phone. Extra accounts made on the same phone don't count.",
    "Friends count only while they still follow you when you claim.",
    "You can claim one joining gift. It's picked for you when you open the box.",
    "Lokips can cancel a gift if the signups aren't real.",
)

val DIWALI_RULES = listOf(
    "Upload your own AI tool, agent or AI project on Web Network.",
    "Ten different people like it, each on their own phone. Your own like doesn't count.",
    "Runs from 3 November to 12 November 2026, ending at 11:59 pm IST.",
    "You can claim one Diwali gift. It's picked for you when you open the box.",
    "Lokips can cancel a gift if the likes aren't real.",
)

// ── A12. Gift rows and the claimed card ─────────────────────────────────────

@Composable
fun GiftRow(gift: ReferGiftDto, modifier: Modifier = Modifier) {
    val c = referColors
    val chance = gift.chanceLabel ?: "Out of stock"
    Row(
        modifier
            .fillMaxWidth()
            .clip(RowShape)
            .border(1.dp, c.line, RowShape)
            .alpha(if (gift.available) 1f else 0.5f)
            .padding(horizontal = 12.dp, vertical = 8.dp)
            .semantics { contentDescription = "${gift.name}, ${gift.detail.orEmpty()}, chance $chance" },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            Modifier.size(44.dp).clip(ButtonShape).border(1.dp, c.line, ButtonShape),
            contentAlignment = Alignment.Center,
        ) { GiftTile(gift, 36.dp) }
        Column(Modifier.weight(1f)) {
            Text(gift.name, style = ReferType.smallSemi, color = c.ink)
            if (!gift.detail.isNullOrBlank()) Text(gift.detail, style = ReferType.small, color = c.muted)
        }
        Text(chance, style = ReferType.small, color = c.muted)
    }
}

/** A5/A6's claimed state: what you got, and that it cannot happen twice. */
@Composable
fun ClaimedCard(
    gift: ReferGiftDto?,
    deliveryNote: String?,
    onceLine: String,
    modifier: Modifier = Modifier,
) {
    val c = referColors
    ReferCard(modifier) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            GiftTile(gift, 44.dp)
            Text("Claimed", style = ReferType.smallSemi, color = c.blueInk)
            Text(onceLine, style = ReferType.small, color = c.muted)
            if (gift != null) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(gift.name, style = ReferType.section, color = c.ink)
                    if (!gift.detail.isNullOrBlank()) {
                        Text("· ${gift.detail}", style = ReferType.section, color = c.muted)
                    }
                }
            }
            if (!deliveryNote.isNullOrBlank()) Text(deliveryNote, style = ReferType.small, color = c.muted)
        }
    }
}

// ── Loading and error ───────────────────────────────────────────────────────

@Composable
fun ReferErrorState(onRetry: () -> Unit, modifier: Modifier = Modifier) {
    val c = referColors
    Column(
        modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text("Couldn't load this.", style = ReferType.body, color = c.muted, textAlign = TextAlign.Center)
        ReferFilledButton("Try again", onClick = onRetry)
    }
}

/**
 * A 404 from this section is not a fault: none of `/refer*` is built yet
 * (`docs/refer-backend-todo.md`). Same words as the Fest page, because it is
 * the same situation — don't offer a retry for a route that does not exist.
 */
@Composable
fun ReferComingSoonState(modifier: Modifier = Modifier) {
    Text("Coming soon", style = ReferType.title, color = referColors.ink, modifier = modifier)
}

/** Three grey card shapes while the hub loads (A4). */
@Composable
fun ReferSkeleton(modifier: Modifier = Modifier, count: Int = 3) {
    val c = referColors
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        repeat(count) {
            Box(Modifier.fillMaxWidth().height(108.dp).clip(CardShape).background(c.line.copy(alpha = 0.4f)))
        }
    }
}

// ── A12. The pop-up shell ───────────────────────────────────────────────────

/**
 * Both pop-ups: a centred card over the scrim, with a title and a close box.
 * Tapping the scrim or the X closes it; so does the system back button,
 * because [androidx.compose.ui.window.Dialog] wires that up for free.
 */
@Composable
fun ReferSheet(
    title: String,
    description: String?,
    onClose: () -> Unit,
    content: @Composable () -> Unit,
) {
    val c = referColors
    androidx.compose.ui.window.Dialog(
        onDismissRequest = onClose,
        properties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .padding(16.dp)
                .widthIn(max = 448.dp)
                .clip(SheetShape)
                .background(c.surface)
                .border(1.dp, c.line, SheetShape)
                .padding(16.dp),
        ) {
            Column {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(title, style = ReferType.heading, color = c.ink, modifier = Modifier.weight(1f))
                    Box(
                        Modifier.size(44.dp).clickable(onClick = onClose).semantics { contentDescription = "Close" },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.Filled.Close, null, tint = c.ink, modifier = Modifier.size(20.dp))
                    }
                }
                if (description != null) {
                    Spacer(Modifier.height(8.dp))
                    Text(description, style = ReferType.small, color = c.muted)
                }
                Spacer(Modifier.height(16.dp))
                content()
            }
        }
    }
}
