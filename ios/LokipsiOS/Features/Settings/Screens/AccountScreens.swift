import SwiftUI

/// A6.1: today's inline Display Name editor, on its own page. Same rule —
/// a blank name isn't saved — and the same call.
struct EditDisplayNameScreen: View {
    @Environment(\.authStore) private var authStore
    @Environment(\.dismiss) private var dismiss
    @State private var draft = ""
    @State private var busy = false

    var body: some View {
        SettingsScaffold(title: "Display name") {
            SettingsGroupView(header: nil, footer: nil) {
                SettingsField(label: "Display name") {
                    TextField("", text: $draft)
                }
            }
            SettingsPrimaryButton(title: "Save", busy: busy, enabled: !trimmed.isEmpty) {
                Task { await save() }
            }
        }
        .task { draft = authStore.user?.name ?? "" }
    }

    private var trimmed: String { draft.trimmingCharacters(in: .whitespaces) }

    private func save() async {
        busy = true
        defer { busy = false }
        await authStore.updateProfile(UpdateProfilePayload(name: trimmed))
        if authStore.lastError == nil { dismiss() }
    }
}

/// A6.4. Confirm it's you, then the new address, then the 6-digit code.
struct ChangeEmailScreen: View {
    @Environment(SettingsStore.self) private var store
    @Environment(\.authStore) private var authStore
    @Environment(\.dismiss) private var dismiss

    @State private var gate = ReauthGate()
    @State private var step: Step = .address
    @State private var newEmail = ""
    @State private var code = ""
    @State private var busy = false
    @State private var error: String?
    @State private var canResend = false

    private enum Step { case address, code }

    var body: some View {
        SettingsScaffold(title: "Change email") {
            switch step {
            case .address:
                SettingsGroupView(header: nil, footer: nil) {
                    SettingsField(label: "New email address", error: error) {
                        TextField("", text: $newEmail)
                            .textContentType(.emailAddress)
                            .keyboardType(.emailAddress)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                    }
                }
                SettingsPrimaryButton(title: "Send code", busy: busy, enabled: looksLikeEmail) {
                    Task { await sendCode() }
                }
            case .code:
                SettingsIntro(text: "We sent a 6-digit code to \(newEmail).")
                SettingsGroupView(header: nil, footer: nil) {
                    SettingsField(label: "Code", error: error) {
                        TextField("", text: $code)
                            .textContentType(.oneTimeCode)
                            .keyboardType(.numberPad)
                    }
                }
                SettingsPrimaryButton(title: "Confirm", busy: busy, enabled: code.count >= 6) {
                    Task { await confirm() }
                }
                Button("Resend code") { Task { await sendCode(resend: true) } }
                    .font(.system(size: 15))
                    .foregroundStyle(canResend ? SettingsTheme.accentText : SettingsTheme.textSecondary)
                    .disabled(!canResend)
            }
        }
        .reauthSheet(gate)
    }

    private var looksLikeEmail: Bool {
        let trimmed = newEmail.trimmingCharacters(in: .whitespaces)
        guard trimmed.contains("@"), !trimmed.hasPrefix("@"), !trimmed.hasSuffix("@") else { return false }
        let parts = trimmed.split(separator: "@")
        return parts.count == 2 && parts[1].contains(".")
    }

    private func sendCode(resend: Bool = false) async {
        busy = true
        error = nil
        defer { busy = false }
        await gate.run({
            try await store.api.startEmailChange(newEmail: newEmail.trimmingCharacters(in: .whitespaces))
            step = .code
            canResend = false
            Task {
                try? await Task.sleep(for: .seconds(30))
                canResend = true
            }
        }, onError: { error in
            switch error {
            case SettingsError.emailTaken: self.error = "This email is already used by another account."
            case SettingsError.invalidValue: self.error = "Enter a valid email address."
            default: self.error = "Couldn't save. Try again."
            }
        })
    }

    private func confirm() async {
        busy = true
        error = nil
        defer { busy = false }
        do {
            try await store.api.confirmEmailChange(code: code)
            await authStore.refreshMe()
            store.show(notice: "Email updated.")
            dismiss()
        } catch SettingsError.wrongSecret {
            error = "That code didn't work."
        } catch {
            self.error = "Couldn't save. Try again."
        }
    }
}

/// A6.7. This device first, with a "This device" tag.
struct SessionsScreen: View {
    @Environment(SettingsStore.self) private var store
    @State private var sessions: [SettingsAPI.LoginSession] = []
    @State private var loading = true
    @State private var confirmingRevokeOthers = false
    @State private var revoking: String?

    var body: some View {
        SettingsScaffold(title: "Where you're logged in") {
            if loading && sessions.isEmpty {
                ProgressView().padding(40)
            } else if sessions.isEmpty {
                SettingsEmptyText(text: "No other devices are logged in.")
            } else {
                ForEach(ordered) { session in
                    SettingsGroupView(header: nil, footer: nil) {
                        SettingsStaticRow(title: deviceLine(session), subtitle: placeAndActivity(session)) {
                            if session.current == true {
                                SettingsPill(text: "This device", color: SettingsTheme.accentText)
                            }
                        }
                        if session.current != true {
                            SettingsDivider(inset: SettingsTheme.sideInset)
                            Button { Task { await revoke(session) } } label: {
                                SettingsStaticRow(title: "Log out", titleColor: SettingsTheme.danger) {
                                    if revoking == session.id { ProgressView() }
                                }
                            }
                            .buttonStyle(SettingsPressStyle())
                        }
                    }
                }
                if ordered.contains(where: { $0.current != true }) {
                    SettingsGroupView(header: nil, footer: nil) {
                        Button { confirmingRevokeOthers = true } label: {
                            SettingsStaticRow(title: "Log out of all other devices",
                                              titleColor: SettingsTheme.danger)
                        }
                        .buttonStyle(SettingsPressStyle())
                    }
                }
            }
        }
        .task { await load() }
        .alert("Log out of all other devices?", isPresented: $confirmingRevokeOthers) {
            Button("Log out", role: .destructive) { Task { await revokeOthers() } }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("You'll stay logged in on this device.")
        }
    }

    private var ordered: [SettingsAPI.LoginSession] {
        sessions.sorted { ($0.current == true ? 0 : 1) < ($1.current == true ? 0 : 1) }
    }

    private func deviceLine(_ s: SettingsAPI.LoginSession) -> String {
        [s.device, s.app].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
    }

    private func placeAndActivity(_ s: SettingsAPI.LoginSession) -> String? {
        var parts: [String] = []
        if let place = s.place, !place.isEmpty { parts.append(place) }
        if let raw = s.lastActiveAt, let date = SettingsFormat.date(raw) {
            parts.append(Date().timeIntervalSince(date) < 120
                         ? "Active now"
                         : "Last active \(RelativeDateTimeFormatter().localizedString(for: date, relativeTo: Date()))")
        }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }

    private func load() async {
        loading = true
        defer { loading = false }
        sessions = (try? await store.api.sessions()) ?? []
    }

    /// A6.7: logging other devices out doesn't ask for the password, so it
    /// is quick to do if the account is at risk.
    private func revoke(_ session: SettingsAPI.LoginSession) async {
        revoking = session.id
        defer { revoking = nil }
        do {
            try await store.api.revokeSession(id: session.id)
            await load()
            await store.refreshSummaries()
        } catch {
            store.show(notice: "Couldn't save. Try again.")
        }
    }

    private func revokeOthers() async {
        do {
            try await store.api.revokeOtherSessions()
            await load()
            await store.refreshSummaries()
        } catch {
            store.show(notice: "Couldn't save. Try again.")
        }
    }
}

/// A6.8. Google and Apple, each connected or not. The last way to log in
/// can't be removed (C4.6).
struct IdentitiesScreen: View {
    @Environment(SettingsStore.self) private var store
    @State private var gate = ReauthGate()
    @State private var identities: [SettingsAPI.Identity] = []
    @State private var loading = true
    @State private var busy: String?

    private let providers = [("google", "Google"), ("apple", "Apple")]

    var body: some View {
        SettingsScaffold(title: "Linked sign-ins") {
            if loading && identities.isEmpty {
                ProgressView().padding(40)
            } else {
                SettingsGroupView(header: nil, footer: nil) {
                    ForEach(Array(providers.enumerated()), id: \.element.0) { index, provider in
                        if index > 0 { SettingsDivider(inset: SettingsTheme.sideInset) }
                        row(id: provider.0, label: provider.1)
                    }
                }
            }
        }
        .task { await load() }
        .reauthSheet(gate)
    }

    @ViewBuilder private func row(id: String, label: String) -> some View {
        let connected = identities.first { $0.provider == id }
        SettingsStaticRow(title: label,
                          subtitle: connected.map { "Connected · \($0.email ?? "")" } ?? "Not connected") {
            if busy == id {
                ProgressView()
            } else if connected != nil {
                Button("Disconnect") { Task { await disconnect(id) } }
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(SettingsTheme.danger)
            } else {
                Button("Connect") { Task { await connect(id) } }
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(SettingsTheme.accentText)
            }
        }
    }

    private func load() async {
        loading = true
        defer { loading = false }
        identities = (try? await store.api.identities()) ?? []
    }

    /// Connecting needs a fresh provider token, which only the app's own
    /// sign-in flow can get. Until that flow exposes a "link this account"
    /// entry point the row says so rather than opening a sheet that can't
    /// finish — see `docs/settings-ios.md`.
    private func connect(_ provider: String) async {
        store.show(notice: "Linking a new sign-in isn't available yet.")
    }

    private func disconnect(_ provider: String) async {
        busy = provider
        defer { busy = nil }
        await gate.run({
            try await store.api.disconnectIdentity(provider: provider)
            await load()
            await store.refreshSummaries()
        }, onError: { error in
            if case SettingsError.lastSignInMethod = error {
                store.show(notice: "Set a password before you disconnect \(provider.capitalized).")
            } else {
                store.show(notice: "Couldn't save. Try again.")
            }
        })
    }
}
