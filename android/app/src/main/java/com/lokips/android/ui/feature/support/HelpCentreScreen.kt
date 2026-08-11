package com.lokips.android.ui.feature.support

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.lokips.android.ui.components.LokipsPillButton
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.components.PillKind
import com.lokips.android.ui.components.lokipsCard
import com.lokips.android.core.common.LegalLinks
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/** One help category — mirrors web `HELP_CATEGORIES` (HelpCentre.tsx:5-14). */
private data class HelpCategory(val id: String, val icon: String, val label: String)

private val HELP_CATEGORIES = listOf(
    HelpCategory("getting-started", "🚀", "Getting Started"),
    HelpCategory("account", "👤", "Account & Profile"),
    HelpCategory("feed", "📱", "Feed & Posts"),
    HelpCategory("tools", "🔧", "AI Tools & Publishing"),
    HelpCategory("clubs", "🏛️", "Clubs"),
    HelpCategory("messages", "✉️", "Messages"),
    HelpCategory("privacy", "🔒", "Privacy & Safety"),
    HelpCategory("billing", "💰", "Finance & Billing"),
)

/** One FAQ — mirrors web `ALL_FAQS` (HelpCentre.tsx:17-70). */
private data class Faq(val category: String, val question: String, val answer: String)

private val ALL_FAQS = listOf(
    // Getting Started
    Faq("getting-started", "What is Lokips?", "Lokips is a social + tech networking platform where you can micro-blog, upload AI tools, models, and projects, join clubs, and collaborate with developers and creators. Think of it as X.com meets GitHub meets Product Hunt."),
    Faq("getting-started", "How do I create an account?", "Click \"Sign Up\" on the auth page. Enter your name, username, and password. Then complete the onboarding by selecting topics you're interested in and following some accounts. Your personalized feed will be ready immediately."),
    Faq("getting-started", "How do I navigate the platform?", "Use the sidebar (desktop) or bottom navigation bar (mobile). The main sections are: Social (feed), Clubs (communities), Web Network (AI tools marketplace), Messages (DMs), Profile, and more."),
    Faq("getting-started", "Is Lokips free to use?", "Yes! Lokips is free to use. You can post, browse tools, join clubs, and message others at no cost. Some premium features may be introduced in the future."),
    // Account & Profile
    Faq("account", "How do I edit my profile?", "Go to your Profile page and click \"Edit Profile\". You can change your display name, bio, profile picture, banner image, and other details."),
    Faq("account", "How do I change my username?", "Go to Settings & Privacy → Account → Username → Edit. Your username must be unique and can contain letters, numbers, and underscores."),
    Faq("account", "How do I change my password?", "Go to Settings & Privacy → Account → Password → Change. You'll need to enter your current password and then your new password twice."),
    Faq("account", "How do I delete my account?", "Go to Settings & Privacy → Account → Deactivate your account. This will log you out and hide your profile. Note: this cannot be undone in the current version."),
    Faq("account", "How do I make my account private?", "Go to Settings & Privacy → Privacy & Safety → toggle \"Private Account\". When enabled, only approved followers can see your posts."),
    // Feed & Posts
    Faq("feed", "How do I create a post?", "Click on the \"What's going on?\" composer at the top of your Social feed. Type your content, optionally add images, and click \"Post\". You can also create thread posts by clicking the thread icon."),
    Faq("feed", "How do I use hashtags?", "Add # before a word in your post (e.g., #AI, #WebDev). Hashtags make your posts discoverable. Clicking a hashtag shows all posts with that tag."),
    Faq("feed", "How does the feed algorithm work?", "Your feed is personalized based on: topics you selected during onboarding, accounts you follow, posts you've liked and engaged with, and trending content on the platform."),
    Faq("feed", "How do I save a post?", "Click the bookmark icon on any post. Saved posts appear in your Profile → Saved tab."),
    Faq("feed", "How do I report a post?", "Click the ⋯ (three dots) menu on any post and select \"Report post\". Choose the reason and submit. Our team will review it."),
    Faq("feed", "Can I pin a post to my profile?", "Yes! Click ⋯ on your own post and select \"Pin to profile\". The pinned post appears at the top of your profile for all visitors."),
    Faq("feed", "What is fact-checking?", "Click ⋯ on any post and select \"Request fact check\". Our team reviews the post and may add a community note visible to all users — similar to X.com's Community Notes."),
    // AI Tools & Publishing
    Faq("tools", "How do I publish an AI tool?", "Go to the Publish page from the sidebar. Fill in your tool's name, description, category, website URL, and upload a code library (.zip file). The platform will auto-detect the tech stack used."),
    Faq("tools", "What file formats can I upload?", "You can upload .zip and .rar files as code libraries. The platform extracts and displays the file structure like GitHub, and auto-detects technologies used (React, Python, Node.js, etc.)."),
    Faq("tools", "How do I find AI tools?", "Go to Web Network from the sidebar. Browse by category, search by keyword, or use the voice/image search features. Featured tools appear at the top."),
    Faq("tools", "How does the smart search work?", "The Web Network search understands natural language. Type tool names for instant results, or describe what you need (like \"I need text to speech tools\") and the platform finds matching tools."),
    Faq("tools", "Can I monetize my tools?", "Yes! When publishing a tool, you can set a price and add your subscription URL. Users who click \"Purchase\" are redirected to your payment page."),
    // Clubs
    Faq("clubs", "What are clubs?", "Clubs are community groups where people with shared interests can post, discuss, and collaborate. Think of them as focused forums or Discord servers within Lokips."),
    Faq("clubs", "How do I create a club?", "Go to the Clubs page and click \"Create Club\". Fill in the name, description, category, and rules. You can make it public (anyone can join) or private (approval required)."),
    Faq("clubs", "How do I manage my club?", "As a club owner, click \"Manage\" on your club page. You can manage members, approve join requests, post announcements, review reported posts, and update settings."),
    Faq("clubs", "Can I post in clubs?", "Yes! Each club has its own mini-composer. Posts in clubs are visible only to club members and don't appear in the main Social feed."),
    // Messages
    Faq("messages", "How do I send a direct message?", "Go to Messages from the sidebar. Click the \"+\" button, search for a user, and start chatting. You can also start a DM from someone's profile page."),
    Faq("messages", "Can I send images and files in messages?", "Yes! Click the \"+\" button in the chat input to attach photos, videos, documents, or share your location."),
    Faq("messages", "How do I reply to a specific message?", "Double-tap (or long-press on mobile) on any message to reply to it. Your reply will show a reference to the original message."),
    Faq("messages", "Can I control who messages me?", "Yes! Go to Settings & Privacy → Privacy & Safety → \"Who can send you direct messages\". Options: Everyone, People you follow, or Nobody."),
    // Privacy & Safety
    Faq("privacy", "How do I block someone?", "Click ⋯ on their post → click their @username → select \"Block\". Blocked users can't see your profile or interact with your content."),
    Faq("privacy", "How do I mute someone?", "Click ⋯ on their post → click their @username → select \"Mute\". Muted users' posts won't appear in your feed, but they can still follow you."),
    Faq("privacy", "How do I unblock or unmute someone?", "Go to Settings & Privacy → Blocked & Muted. You'll see lists of blocked and muted users with options to unblock/unmute."),
    Faq("privacy", "How do I mute specific words?", "Go to Settings & Privacy → Content Preferences → Muted Words. Add any words you want to filter. Posts containing those words won't appear in your feed."),
    Faq("privacy", "Is my data safe?", "Your data is stored locally on your device (localStorage). We do not send your data to external servers in the current version. When backend is connected, all data will be encrypted and stored securely."),
    // Finance & Billing
    Faq("billing", "What is the Executive Room?", "The Executive Room is your financial hub on Lokips. It shows your earnings from tool sales, subscription revenue, and payment history. This feature is being expanded."),
    Faq("billing", "How do I get paid for my tools?", "When users purchase your tools, payments go through your subscription URL. In the future, Lokips will offer integrated payment processing."),
    Faq("billing", "Are there any platform fees?", "Currently there are no platform fees. When integrated payments launch, Lokips will take a small percentage to maintain the platform."),
)

private data class QuickLink(val icon: String, val label: String, val desc: String, val href: String)



private val QUICK_LINKS = listOf(
    QuickLink("📝", "Community Guidelines", "Rules for posting and interacting", LegalLinks.GUIDELINES),
    QuickLink("🔒", "Privacy Policy", "How we handle your data", LegalLinks.PRIVACY),
    QuickLink("📋", "Terms of Service", "Platform usage terms", LegalLinks.TERMS),
    QuickLink("🛡️", "Safety Centre", "Reporting and blocking users", LegalLinks.ABOUT),
)

/**
 * Help Centre (FAQ) — port of web `HelpCentre.tsx`. Static search + category
 * filter + expandable FAQ accordion + quick links + a "Still need help?" block.
 * PUSHED → back arrow. [onContactSupport] opens the ticket hub; [onReportBug]
 * opens the file-a-ticket screen.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HelpCentreScreen(
    onBack: () -> Unit,
    onContactSupport: () -> Unit,
    onReportBug: () -> Unit,
) {
    val colors = LokipsTheme.colors

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Help Centre", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        HelpCentreContent(
            onContactSupport = onContactSupport,
            onReportBug = onReportBug,
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun HelpCentreContent(
    onContactSupport: () -> Unit,
    onReportBug: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    val uriHandler = LocalUriHandler.current

    var searchQuery by remember { mutableStateOf("") }
    var activeCategory by remember { mutableStateOf<String?>(null) }
    var expandedFaq by remember { mutableStateOf<Int?>(null) }

    val query = searchQuery.trim()
    val filteredFaqs = when {
        query.isNotEmpty() -> ALL_FAQS.filter {
            it.question.contains(query, ignoreCase = true) ||
                it.answer.contains(query, ignoreCase = true) ||
                it.category.contains(query, ignoreCase = true)
        }
        activeCategory != null -> ALL_FAQS.filter { it.category == activeCategory }
        else -> ALL_FAQS
    }

    val faqSectionTitle = when {
        query.isNotEmpty() -> "Search Results"
        activeCategory != null -> HELP_CATEGORIES.firstOrNull { it.id == activeCategory }?.label ?: "Frequently Asked Questions"
        else -> "Frequently Asked Questions"
    }

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 20.dp),
    ) {
        // Header
        item {
            Text("Help Centre", style = LokipsType.sans(26, FontWeight.Bold), color = colors.ink)
            Spacer(Modifier.size(4.dp))
            Text(
                "Find answers, get support, and learn how to use Lokips.",
                style = LokipsType.sans(15),
                color = colors.muted,
            )
            Spacer(Modifier.size(20.dp))
        }

        // Search
        item {
            LokipsTextField(
                value = searchQuery,
                onValueChange = { searchQuery = it; activeCategory = null },
                placeholder = "Search for help...",
            )
            Spacer(Modifier.size(if (query.isEmpty()) 24.dp else 12.dp))
        }

        // Browse by Topic (hidden while searching)
        if (query.isEmpty()) {
            item {
                Text("Browse by Topic", style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink)
                Spacer(Modifier.size(10.dp))
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    HELP_CATEGORIES.forEach { cat ->
                        CategoryPill(
                            label = "${cat.icon} ${cat.label}",
                            selected = activeCategory == cat.id,
                            onClick = {
                                activeCategory = if (activeCategory == cat.id) null else cat.id
                                expandedFaq = null
                            },
                        )
                    }
                }
                Spacer(Modifier.size(24.dp))
            }
        } else {
            // Result count
            item {
                val n = filteredFaqs.size
                Text(
                    "$n result${if (n != 1) "s" else ""} for \"$searchQuery\"",
                    style = LokipsType.sans(14),
                    color = colors.muted,
                )
                Spacer(Modifier.size(12.dp))
            }
        }

        // FAQ section heading
        item {
            Text(faqSectionTitle, style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink)
            Spacer(Modifier.size(12.dp))
        }

        // FAQ list / empty state
        if (filteredFaqs.isEmpty()) {
            item {
                Text(
                    "No results found. Try different keywords.",
                    style = LokipsType.sans(15),
                    color = colors.muted,
                    modifier = Modifier.fillMaxWidth().padding(vertical = 24.dp),
                )
            }
        } else {
            filteredFaqs.forEachIndexed { i, faq ->
                item(key = "${faq.category}-${faq.question}") {
                    FaqRow(
                        faq = faq,
                        expanded = expandedFaq == i,
                        onToggle = { expandedFaq = if (expandedFaq == i) null else i },
                    )
                    HorizontalDivider(color = colors.hover)
                }
            }
        }

        // Quick Links
        item {
            Spacer(Modifier.size(32.dp))
            Text("Quick Links", style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink)
            Spacer(Modifier.size(12.dp))
        }
        items(QUICK_LINKS) { link ->
            QuickLinkCard(link) { uriHandler.openUri(link.href) }
            Spacer(Modifier.size(12.dp))
        }

        // Still need help?
        item {
            Spacer(Modifier.size(20.dp))
            Column(
                modifier = Modifier.fillMaxWidth().lokipsCard(padding = 24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text("Still need help?", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
                Text(
                    "Our support team is here to assist you.",
                    style = LokipsType.sans(14),
                    color = colors.muted,
                )
                Spacer(Modifier.size(12.dp))
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    LokipsPillButton(
                        text = "📧 Contact Support",
                        onClick = onContactSupport,
                        height = 40.dp,
                        fontSize = 14,
                    )
                    LokipsPillButton(
                        text = "🐛 Report a Bug",
                        onClick = onReportBug,
                        kind = PillKind.OUTLINE,
                        height = 40.dp,
                        fontSize = 14,
                    )
                }
            }
        }
    }
}

@Composable
private fun CategoryPill(label: String, selected: Boolean, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Text(
        text = label,
        style = LokipsType.sans(14, if (selected) FontWeight.SemiBold else FontWeight.Medium),
        color = if (selected) colors.onBrand else colors.ink,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(if (selected) colors.blue else colors.surface)
            .border(1.dp, if (selected) colors.blue else colors.border, RoundedCornerShape(50))
            .clickable { onClick() }
            .padding(horizontal = 16.dp, vertical = 8.dp),
    )
}

@Composable
private fun FaqRow(faq: Faq, expanded: Boolean, onToggle: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxWidth().clickable { onToggle() }) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                faq.question,
                style = LokipsType.sans(15, FontWeight.SemiBold),
                color = colors.ink,
                modifier = Modifier.weight(1f).padding(end = 12.dp),
            )
            Icon(
                Icons.Filled.KeyboardArrowDown,
                contentDescription = if (expanded) "Collapse" else "Expand",
                tint = colors.muted,
                modifier = Modifier.rotate(if (expanded) 180f else 0f),
            )
        }
        AnimatedVisibility(visible = expanded) {
            Text(
                faq.answer,
                style = LokipsType.sans(14),
                color = colors.muted,
                modifier = Modifier.fillMaxWidth().padding(bottom = 14.dp),
            )
        }
    }
}

@Composable
private fun QuickLinkCard(link: QuickLink, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .border(1.dp, colors.hover, RoundedCornerShape(12.dp))
            .clickable { onClick() }
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(link.icon, style = LokipsType.sans(24))
        Spacer(Modifier.size(6.dp))
        Text(link.label, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
        Text(link.desc, style = LokipsType.sans(13), color = colors.muted)
    }
}
