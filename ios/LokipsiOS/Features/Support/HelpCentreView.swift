import SwiftUI

/// One help category — mirrors web `HELP_CATEGORIES` (HelpCentre.tsx:5-14) /
/// Android `HelpCentreScreen.HELP_CATEGORIES`.
private struct HelpCategory: Identifiable {
    let id: String
    let icon: String
    let label: String
}

private let helpCategories: [HelpCategory] = [
    HelpCategory(id: "getting-started", icon: "🚀", label: "Getting Started"),
    HelpCategory(id: "account", icon: "👤", label: "Account & Profile"),
    HelpCategory(id: "feed", icon: "📱", label: "Feed & Posts"),
    HelpCategory(id: "tools", icon: "🔧", label: "AI Tools & Publishing"),
    HelpCategory(id: "clubs", icon: "🏛️", label: "Clubs"),
    HelpCategory(id: "messages", icon: "✉️", label: "Messages"),
    HelpCategory(id: "privacy", icon: "🔒", label: "Privacy & Safety"),
    HelpCategory(id: "billing", icon: "💰", label: "Finance & Billing"),
]

/// One FAQ — mirrors web `ALL_FAQS` (HelpCentre.tsx:17-70).
private struct Faq: Identifiable {
    let category: String
    let question: String
    let answer: String
    var id: String { "\(category)-\(question)" }
}

private let allFaqs: [Faq] = [
    // Getting Started
    Faq(category: "getting-started", question: "What is Lokips?", answer: "Lokips is a social + tech networking platform where you can micro-blog, upload AI tools, models, and projects, join clubs, and collaborate with developers and creators. Think of it as X.com meets GitHub meets Product Hunt."),
    Faq(category: "getting-started", question: "How do I create an account?", answer: "Click \"Sign Up\" on the auth page. Enter your name, username, and password. Then complete the onboarding by selecting topics you're interested in and following some accounts. Your personalized feed will be ready immediately."),
    Faq(category: "getting-started", question: "How do I navigate the platform?", answer: "Use the sidebar (desktop) or bottom navigation bar (mobile). The main sections are: Social (feed), Clubs (communities), Web Network (AI tools marketplace), Messages (DMs), Profile, and more."),
    Faq(category: "getting-started", question: "Is Lokips free to use?", answer: "Yes! Lokips is free to use. You can post, browse tools, join clubs, and message others at no cost. Some premium features may be introduced in the future."),
    // Account & Profile
    Faq(category: "account", question: "How do I edit my profile?", answer: "Go to your Profile page and click \"Edit Profile\". You can change your display name, bio, profile picture, banner image, and other details."),
    Faq(category: "account", question: "How do I change my username?", answer: "Go to Settings & Privacy → Account → Username → Edit. Your username must be unique and can contain letters, numbers, and underscores."),
    Faq(category: "account", question: "How do I change my password?", answer: "Go to Settings & Privacy → Account → Password → Change. You'll need to enter your current password and then your new password twice."),
    Faq(category: "account", question: "How do I delete my account?", answer: "Go to Settings & Privacy → Account → Deactivate your account. This will log you out and hide your profile. Note: this cannot be undone in the current version."),
    Faq(category: "account", question: "How do I make my account private?", answer: "Go to Settings & Privacy → Privacy & Safety → toggle \"Private Account\". When enabled, only approved followers can see your posts."),
    // Feed & Posts
    Faq(category: "feed", question: "How do I create a post?", answer: "Click on the \"What's going on?\" composer at the top of your Social feed. Type your content, optionally add images, and click \"Post\". You can also create thread posts by clicking the thread icon."),
    Faq(category: "feed", question: "How do I use hashtags?", answer: "Add # before a word in your post (e.g., #AI, #WebDev). Hashtags make your posts discoverable. Clicking a hashtag shows all posts with that tag."),
    Faq(category: "feed", question: "How does the feed algorithm work?", answer: "Your feed is personalized based on: topics you selected during onboarding, accounts you follow, posts you've liked and engaged with, and trending content on the platform."),
    Faq(category: "feed", question: "How do I save a post?", answer: "Click the bookmark icon on any post. Saved posts appear in your Profile → Saved tab."),
    Faq(category: "feed", question: "How do I report a post?", answer: "Click the ⋯ (three dots) menu on any post and select \"Report post\". Choose the reason and submit. Our team will review it."),
    Faq(category: "feed", question: "Can I pin a post to my profile?", answer: "Yes! Click ⋯ on your own post and select \"Pin to profile\". The pinned post appears at the top of your profile for all visitors."),
    Faq(category: "feed", question: "What is fact-checking?", answer: "Click ⋯ on any post and select \"Request fact check\". Our team reviews the post and may add a community note visible to all users — similar to X.com's Community Notes."),
    // AI Tools & Publishing
    Faq(category: "tools", question: "How do I publish an AI tool?", answer: "Go to the Publish page from the sidebar. Fill in your tool's name, description, category, website URL, and upload a code library (.zip file). The platform will auto-detect the tech stack used."),
    Faq(category: "tools", question: "What file formats can I upload?", answer: "You can upload .zip and .rar files as code libraries. The platform extracts and displays the file structure like GitHub, and auto-detects technologies used (React, Python, Node.js, etc.)."),
    Faq(category: "tools", question: "How do I find AI tools?", answer: "Go to Web Network from the sidebar. Browse by category, search by keyword, or use the voice/image search features. Featured tools appear at the top."),
    Faq(category: "tools", question: "How does the smart search work?", answer: "The Web Network search understands natural language. Type tool names for instant results, or describe what you need (like \"I need text to speech tools\") and the platform finds matching tools."),
    Faq(category: "tools", question: "Can I monetize my tools?", answer: "Yes! When publishing a tool, you can set a price and add your subscription URL. Users who click \"Purchase\" are redirected to your payment page."),
    // Clubs
    Faq(category: "clubs", question: "What are clubs?", answer: "Clubs are community groups where people with shared interests can post, discuss, and collaborate. Think of them as focused forums or Discord servers within Lokips."),
    Faq(category: "clubs", question: "How do I create a club?", answer: "Go to the Clubs page and click \"Create Club\". Fill in the name, description, category, and rules. You can make it public (anyone can join) or private (approval required)."),
    Faq(category: "clubs", question: "How do I manage my club?", answer: "As a club owner, click \"Manage\" on your club page. You can manage members, approve join requests, post announcements, review reported posts, and update settings."),
    Faq(category: "clubs", question: "Can I post in clubs?", answer: "Yes! Each club has its own mini-composer. Posts in clubs are visible only to club members and don't appear in the main Social feed."),
    // Messages
    Faq(category: "messages", question: "How do I send a direct message?", answer: "Go to Messages from the sidebar. Click the \"+\" button, search for a user, and start chatting. You can also start a DM from someone's profile page."),
    Faq(category: "messages", question: "Can I send images and files in messages?", answer: "Yes! Click the \"+\" button in the chat input to attach photos, videos, documents, or share your location."),
    Faq(category: "messages", question: "How do I reply to a specific message?", answer: "Double-tap (or long-press on mobile) on any message to reply to it. Your reply will show a reference to the original message."),
    Faq(category: "messages", question: "Can I control who messages me?", answer: "Yes! Go to Settings & Privacy → Privacy & Safety → \"Who can send you direct messages\". Options: Everyone, People you follow, or Nobody."),
    // Privacy & Safety
    Faq(category: "privacy", question: "How do I block someone?", answer: "Click ⋯ on their post → click their @username → select \"Block\". Blocked users can't see your profile or interact with your content."),
    Faq(category: "privacy", question: "How do I mute someone?", answer: "Click ⋯ on their post → click their @username → select \"Mute\". Muted users' posts won't appear in your feed, but they can still follow you."),
    Faq(category: "privacy", question: "How do I unblock or unmute someone?", answer: "Go to Settings & Privacy → Blocked & Muted. You'll see lists of blocked and muted users with options to unblock/unmute."),
    Faq(category: "privacy", question: "How do I mute specific words?", answer: "Go to Settings & Privacy → Content Preferences → Muted Words. Add any words you want to filter. Posts containing those words won't appear in your feed."),
    Faq(category: "privacy", question: "Is my data safe?", answer: "Your data is stored locally on your device (localStorage). We do not send your data to external servers in the current version. When backend is connected, all data will be encrypted and stored securely."),
    // Finance & Billing
    Faq(category: "billing", question: "What is the Executive Room?", answer: "The Executive Room is your financial hub on Lokips. It shows your earnings from tool sales, subscription revenue, and payment history. This feature is being expanded."),
    Faq(category: "billing", question: "How do I get paid for my tools?", answer: "When users purchase your tools, payments go through your subscription URL. In the future, Lokips will offer integrated payment processing."),
    Faq(category: "billing", question: "Are there any platform fees?", answer: "Currently there are no platform fees. When integrated payments launch, Lokips will take a small percentage to maintain the platform."),
]

private struct QuickLink: Identifiable {
    let icon: String
    let label: String
    let desc: String
    let href: String
    var id: String { label }
}

// Each quick link opens ITS document on about.lokips.com (LegalLinks SSOT) —
// the old `info.lokips.com` target was dead (client 2026-08-10).
private let quickLinks: [QuickLink] = [
    QuickLink(icon: "📝", label: "Community Guidelines", desc: "Rules for posting and interacting", href: LegalLinks.guidelines),
    QuickLink(icon: "🔒", label: "Privacy Policy", desc: "How we handle your data", href: LegalLinks.privacy),
    QuickLink(icon: "📋", label: "Terms of Service", desc: "Platform usage terms", href: LegalLinks.terms),
    QuickLink(icon: "🛡️", label: "Safety Centre", desc: "Reporting and blocking users", href: LegalLinks.about),
]

/// Help Centre (FAQ) — port of web `HelpCentre.tsx` / Android
/// `HelpCentreScreen.kt`. Static search + category filter + expandable FAQ
/// accordion + quick links + a "Still need help?" block. Pushed via
/// `MoreRoute.helpCentre`; "Contact Support" pushes the ticket hub and
/// "Report a Bug" opens the file-a-ticket form.
struct HelpCentreView: View {
    var path: Binding<NavigationPath>?

    @Environment(\.openURL) private var openURL

    @State private var searchQuery = ""
    @State private var activeCategory: String?
    @State private var expandedFaq: String?
    @State private var showFileTicket = false

    private var query: String { searchQuery.trimmingCharacters(in: .whitespaces) }

    private var filteredFaqs: [Faq] {
        if !query.isEmpty {
            return allFaqs.filter {
                $0.question.localizedCaseInsensitiveContains(query)
                || $0.answer.localizedCaseInsensitiveContains(query)
                || $0.category.localizedCaseInsensitiveContains(query)
            }
        }
        if let activeCategory {
            return allFaqs.filter { $0.category == activeCategory }
        }
        return allFaqs
    }

    private var faqSectionTitle: String {
        if !query.isEmpty { return "Search Results" }
        if let activeCategory {
            return helpCategories.first { $0.id == activeCategory }?.label ?? "Frequently Asked Questions"
        }
        return "Frequently Asked Questions"
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                header
                searchField
                if query.isEmpty {
                    browseByTopic
                } else {
                    resultCount
                }
                faqSection
                quickLinksSection
                stillNeedHelp
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 20)
        }
        .background(Color.lokipsBackground)
        .navigationTitle("Help Centre")
        .navigationBarTitleDisplayMode(.inline)
        .sheet(isPresented: $showFileTicket) {
            NavigationStack { FileTicketView { _ in showFileTicket = false } }
        }
    }

    // MARK: - Header + search

    private var header: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Help Centre").font(LokipsFont.sans(26, .bold)).foregroundStyle(.lokipsInk)
            Text("Find answers, get support, and learn how to use Lokips.")
                .font(LokipsFont.sans(15)).foregroundStyle(.lokipsMuted)
        }
        .padding(.bottom, 20)
    }

    private var searchField: some View {
        TextField("Search for help...", text: $searchQuery)
            .textFieldStyle(LokipsTextFieldStyle())
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .onChange(of: searchQuery) { _, _ in activeCategory = nil }
            .padding(.bottom, query.isEmpty ? 24 : 12)
    }

    // MARK: - Browse by Topic (hidden while searching)

    private var browseByTopic: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Browse by Topic").font(LokipsFont.sans(16, .bold)).foregroundStyle(.lokipsInk)
            FlowLayout(spacing: 8) {
                ForEach(helpCategories) { cat in
                    categoryPill(cat)
                }
            }
        }
        .padding(.bottom, 24)
    }

    private func categoryPill(_ cat: HelpCategory) -> some View {
        let selected = activeCategory == cat.id
        return Button {
            activeCategory = selected ? nil : cat.id
            expandedFaq = nil
        } label: {
            Text("\(cat.icon) \(cat.label)")
                .font(LokipsFont.sans(14, selected ? .semibold : .medium))
                .foregroundStyle(selected ? .white : Color.lokipsInk)
                .padding(.horizontal, 16).padding(.vertical, 8)
                .background(selected ? Color.lokipsBlue : Color.lokipsSurface)
                .overlay(Capsule().stroke(selected ? Color.lokipsBlue : Color.lokipsBorder, lineWidth: 1))
                .clipShape(Capsule())
        }
        .buttonStyle(.plain)
    }

    private var resultCount: some View {
        let n = filteredFaqs.count
        return Text("\(n) result\(n == 1 ? "" : "s") for \"\(searchQuery)\"")
            .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            .padding(.bottom, 12)
    }

    // MARK: - FAQ accordion

    private var faqSection: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(faqSectionTitle).font(LokipsFont.sans(16, .bold)).foregroundStyle(.lokipsInk)
                .padding(.bottom, 12)
            if filteredFaqs.isEmpty {
                Text("No results found. Try different keywords.")
                    .font(LokipsFont.sans(15)).foregroundStyle(.lokipsMuted)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.vertical, 24)
            } else {
                ForEach(filteredFaqs) { faq in
                    faqRow(faq)
                    Divider().overlay(Color.lokipsHover)
                }
            }
        }
    }

    private func faqRow(_ faq: Faq) -> some View {
        let expanded = expandedFaq == faq.id
        return Button {
            withAnimation(.snappy(duration: 0.2)) {
                expandedFaq = expanded ? nil : faq.id
            }
        } label: {
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Text(faq.question)
                        .font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.trailing, 12)
                    Image(systemName: "chevron.down")
                        .font(.system(size: 14)).foregroundStyle(.lokipsMuted)
                        .rotationEffect(.degrees(expanded ? 180 : 0))
                }
                .padding(.vertical, 14)
                if expanded {
                    Text(faq.answer)
                        .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.bottom, 14)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    // MARK: - Quick Links

    private var quickLinksSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Quick Links").font(LokipsFont.sans(16, .bold)).foregroundStyle(.lokipsInk)
            ForEach(quickLinks) { link in
                Button {
                    if let url = URL(string: link.href) { openURL(url) }
                } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(link.icon).font(LokipsFont.sans(24))
                            .padding(.bottom, 6)
                        Text(link.label).font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                        Text(link.desc).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(16)
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsHover, lineWidth: 1))
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.top, 32)
    }

    // MARK: - Still need help?

    private var stillNeedHelp: some View {
        VStack(spacing: 4) {
            Text("Still need help?").font(LokipsFont.sans(18, .bold)).foregroundStyle(.lokipsInk)
            Text("Our support team is here to assist you.")
                .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            HStack(spacing: 12) {
                Button("📧 Contact Support") {
                    path?.wrappedValue.append(MoreRoute.support)
                }
                .buttonStyle(LokipsPillButtonStyle(kind: .filled, height: 40, fontSize: 14))
                Button("🐛 Report a Bug") {
                    showFileTicket = true
                }
                .buttonStyle(LokipsPillButtonStyle(kind: .outline, height: 40, fontSize: 14))
            }
            .padding(.top, 12)
        }
        .frame(maxWidth: .infinity)
        .lokipsCard(padding: 24)
        .padding(.top, 20)
    }
}

#Preview {
    NavigationStack { HelpCentreView(path: nil) }
}
