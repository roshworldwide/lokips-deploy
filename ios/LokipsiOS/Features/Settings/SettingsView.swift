import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

/// Settings — Account / Privacy / Notifications / About sections in a single
/// Form with grouped sections. Mirrors web's Settings page minus the
/// Phase-4 deletions ("Who can tag you", "Who can see likes", etc.).
///
/// Per-type notification preferences and content filters are UI-only for
/// v1 — the backend has no per-type preference column. Toggles persist
/// locally via UserDefaults so the user's choices survive across launches.
struct SettingsView: View {
    @Environment(\.authStore) private var authStore
    @Environment(\.notificationStore) private var notificationStore
    @Environment(\.pushTokenStore) private var pushTokenStore

    @AppStorage("settings.notifications.posts")     private var notifyPosts = true
    @AppStorage("settings.notifications.follows")   private var notifyFollows = true
    @AppStorage("settings.notifications.messages")  private var notifyMessages = true
    @AppStorage("settings.notifications.mentions")  private var notifyMentions = true
    @AppStorage("settings.content.autoplayVideo")   private var autoplayVideo = true
    @AppStorage("settings.content.dataSaver")       private var dataSaver = false

    @State private var allowMessages: Bool = true
    @State private var isPrivate: Bool = false  // UI-only until backend support lands
    @State private var showPhoneVerify = false
    @State private var showSignOutConfirm = false
    @State private var showDeleteConfirm = false
    @State private var isDeleting = false
    @AppStorage("lokips_theme") private var theme = "light"

    private var appearanceSection: some View {
        Section("Appearance") {
            Picker("Theme", selection: $theme) {
                Text("Light").tag("light")
                Text("Dark").tag("dark")
                Text("System").tag("system")
            }
        }
    }

    var body: some View {
        Form {
            accountSection
            appearanceSection
            privacySection
            notificationsSection
            contentSection
            blockedSection
            aboutSection
            signOutSection
            deleteAccountSection
        }
        .navigationTitle("Settings")
        .navigationBarTitleDisplayMode(.inline)
        .task { hydrate() }
        .sheet(isPresented: $showPhoneVerify) {
            PhoneVerifyView()
        }
        .confirmationDialog("Sign out of Lokips?",
                            isPresented: $showSignOutConfirm,
                            titleVisibility: .visible) {
            Button("Sign out", role: .destructive) {
                Task { await authStore.signOut() }
            }
            Button("Cancel", role: .cancel) {}
        }
        .alert("Delete your account?", isPresented: $showDeleteConfirm) {
            Button("Delete account", role: .destructive) { Task { await deleteAccount() } }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("This permanently deletes your Lokips account and signs you out everywhere. This can't be undone.")
        }
    }

    private var deleteAccountSection: some View {
        Section {
            Button(role: .destructive) {
                showDeleteConfirm = true
            } label: {
                HStack {
                    if isDeleting { ProgressView() }
                    Image(systemName: "trash")
                    Text("Delete account")
                }
            }
            .disabled(isDeleting)
        } footer: {
            Text("Permanently deletes your account and data.")
        }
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

    // MARK: - Sections

    private var accountSection: some View {
        Section("Account") {
            if let user = authStore.user {
                LabeledContent("Name", value: user.name)
                LabeledContent("Username", value: "@\(user.username)")
                LabeledContent("Email", value: user.email)
                HStack {
                    Text("Email")
                    Spacer()
                    if user.emailVerified {
                        Label("Verified", systemImage: "checkmark.seal.fill")
                            .foregroundStyle(.green)
                            .font(LokipsFont.sans(13))
                    } else {
                        Text("Unverified").foregroundStyle(.orange).font(LokipsFont.sans(13))
                    }
                }
                phoneRow(user: user)
            }
        }
    }

    private func phoneRow(user: User) -> some View {
        HStack {
            Text("Phone")
            Spacer()
            if user.phoneVerified, let phone = user.phone {
                Text(phone).foregroundStyle(.lokipsMuted)
                Image(systemName: "checkmark.seal.fill").foregroundStyle(.green)
            } else {
                Button("Verify") { showPhoneVerify = true }
                    .font(LokipsFont.sans(13, .semibold))
            }
        }
    }

    private var privacySection: some View {
        Section {
            Toggle("Allow direct messages", isOn: $allowMessages)
                .onChange(of: allowMessages) { _, new in
                    Task { await authStore.updateProfile(UpdateProfilePayload(allowMessages: new)) }
                }
            Toggle("Private account", isOn: $isPrivate)
                .onChange(of: isPrivate) { _, new in
                    Task { await authStore.updateProfile(UpdateProfilePayload(isPrivate: new)) }
                }
        } header: {
            Text("Privacy")
        } footer: {
            Text("When your account is private, new followers must be approved before they can see your posts.")
        }
    }

    private var notificationsSection: some View {
        Section {
            // Authorization status row.
            if pushTokenStore.authorizationStatus == .denied {
                HStack {
                    Image(systemName: "bell.slash.fill").foregroundStyle(.orange)
                    Text("Push notifications are off")
                    Spacer()
                    Button("Settings") {
                        if let url = URL(string: UIApplication.openSettingsURLString) {
                            UIApplication.shared.open(url)
                        }
                    }
                    .font(LokipsFont.sans(13, .semibold))
                }
            }
            Toggle("Likes & reposts", isOn: $notifyPosts)
            Toggle("Comments & mentions", isOn: $notifyMentions)
            Toggle("New followers", isOn: $notifyFollows)
            Toggle("Direct messages", isOn: $notifyMessages)
            HStack {
                Text("Unread")
                Spacer()
                Text("\(notificationStore.unreadCount)").foregroundStyle(.lokipsMuted)
            }
        } header: {
            Text("Notifications")
        } footer: {
            Text("Granular preferences are stored on this device. Background pushes still require system permission above.")
        }
    }

    private var contentSection: some View {
        Section("Content") {
            Toggle("Autoplay videos", isOn: $autoplayVideo)
            Toggle("Data saver", isOn: $dataSaver)
            NavigationLink { InterestsEditView() } label: { Text("Your interests") }
            NavigationLink { MutedWordsView() } label: { Text("Muted words") }
        }
    }

    private var blockedSection: some View {
        Section("Blocked") {
            Text("No one is blocked.")
                .foregroundStyle(.lokipsMuted)
                .font(LokipsFont.sans(14))
        }
    }

    private var aboutSection: some View {
        Section("About") {
            LabeledContent("Version", value: BuildConfig.versionString)
            LabeledContent("Build", value: BuildConfig.isDebug ? "Debug" : "Release")
            Link("Terms of Service", destination: URL(string: "https://lokips.com/terms")!)
            Link("Privacy Policy", destination: URL(string: "https://lokips.com/privacy")!)
        }
    }

    private var signOutSection: some View {
        Section {
            Button(role: .destructive) {
                showSignOutConfirm = true
            } label: {
                HStack {
                    Image(systemName: "rectangle.portrait.and.arrow.right")
                    Text("Sign out")
                }
            }
        }
    }

    // MARK: - Hydrate

    private func hydrate() {
        guard let user = authStore.user else { return }
        allowMessages = user.allowMessages
        isPrivate = user.isPrivate ?? false
    }
}
