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
import com.lokips.android.data.model.LokipsService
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
    HelpCategory("developer-help", "👨‍💻", "Developer Help"),
)

/**
 * One FAQ — originally mirrored web `ALL_FAQS` (HelpCentre.tsx:17-70); extended with
 * content from "Questions and answers for help centre .pages" (Developer Help
 * category, and refreshed answers across existing categories). Subscription-benefit
 * answers follow Blank 60.pdf (24 Sep 2026).
 * Jobs & Work was removed with the Work section (2026-09-12).
 */
private data class Faq(val category: String, val question: String, val answer: String)

private val ALL_FAQS = listOf(
    // Getting Started
    Faq("getting-started", "What is Lokips?", "Lokips is a networking and project management platform where you can upload your projects and AI tools to the Web Network, collaborate with others on projects, micro-blog on the social feed, get instant Dev Consultation help, and join clubs."),
    Faq("getting-started", "How do I create an account?", "Click \"Sign Up\" on the auth page. Enter your name, username, and password. Then complete the onboarding by selecting topics you're interested in and following some accounts. Your feed will be ready immediately, starting with new posts from the accounts you follow."),
    Faq("getting-started", "How do I navigate the platform?", "Use the sidebar (desktop) or bottom navigation bar (mobile). The main sections are: Social (feed), Clubs (communities), Web Network (AI tools marketplace), Messages (DMs), Profile, and more."),
    Faq("getting-started", "Is Lokips free to use?", "Yes, Lokips is free to use. However, premium subscriptions give you a different experience than basic free users — like better monetisation, earlier monetisation eligibility, increased visibility, and other perks."),
    // Account & Profile
    Faq("account", "How do I edit my profile?", "Go to your Profile page and click \"Edit Profile\". You can change your display name, bio, profile picture, banner image, and other details."),
    Faq("account", "How do I change my username?", "Go to Settings & Privacy → Account → Username → Edit. Your username must be unique and can contain letters, numbers, and underscores."),
    Faq("account", "How do I change my password?", "Go to Settings & Privacy → Account → Password → Change. You'll need to enter your current password and then your new password twice."),
    Faq("account", "How do I delete my account?", "Go to Settings & Privacy, then find the \"Delete your account\" button and tap it. Proceed with caution — this action cannot be reverted."),
    Faq("account", "How do I make my account private?", "Go to Settings & Privacy → Privacy & Safety → toggle \"Private Account\". When enabled: only approved followers can send you a collaboration request on projects/tools in your profile or the Web Network, only approved followers can send you direct messages, and your followers/following lists are only visible to approved followers. Your posts remain visible to everyone."),
    Faq("account", "How do I manage my notifications?", "Go to Notifications from the menu to view everything. To customize what you're alerted about, go to Settings & Privacy → Notifications and toggle likes, comments, follows, collaboration requests, and more."),
    // Feed & Posts
    Faq("feed", "How do I create a post?", "Click on the \"What's going on?\" composer at the top of your Social feed. Type your content, optionally add images, and click \"Post\". You can also create thread posts by clicking the thread icon."),
    Faq("feed", "How do I use hashtags?", "Add # before a word in your post (e.g., #AI, #WebDev). Hashtags make your posts discoverable. Clicking a hashtag shows all posts with that tag."),
    Faq("feed", "How does the feed algorithm work?", "Social shows a feed of up to 20 posts you haven't seen yet: first up to 5 new posts from accounts you follow (newest first), then posts from the top trending topics, then posts from other people on Lokips. A post counts as seen once it has been on your screen, and it won't come back while there are posts you haven't seen. When you reach the end, tap Refresh Feed or pull down for a new feed. You also get a new feed, from the top, when you come back to Social after more than 2 minutes away; a quick look at a post keeps the feed you were reading. In Videos, the videos you haven't watched come first, in a new order each visit, followed by the ones you've already seen."),
    Faq("feed", "How do I save a post or tool for later?", "On any post, tool, or video, tap the bookmark/save icon. All your saved items appear in your Profile → Saved tab for easy access anytime."),
    Faq("feed", "How do I report a post or user?", "On any post, click the ⋯ (three dots) menu and select \"Report post\". On a user's profile, click ⋯ and select \"Report user\". Choose the reason and submit — our moderation team will review it and take necessary action."),
    Faq("feed", "Can I pin a post to my profile?", "Yes! Click ⋯ on your own post and select \"Pin to profile\". The pinned post appears at the top of your profile for all visitors."),
    Faq("feed", "What is fact-checking?", "Click ⋯ on any post and select \"Request fact check\". Our team reviews the post and may add a community note visible to all users — similar to X.com's Community Notes."),
    Faq("feed", "Can I schedule my post on the social feed?", "Yes! Toggle the \"Calendar\" icon in the posting composer and select a time, time zone, and date to schedule your post."),
    Faq("feed", "Can I post code snippets on the social feed?", "Yes! Toggle the \"code\" icon in the posting composer, paste your code, select the programming language, and post it to Social."),
    // AI Tools & Publishing
    Faq("tools", "How do I publish an AI tool?", "Tap the publish icon and select \"Publish Tools/Projects\". Fill in details like tool/project name, description, code libraries, website URL, and pricing, then choose where to upload it: Private (visible only on your profile; approved followers can request collaboration) or Web Network (visible to everyone in search results; anyone can request collaboration, and you get paid by impressions). Tap publish and your tool or project will be uploaded."),
    Faq("tools", "What file formats can I upload?", "You can upload .zip and .rar files as code libraries. The platform extracts and displays the file structure like GitHub, and auto-detects technologies used (React, Python, Node.js, etc.)."),
    Faq("tools", "How do I find AI tools?", "Go to Web Network from the sidebar. Browse by category, search by keyword, or use the voice/image search features. Featured tools appear at the top."),
    Faq("tools", "How does the smart search work?", "The Web Network search understands natural language. Type tool names for instant results, or describe what you need (like \"I need text to speech tools\") and the platform finds matching tools."),
    Faq("tools", "Can I monetize my tools?", "Yes! Your tools and projects earn money once uploaded to the Web Network. After you become eligible for the revenue-sharing program, you can withdraw your payouts every month. Portfolio and Bureaucrat subscription tiers give you quicker payout eligibility."),
    Faq("tools", "Is it mandatory to upload code libraries when publishing a tool?", "Yes, it's mandatory. However, no one can access your libraries without your permission — this also helps Lokips prevent copyrighted tools from being published on the Web Network."),
    Faq("tools", "Can someone upload my tool as their own?", "No. Lokips has strict rules on copyrighted content — copied tools uploaded for impression revenue are traced and removed from the network, and the accounts responsible are permanently banned without notice."),
    Faq("tools", "How do I request collaboration on someone's tool or project?", "Go to the tool/project in Web Network or on the user's profile, click \"Request Collaboration\", write a short message about how you can contribute, and send the request. The owner is notified and can accept or reject it."),
    Faq("tools", "Can I collaborate on private projects?", "Yes. If a project is uploaded as private, only approved followers can request access, and they can collaborate once the owner approves."),
    // Clubs
    Faq("clubs", "What are clubs?", "Clubs are community groups where people with shared interests can post, discuss, and collaborate. Think of them as focused forums or Discord servers within Lokips."),
    Faq("clubs", "How do I create a club?", "Go to Clubs and click the \"+\" icon at the top right. You can create either a private club (only approved members can join) or a public club (anybody can join)."),
    Faq("clubs", "How do I join a club?", "Go to More → Clubs, browse the list of public clubs, and tap Join. For private clubs, send a join request which the admin can approve."),
    Faq("clubs", "How do I manage my club?", "As a club owner, click \"Manage\" on your club page. You can manage members, approve join requests, post announcements, review reported posts, and update settings."),
    Faq("clubs", "Can I post in clubs?", "Yes! Each club has its own mini-composer. Posts in clubs are visible only to club members and don't appear in the main Social feed."),
    // Messages
    Faq("messages", "How do I send a direct message?", "Go to Messages from the sidebar. Click the \"+\" button, search for a user, and start chatting. You can also start a DM from someone's profile page."),
    Faq("messages", "Can I send images and files in messages?", "Yes! Click the \"+\" button in the chat input to attach photos, videos, documents, or share your location."),
    Faq("messages", "How do I reply to a specific message?", "Double-tap (or long-press on mobile) on any message to reply to it. Your reply will show a reference to the original message."),
    Faq("messages", "Can I control who messages me?", "Yes! Go to Settings & Privacy → Privacy & Safety → \"Who can send you direct messages\". If your account is private, only approved followers can message you by default."),
    // Privacy & Safety
    Faq("privacy", "How do I block someone?", "Click ⋯ on their post → click their @username → select \"Block\". Blocked users can't see your profile or interact with your content."),
    Faq("privacy", "How do I mute someone?", "Click ⋯ on their post → click their @username → select \"Mute\". Muted users' posts won't appear in your feed, but they can still follow you."),
    Faq("privacy", "How do I unblock or unmute someone?", "Go to Settings & Privacy → Blocked & Muted. You'll see lists of blocked and muted users with options to unblock/unmute."),
    Faq("privacy", "How do I mute specific words?", "Go to Settings & Privacy → Content Preferences → Muted Words. Add any words you want to filter. Posts containing those words won't appear in your feed."),
    Faq("privacy", "Is my data safe?", "Yes, your data is secured with us. For more details, see our Terms of Service and Privacy Policy pages from Settings & Privacy."),
    // Finance & Billing
    Faq("billing", "What is the Executive Room?", "The Executive Room is where you purchase subscriptions — Portfolio starting at ₹499/month and Bureaucrat at ₹999/month. Subscribers enjoy benefits like earlier payout eligibility, higher RPM, more reach, and other perks."),
    Faq("billing", "How do I get paid for my tools?", "When users purchase your tools, payments go through your subscription URL. In the future, Lokips will offer integrated payment processing."),
    Faq("billing", "Are there any platform fees?", "No — there are currently no platform fees for uploading your tools to the Web Network. It's completely free."),
    Faq("billing", "How do I check my revenue and request a payout?", "Go to More → Revenue to see all your earnings from tools, videos, and post impressions. Once eligible, you can request monthly payouts directly from this section."),
    Faq("billing", "What is the Dashboard?", "The Dashboard gives you detailed analytics about your account performance — post reach, engagement, tool impressions, follower growth, and other insights. Dashboard access is a premium feature available only to Lokips subscribers."),
    Faq("billing", "What is Ads Office?", "Ads Office lets you create and run promotional campaigns on Lokips to reach more users. Go to More → Ads Office to set up campaigns, target an audience, and set a budget. Campaigns can be created on desktop and tracked via the app."),
    Faq("billing", "Why should I buy a subscription at Lokips?", "Subscriptions unlock the best experience on the platform — more club ownerships (unlimited on Bureaucrat), higher reach, more RPM for revenue sharing, discounts on developer help bookings, ad credits, an ad-free social feed, and Dashboard analytics access. Subscribers also get a Crown badge shown next to their name across the platform."),
    Faq("billing", "What does high RPM mean for subscribers?", "Lokips subscribers earn a higher revenue per million ad impressions — up to 10% higher depending on subscription tier — than normal users, and get quicker access to revenue sharing since their eligibility lock is lower."),
    Faq("billing", "Can I contact Lokips support via call?", "Call support is available only to Lokips subscribers. Buy a subscription from the Executive Room to get priority call support."),
    Faq("billing", "What is the startup consultation service?", "Lokips' startup consultation service provides guidance, audits, and compliance support — from funding guidance to startup growth consultation."),
    Faq("billing", "What is Mock Startup Pitch?", "Mock Startup Pitch gives founders a simulated platform to pitch in front of Lokips investors. Lokips provides feedback, guidance, and support to help you perform your best in a real pitch."),
    // Developer Help
    Faq("developer-help", "What is Developer Help?", "Developer Help is one of Lokips' flagship features. When you're stuck building a project, or have an idea to build one, Developer Help connects you with experienced, skilled developers instantly to fix your problems and achieve your goal."),
    Faq("developer-help", "How do I book Developer Help?", "Go to Services → Developer Help, which redirects to developerhelp.lokips.com. Book help \"For existing project\" or \"For new project\", whichever applies. Our developer team will contact you within 15 minutes for further assistance."),
    Faq("developer-help", "Are my code and sensitive information safe when I use Developer Help?", "Yes. Lokips has strict regulations on client safety and assurance — your code, project details, and sensitive technical files are all kept safe. Developers are strictly guided to follow project-safety regulations, with heavy fines, legal action, and compensation up to ₹10 lakh to clients for any irregularities. All Developer Help developers are Lokips-approved internal developers."),
)

private data class QuickLink(val icon: String, val label: String, val desc: String, val href: String)



private val QUICK_LINKS = listOf(
    QuickLink("📝", "Community Guidelines", "Rules for posting and interacting", LegalLinks.GUIDELINES),
    QuickLink("🔒", "Privacy Policy", "How we handle your data", LegalLinks.PRIVACY),
    QuickLink("📋", "Terms of Service", "Platform usage terms", LegalLinks.TERMS),
    QuickLink("🛡️", "Safety Centre", "Reporting and blocking users", LegalLinks.ABOUT),
    // Same destination as the "Developer Help" service redirect (Services tab) —
    // centralized there since it was the original source of truth.
    QuickLink("👩‍💻", "Developer Help", "API docs, SDKs, and integration guides", LokipsService.DEVELOPER_HELP_URL),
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
