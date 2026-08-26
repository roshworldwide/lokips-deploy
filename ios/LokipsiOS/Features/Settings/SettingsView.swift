import SwiftUI

/// Settings & Privacy — a native rendering of the web `Settings.tsx`: a top tab
/// bar (Account · Privacy · Notifications · Content · Blocked · About) with the
/// selected category's content below. Matches the web copy + controls.
struct SettingsView: View {
    /// Navigation path of the enclosing stack — used to push Help Centre /
    /// Contact Support from the About tab (Android parity).
    var path: Binding<NavigationPath>? = nil

    @Environment(\.authStore) private var authStore
    @Environment(\.openURL) private var openURL

    enum Category: String, CaseIterable {
        case account = "Account", privacy = "Privacy", notifications = "Notifications",
             content = "Content", blocked = "Blocked", about = "About"
        var icon: String {
            switch self {
            case .account: return "gearshape"
            case .privacy: return "shield"
            case .notifications: return "bell"
            case .content: return "eye"
            case .blocked: return "person.2"
            case .about: return "globe"
            }
        }
    }
    @State private var category: Category

    /// `initialSection` is the raw `Category` value a deep link asked for
    /// (e.g. "blocked" from the profile's blocked banner). Unknown or nil
    /// falls back to Account, the default landing category.
    init(path: Binding<NavigationPath>? = nil, initialSection: String? = nil) {
        self.path = path
        let start = initialSection.flatMap { raw in
            Category.allCases.first { $0.rawValue.caseInsensitiveCompare(raw) == .orderedSame }
        }
        _category = State(initialValue: start ?? .account)
    }

    // Account
    @State private var editingName = false
    @State private var nameDraft = ""
    @State private var showPhoneVerify = false
    @State private var showChangePassword = false
    @State private var showDeactivateSheet = false
    @State private var showDeleteSheet = false
    @State private var showDeleteConfirm = false
    @State private var isDeleting = false

    // Privacy (isPrivate + whoCanMessage are backend-backed via PATCH
    // /users/me; the rest mirror the web's local settings)
    @State private var isPrivate = false
    @State private var whoCanMessage = "everyone"
    @AppStorage("set_discoverability") private var discoverability = true
    @AppStorage("set_showLocation") private var showLocation = false

    // Notifications
    @AppStorage("set_pushNotifications") private var pushNotifications = true
    @AppStorage("set_emailNotifications") private var emailNotifications = true
    @AppStorage("set_notifyLikes") private var notifyLikes = true
    @AppStorage("set_notifyComments") private var notifyComments = true
    @AppStorage("set_notifyFollowers") private var notifyFollowers = true
    @AppStorage("set_notifyMentions") private var notifyMentions = true
    @AppStorage("set_notifyMessages") private var notifyMessages = true

    // Content
    @AppStorage("set_showSensitive") private var showSensitive = false
    @AppStorage("lokips_theme") private var theme = "light"
    @State private var interests: Set<String> = []
    @State private var mutedWords: [String] = MutedWords.all
    @State private var newMutedWord = ""

    // Blocked & muted accounts (server truth via /blocks + /mutes, mirrored
    // into AccountBlockStore for the feed filters)
    @State private var blockedUsers: [BlockedAccount] = []
    @State private var mutedUsers: [BlockedAccount] = []
    private let blockService = BlockService()


    private let topics = [
        "AI Research", "Machine Learning", "Deep Learning", "NLP", "Computer Vision",
        "Robotics", "Data Science", "Neural Networks", "LLMs", "Generative AI",
        "AI Ethics", "AGI", "AI Safety", "Reinforcement Learning", "AI Tools",
    ]

    var body: some View {
        VStack(spacing: 0) {
            categoryBar
            Divider().overlay(Color.lokipsBorder)
            ScrollView {
                Group {
                    switch category {
                    case .account:       accountTab
                    case .privacy:       privacyTab
                    case .notifications: notificationsTab
                    case .content:       contentTab
                    case .blocked:       blockedTab
                    case .about:         aboutTab
                    }
                }
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .background(Color.lokipsBackground)
        .navigationTitle("Settings & Privacy")
        .navigationBarTitleDisplayMode(.inline)
        .task { hydrate() }
        .sheet(isPresented: $showPhoneVerify) { PhoneVerifyView() }
        .sheet(isPresented: $showChangePassword) { NavigationStack { ChangePasswordView() } }
        .sheet(isPresented: $showDeactivateSheet) {
            DeactivateAccountSheet {
                showDeactivateSheet = false
                ToastCenter.shared.show("Account deactivated. Log in anytime to restore.",
                                        systemImage: "moon.zzz.fill", tint: .lokipsBlue)
                Task { await authStore.signOut() }
            }
        }
        .sheet(isPresented: $showDeleteSheet) { 
            DeleteAccountSheet { scheduledAt in
                showDeleteSheet = false
                let when = scheduledAt.map { AccountDateFormat.long(fromUnixMs: $0) } ?? "in 31 days"
                ToastCenter.shared.show("Account scheduled for deletion on \(when). Log in before then to cancel.",
                                        systemImage: "clock.fill", tint: .red)
                Task { await authStore.signOut() }
            }
        }
        .alert("Delete your account?", isPresented: $showDeleteConfirm) {
            Button("Delete account", role: .destructive) { Task { await deleteAccount() } }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("This permanently deletes your Lokips account and signs you out everywhere. This can't be undone.")
        }
    }

    // MARK: - Category bar

    private var categoryBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(Category.allCases, id: \.self) { c in
                    let sel = category == c
                    Button { category = c } label: {
                        HStack(spacing: 8) {
                            Image(systemName: c.icon).font(.system(size: 15))
                            Text(c.rawValue).font(LokipsFont.sans(15, sel ? .semibold : .regular))
                        }
                        .foregroundStyle(sel ? .lokipsBlue : Color.lokipsInk)
                        .padding(.horizontal, 14).padding(.vertical, 10)
                        .background(sel ? Color.lokipsBlue.opacity(0.1) : .clear)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 12).padding(.vertical, 8)
        }
    }

    // MARK: - Account

    private var accountTab: some View {
        VStack(alignment: .leading, spacing: 0) {
            heading("Account", subtitle: "Manage your account information and login details.")

            infoRow(label: "Username", value: "@\(authStore.user?.username ?? "")", note: "Username cannot be changed")

            // Display Name (inline edit)
            settingsDivider
            HStack(alignment: .center) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Display Name").font(LokipsFont.sans(15, .medium)).foregroundStyle(.lokipsInk)
                    if editingName {
                        TextField("Name", text: $nameDraft)
                            .textFieldStyle(.roundedBorder).frame(width: 200)
                    } else {
                        Text(authStore.user?.name ?? "").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                    }
                }
                Spacer()
                if editingName {
                    HStack(spacing: 8) {
                        pillButton("Cancel", outline: true, muted: true) { editingName = false }
                        pillButton("Save", outline: true) { Task { await saveName() } }
                    }
                } else {
                    pillButton("Edit", outline: true) { nameDraft = authStore.user?.name ?? ""; editingName = true }
                }
            }
            .padding(.vertical, 14)

            infoRow(label: "Email", value: authStore.user?.email ?? "Not set", note: "Email cannot be changed once linked")

            // Phone
            settingsDivider
            HStack(alignment: .center) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Phone").font(LokipsFont.sans(15, .medium)).foregroundStyle(.lokipsInk)
                    HStack(spacing: 6) {
                        Text(authStore.user?.phone ?? "Not set").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                        if authStore.user?.phoneVerified == true {
                            Label("Verified", systemImage: "checkmark.seal.fill")
                                .font(LokipsFont.sans(12, .semibold)).foregroundStyle(.lokipsBlue)
                        }
                    }
                    if authStore.user?.phoneVerified != true {
                        Text("Verify your phone to secure your account").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                    }
                }
                Spacer()
                if authStore.user?.phoneVerified != true {
                    Button("Verify") { showPhoneVerify = true }
                        .buttonStyle(LokipsPillButtonStyle(kind: .filled, height: 32, hugsContent: true))
                }
            }
            .padding(.vertical, 14)

            // Password
            settingsDivider
            HStack {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Password").font(LokipsFont.sans(15, .medium)).foregroundStyle(.lokipsInk)
                    Text("••••••••").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                }
                Spacer()
                pillButton("Change", outline: true) { showChangePassword = true }
            }
            .padding(.vertical, 14)
            settingsDivider

            // Danger zone (client spec 2026-08-24). This was ONE button
            // labelled "Deactivate your account" that actually called
            // DELETE /me — an irreversible anonymise with no confirmation,
            // no reason and no password. It is now the two real actions, in
            // the same place and the same pill styling as before.
            VStack(alignment: .leading, spacing: 10) {
                Text("Danger Zone")
                    .font(LokipsFont.sans(12, .bold))
                    .tracking(1.5)
                    .foregroundStyle(.lokipsError)

                Button { showDeactivateSheet = true } label: {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Deactivate Account")
                            .font(LokipsFont.sans(14, .semibold))
                        Text("Temporarily hide your account. Reactivate anytime.")
                            .font(LokipsFont.sans(11))
                            .opacity(0.7)
                    }
                    .foregroundStyle(Color.orange)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 16).padding(.vertical, 12)
                    .frame(minHeight: 44)
                    .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.orange.opacity(0.4), lineWidth: 1))
                }
                .buttonStyle(.plain)

                Button { showDeleteSheet = true } label: {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Delete Account")
                            .font(LokipsFont.sans(14, .semibold))
                        Text("Permanently delete after 31-day grace period.")
                            .font(LokipsFont.sans(11))
                            .opacity(0.7)
                    }
                    .foregroundStyle(Color.lokipsError)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 16).padding(.vertical, 12)
                    .frame(minHeight: 44)
                    .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.lokipsError.opacity(0.4), lineWidth: 1))
                }
                .buttonStyle(.plain)
            }
            .padding(.top, 28)
        }
    }

    // MARK: - Privacy

    private var privacyTab: some View {
        VStack(alignment: .leading, spacing: 0) {
            heading("Privacy & Safety", subtitle: nil)
            toggleRow("Private account", "Only approved followers can see your posts and lists. New follows become requests.",
                      isOn: $isPrivate) { new in Task { await authStore.updateProfile(UpdateProfilePayload(isPrivate: new)) } }
            // A private account already restricts DMs to approved followers, so
            // the choice would be meaningless — hide it rather than show a dead
            // control (Android parity).
            if !isPrivate {
                selectRow("Who can message you", selection: $whoCanMessage,
                          options: [("everyone", "Everyone"), ("following", "People you follow"), ("followers", "Followers")]) { new in
                    Task { await authStore.updateProfile(UpdateProfilePayload(whoCanMessage: new)) }
                }
            }
            toggleRow("Discoverability", "Let others find you by email or phone", isOn: $discoverability)
            toggleRow("Show location in posts", "Add location information to your posts", isOn: $showLocation)
        }
    }

    // MARK: - Notifications

    private var notificationsTab: some View {
        VStack(alignment: .leading, spacing: 0) {
            heading("Notification Preferences", subtitle: nil)
            toggleRow("Push notifications", "Receive push notifications on this device", isOn: $pushNotifications)
            toggleRow("Email notifications", "Receive email updates about your activity", isOn: $emailNotifications)
            toggleRow("Likes", "Notify when someone likes your post", isOn: $notifyLikes)
            toggleRow("Replies", "Notify when someone replies to your post", isOn: $notifyComments)
            toggleRow("New followers", "Notify when someone follows you", isOn: $notifyFollowers)
            toggleRow("Mentions", "Notify when someone mentions you", isOn: $notifyMentions)
            toggleRow("Direct messages", "Notify when you receive a message", isOn: $notifyMessages)
        }
    }

    // MARK: - Content

    private var contentTab: some View {
        VStack(alignment: .leading, spacing: 0) {
            heading("Content Preferences", subtitle: nil)

            // Interests
            VStack(alignment: .leading, spacing: 8) {
                Text("Your Interests").font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk)
                Text("These are used to personalize your feed. Tap to add/remove.")
                    .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                FlowLayout(spacing: 8) {
                    ForEach(topics, id: \.self) { topic in
                        let on = interests.contains(topic)
                        Button { toggleInterest(topic) } label: {
                            Text(topic).font(LokipsFont.sans(13, .medium))
                                .padding(.horizontal, 14).padding(.vertical, 6)
                                .foregroundStyle(on ? .white : Color.lokipsInk)
                                .background(on ? Color.lokipsBlue : Color.lokipsBackground)
                                .overlay(Capsule().stroke(on ? Color.lokipsBlue : Color.lokipsBorder, lineWidth: 1))
                                .clipShape(Capsule())
                        }.buttonStyle(.plain)
                    }
                }
            }
            .padding(.bottom, 24)

            toggleRow("Sensitive content", "Show posts that may contain sensitive content", isOn: $showSensitive)

            // Theme (iOS dark-mode control; web applies the same `theme` setting)
            selectRow("Theme", selection: $theme,
                      options: [("light", "Light"), ("dark", "Dark"), ("system", "System")])

            // Muted Words
            VStack(alignment: .leading, spacing: 8) {
                Text("Muted Words").font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk)
                Text("Posts containing these words won't appear in your feed.")
                    .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                if !mutedWords.isEmpty {
                    FlowLayout(spacing: 8) {
                        ForEach(mutedWords, id: \.self) { word in
                            HStack(spacing: 6) {
                                Text(word).font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
                                Button { removeMutedWord(word) } label: {
                                    Image(systemName: "xmark").font(.system(size: 10)).foregroundStyle(.lokipsMuted)
                                }.buttonStyle(.plain)
                            }
                            .padding(.horizontal, 12).padding(.vertical, 6)
                            .background(Color.lokipsHover).clipShape(Capsule())
                        }
                    }
                }
                HStack(spacing: 8) {
                    TextField("Add a word...", text: $newMutedWord)
                        .textFieldStyle(.roundedBorder).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .onSubmit { addMutedWord() }
                    Button("Add") { addMutedWord() }
                        .buttonStyle(LokipsPillButtonStyle(kind: .filled, height: 36, hugsContent: true))
                        .disabled(newMutedWord.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .padding(.top, 24)
        }
    }

    // MARK: - Blocked

    private var blockedTab: some View {
        VStack(alignment: .leading, spacing: 0) {
            heading("Blocked & Muted", subtitle: nil)
            accountListSection("Blocked Accounts", users: blockedUsers, action: "Unblock", emptyText: "No blocked accounts.") { id in
                Task { await unblock(id) }
            }
            accountListSection("Muted Accounts", users: mutedUsers, action: "Unmute", emptyText: "No muted accounts.") { id in
                Task { await unmute(id) }
            }
            .padding(.top, 24)
        }
        // Refresh the local mirrors from server truth whenever the tab opens.
        .task { await refreshBlockLists() }
    }

    private func accountListSection(_ title: String, users: [BlockedAccount], action: String, emptyText: String, onAction: @escaping (String) -> Void) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(title).font(LokipsFont.sans(18, .semibold)).foregroundStyle(.lokipsInk)
            if users.isEmpty {
                Text(emptyText).font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                    .frame(maxWidth: .infinity).padding(.vertical, 32)
            } else {
                ForEach(users) { user in
                    HStack(spacing: 12) {
                        UserAvatar(name: user.name, imageURL: user.avatar, size: 40)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(user.name).font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                            Text("@\(user.username)").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                        }
                        Spacer()
                        pillButton(action, outline: true, muted: action == "Unmute", destructive: action == "Unblock") { onAction(user.id) }
                    }
                    .padding(12)
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
                }
            }
        }
    }

    // MARK: - About

    private var aboutTab: some View {
        VStack(alignment: .leading, spacing: 0) {
            heading("About", subtitle: nil)
            VStack(spacing: 8) {
                Image("LokipsLogo").resizable().scaledToFill().frame(width: 64, height: 64).clipShape(Circle())
                Text("Lokips").font(LokipsFont.sans(28, .bold)).foregroundStyle(.lokipsInk)
                Text("Version 1.0.0 (Beta)").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            }
            .frame(maxWidth: .infinity).padding(.vertical, 24)
            settingsDivider

            // Each label opens ITS document (LegalLinks SSOT), not the
            // marketing-site root (client 2026-08-10).
            aboutLink("Terms of Service") { openURL(URL(string: LegalLinks.terms)!) }
            aboutLink("Privacy Policy") { openURL(URL(string: LegalLinks.privacy)!) }
            aboutLink("Community Guidelines") { openURL(URL(string: LegalLinks.guidelines)!) }
            aboutLink("Help Centre") { path?.wrappedValue.append(MoreRoute.helpCentre) }
            aboutLink("Contact Support") { path?.wrappedValue.append(MoreRoute.support) }

            Button { Task { await authStore.signOut() } } label: {
                Text("Log out @\(authStore.user?.username ?? "")")
                    .font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsError)
                    .frame(maxWidth: .infinity).padding(.vertical, 12)
                    .overlay(Capsule().stroke(Color.lokipsError, lineWidth: 1))
            }
            .buttonStyle(.plain).padding(.top, 28)
        }
    }

    private func aboutLink(_ label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack {
                Text(label).font(LokipsFont.sans(15)).foregroundStyle(.lokipsInk)
                Spacer()
                Image(systemName: "chevron.right").font(.system(size: 14)).foregroundStyle(.lokipsMuted)
            }
            .padding(.vertical, 14)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .overlay(alignment: .bottom) { settingsDivider }
    }

    // MARK: - Reusable rows

    private func heading(_ title: String, subtitle: String?) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(LokipsFont.sans(24, .bold)).foregroundStyle(.lokipsInk)
            if let subtitle { Text(subtitle).font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted) }
        }
        .padding(.bottom, subtitle == nil ? 24 : 24)
    }

    private var settingsDivider: some View { Divider().overlay(Color.lokipsBorder) }

    private func infoRow(label: String, value: String, note: String?) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(LokipsFont.sans(15, .medium)).foregroundStyle(.lokipsInk)
            Text(value).font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            if let note { Text(note).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted.opacity(0.8)) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 14)
    }

    private func toggleRow(_ label: String, _ description: String, isOn: Binding<Bool>, onChange: ((Bool) -> Void)? = nil) -> some View {
        VStack(spacing: 0) {
            HStack(alignment: .center) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(label).font(LokipsFont.sans(15, .medium)).foregroundStyle(.lokipsInk)
                    Text(description).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                }
                Spacer()
                Toggle("", isOn: isOn).labelsHidden().tint(.lokipsBlue)
                    .onChange(of: isOn.wrappedValue) { _, new in onChange?(new) }
            }
            .padding(.vertical, 14)
            settingsDivider
        }
    }

    private func selectRow(_ label: String, selection: Binding<String>, options: [(String, String)], onSelect: ((String) -> Void)? = nil) -> some View {
        VStack(spacing: 0) {
            HStack {
                Text(label).font(LokipsFont.sans(15, .medium)).foregroundStyle(.lokipsInk)
                Spacer()
                Menu {
                    ForEach(options, id: \.0) { opt in
                        Button(opt.1) {
                            selection.wrappedValue = opt.0
                            onSelect?(opt.0)
                        }
                    }
                } label: {
                    HStack(spacing: 4) {
                        Text(options.first { $0.0 == selection.wrappedValue }?.1 ?? options.first?.1 ?? "")
                            .font(LokipsFont.sans(14, .medium)).foregroundStyle(.lokipsBlue)
                        Image(systemName: "chevron.up.chevron.down").font(.system(size: 11)).foregroundStyle(.lokipsBlue)
                    }
                }
            }
            .padding(.vertical, 14)
            settingsDivider
        }
    }

    private func pillButton(_ label: String, outline: Bool, muted: Bool = false, destructive: Bool = false, action: @escaping () -> Void) -> some View {
        let color: Color = destructive ? .lokipsError : (muted ? .lokipsInk : .lokipsBlue)
        return Button(action: action) {
            Text(label).font(LokipsFont.sans(13, .medium)).foregroundStyle(color)
                .padding(.horizontal, 14).padding(.vertical, 6)
                .overlay(Capsule().stroke(muted ? Color.lokipsBorder : color, lineWidth: 1))
        }
        .buttonStyle(.plain)
    }

    // MARK: - Actions

    private func hydrate() {
        isPrivate = authStore.user?.isPrivate ?? false
        whoCanMessage = authStore.user?.whoCanMessage ?? "everyone"
        interests = Set(authStore.user?.interests ?? [])
        mutedWords = MutedWords.all
        blockedUsers = AccountBlockStore.blocked
        mutedUsers = AccountBlockStore.muted
    }

    /// Fetch server truth (`GET /blocks` / `GET /mutes`) and overwrite the
    /// local mirrors. Falls back to the cached lists on failure.
    private func refreshBlockLists() async {
        if let blocked = try? await blockService.blockedUsers() {
            let list = blocked.map(BlockedAccount.init)
            AccountBlockStore.replaceBlocked(list)
            blockedUsers = list
        }
        if let muted = try? await blockService.mutedUsers() {
            let list = muted.map(BlockedAccount.init)
            AccountBlockStore.replaceMuted(list)
            mutedUsers = list
        }
    }

    private func unblock(_ id: String) async {
        let username = blockedUsers.first { $0.id == id }?.username ?? ""
        do {
            try await blockService.unblock(id)
            AccountBlockStore.unblock(id)
            blockedUsers = AccountBlockStore.blocked
            ToastCenter.shared.show("Unblocked @\(username)", systemImage: "checkmark.circle.fill", tint: .green)
        } catch {
            ToastCenter.shared.show("Couldn't unblock. Try again.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func unmute(_ id: String) async {
        let username = mutedUsers.first { $0.id == id }?.username ?? ""
        do {
            try await blockService.unmute(id)
            AccountBlockStore.unmute(id)
            mutedUsers = AccountBlockStore.muted
            ToastCenter.shared.show("Unmuted @\(username)", systemImage: "checkmark.circle.fill", tint: .green)
        } catch {
            ToastCenter.shared.show("Couldn't unmute. Try again.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func saveName() async {
        let trimmed = nameDraft.trimmingCharacters(in: .whitespaces)
        guard !trimmed.isEmpty else { editingName = false; return }
        await authStore.updateProfile(UpdateProfilePayload(name: trimmed))
        editingName = false
    }

    private func toggleInterest(_ topic: String) {
        if interests.contains(topic) { interests.remove(topic) } else { interests.insert(topic) }
        Task { await authStore.updateProfile(UpdateProfilePayload(interests: Array(interests))) }
    }

    private func addMutedWord() {
        let w = newMutedWord.trimmingCharacters(in: .whitespaces).lowercased()
        guard !w.isEmpty, !mutedWords.contains(w) else { return }
        mutedWords.append(w); MutedWords.all = mutedWords; newMutedWord = ""
    }
    private func removeMutedWord(_ word: String) {
        mutedWords.removeAll { $0 == word }; MutedWords.all = mutedWords
    }

    private func deleteAccount() async {
        isDeleting = true
        defer { isDeleting = false }
        do {
            try await UserService().deleteAccount()
            await authStore.signOut()
        } catch {
            ToastCenter.shared.show("Couldn't delete account. Try again.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }
}
