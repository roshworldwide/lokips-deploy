import SwiftUI
import UIKit

// MARK: - B5.2: group, header and footer

struct SettingsGroupView<Content: View>: View {
    let header: String?
    let footer: String?
    @ViewBuilder let content: () -> Content

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let header {
                Text(header)
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(SettingsTheme.textSecondary)
                    .padding(.horizontal, 4)
                    .accessibilityAddTraits(.isHeader)
            }
            VStack(spacing: 0) { content() }
                .background(SettingsTheme.groupBackground)
                .clipShape(RoundedRectangle(cornerRadius: SettingsTheme.groupRadius, style: .continuous))
            if let footer {
                Text(footer)
                    .font(.system(size: 13))
                    .foregroundStyle(SettingsTheme.textSecondary)
                    .padding(.horizontal, 4)
            }
        }
        .padding(.horizontal, SettingsTheme.sideInset)
    }
}

/// A3.3: the line starts at the row's title — 52 pt in with an icon, 16
/// without — and is drawn only between rows that are both shown.
struct SettingsDivider: View {
    let inset: CGFloat
    var body: some View {
        SettingsTheme.divider.frame(height: 1).padding(.leading, inset)
    }
}

struct SettingsPressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.background(configuration.isPressed ? SettingsTheme.pressed : .clear)
    }
}

// MARK: - B5.3: rows

struct SettingsRowView: View {
    let row: SettingsRow
    var highlighted = false
    /// `page`, or `checkup` inside the Privacy Checkup (D1's `from`).
    var from = "page"

    @Environment(SettingsStore.self) private var store
    @Environment(\.authStore) private var authStore
    @Environment(\.accessibilityReduceMotion) private var systemReduceMotion
    @State private var confirming = false
    @State private var flash = false
    @State private var sheet: SettingsPresentedScreen?
    @State private var showCheckup = false

    var body: some View {
        content
            .background(flash ? SettingsTheme.accentWash : .clear)
            .onAppear { if highlighted { flashOnce() } }
            .alert(row.confirm?.title ?? "", isPresented: $confirming) {
                if let c = row.confirm {
                    Button(c.button, role: c.destructive ? .destructive : nil) {
                        Task { await SettingsActions.run(row, store: store) }
                    }
                    Button("Cancel", role: .cancel) {}
                }
            } message: {
                if let message = row.confirm?.message { Text(message) }
            }
            // A presented view is hosted outside this one's subtree, so it
            // is handed the store explicitly — the same reason the pushed
            // destinations are (see `SettingsRootView`).
            .sheet(item: $sheet) { presented in
                presentedScreen(presented).environment(store)
            }
            .fullScreenCover(isPresented: $showCheckup) {
                CheckupFlow(from: "row").environment(store)
            }
    }

    /// A6.1: Phone, Password, Deactivate and Delete **are** their sheets
    /// today, and their steps don't change — so these rows present today's
    /// sheet instead of pushing a page. The Privacy Checkup is a
    /// full-screen flow for the same reason.
    @ViewBuilder private func presentedScreen(_ presented: SettingsPresentedScreen) -> some View {
        switch presented {
        case .phone:
            PhoneVerifyView()
        case .changePassword:
            NavigationStack { ChangePasswordView() }
        case .deactivate:
            DeactivateAccountSheet {
                sheet = nil
                ToastCenter.shared.show("Account deactivated. Log in anytime to restore.",
                                        systemImage: "moon.zzz.fill", tint: .lokipsBlue)
                Task { await authStore.signOut() }
            }
        case .delete:
            DeleteAccountSheet { scheduledAt in
                sheet = nil
                let when = scheduledAt.map { AccountDateFormat.long(fromUnixMs: $0) } ?? "in 31 days"
                ToastCenter.shared.show("Account scheduled for deletion on \(when). Log in before then to cancel.",
                                        systemImage: "clock.fill", tint: .red)
                Task { await authStore.signOut() }
            }
        }
    }

    @ViewBuilder private var content: some View {
        switch row.type {
        case .toggle:
            ToggleRowView(row: row, from: from)
        case .choice:
            NavigationLink(value: SettingsRoute.choice(row.id, from: from)) {
                LinkLabel(row: row, value: choiceLabel)
            }
            .buttonStyle(SettingsPressStyle())
            .disabled(!store.canEdit(row))
        case .link:
            linkView
        case .action:
            Button {
                if row.confirm != nil { confirming = true }
                else { Task { await SettingsActions.run(row, store: store) } }
            } label: {
                ActionLabel(row: row)
            }
            .buttonStyle(SettingsPressStyle())
        case .info:
            InfoRowView(row: row)
        case .custom:
            SettingsCustomRow(row: row, from: from)
        }
    }

    @ViewBuilder private var linkView: some View {
        if let to = row.to, to.hasPrefix("url:") {
            let name = String(to.dropFirst(4))
            if name == "help_centre" {
                // A6.1: on iOS the Help Centre is the app's own screen.
                NavigationLink(value: MoreRoute.helpCentre) {
                    LinkLabel(row: row, value: nil)
                }
                .buttonStyle(SettingsPressStyle())
            } else {
                Button {
                    if let url = SettingsLinks.url(for: name) { SettingsLinks.open(url) }
                } label: {
                    LinkLabel(row: row, value: nil, external: true)
                }
                .buttonStyle(SettingsPressStyle())
            }
        } else if let to = row.to, to == "screen:checkup" {
            Button {
                SettingsTracking.checkupStarted(from: "row")
                showCheckup = true
            } label: {
                LinkLabel(row: row, value: SettingsValues.text(row.value, store: store, user: authStore.user))
            }
            .buttonStyle(SettingsPressStyle())
        } else if let to = row.to, let presented = SettingsPresentedScreen(to: to) {
            Button { sheet = presented } label: {
                LinkLabel(row: row, value: SettingsValues.text(row.value, store: store, user: authStore.user))
            }
            .buttonStyle(SettingsPressStyle())
        } else if let route = SettingsRoute(to: row.to) {
            NavigationLink(value: route) {
                LinkLabel(row: row, value: SettingsValues.text(row.value, store: store, user: authStore.user))
            }
            .buttonStyle(SettingsPressStyle())
        }
    }

    /// A choice row shows its `value` source when it has one (Pause all),
    /// otherwise the chosen option's label.
    private var choiceLabel: String? {
        if let source = row.value,
           let text = SettingsValues.text(source, store: store, user: authStore.user) { return text }
        return store.currentOption(row)?.label
    }

    /// A4: the opened result flashes for 1.2 seconds and fades — A8 keeps
    /// the highlight but drops the fade with Reduce Motion.
    private func flashOnce() {
        let reduce = systemReduceMotion || store.string("a11y.reduce_motion") == "on"
        flash = true
        Task {
            if reduce {
                try? await Task.sleep(for: .milliseconds(1200))
                flash = false
            } else {
                try? await Task.sleep(for: .milliseconds(200))
                withAnimation(.easeOut(duration: 1.0)) { flash = false }
            }
        }
    }
}

struct LinkLabel: View {
    let row: SettingsRow
    let value: String?
    var external = false
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        // A8: at the largest text sizes the value moves under the title
        // instead of being cut.
        let stacked = typeSize.isAccessibilitySize
        HStack(spacing: 0) {
            RowIcon(name: row.icon)
            VStack(alignment: .leading, spacing: 2) {
                Text(row.title ?? "")
                    .font(.system(size: 17))
                    .foregroundStyle(row.isDestructive ? SettingsTheme.danger : SettingsTheme.textPrimary)
                if let subtitle = row.subtitle {
                    Text(subtitle).font(.system(size: 14)).foregroundStyle(SettingsTheme.textSecondary)
                }
                if stacked, let value {
                    Text(value).font(.system(size: 15)).foregroundStyle(SettingsTheme.textSecondary)
                }
            }
            Spacer(minLength: 12)
            if !stacked, let value {
                Text(value)
                    .font(.system(size: 15))
                    .foregroundStyle(SettingsTheme.textSecondary)
                    .lineLimit(1)
                    .truncationMode(.tail)
            }
            Image(systemName: external ? "arrow.up.right" : "chevron.right")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(SettingsTheme.textSecondary)
                .padding(.leading, 8)
                .accessibilityHidden(true)
        }
        .padding(.leading, row.icon == nil ? SettingsTheme.sideInset : 0)
        .padding(.trailing, SettingsTheme.sideInset)
        .padding(.vertical, 6)
        .frame(maxWidth: .infinity, minHeight: SettingsTheme.rowMinHeight, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

struct RowIcon: View {
    let name: String?

    var body: some View {
        if let name, let symbol = SettingsSchema.bundled.icons[name]?.sfSymbol {
            Group {
                if name == "drops" {
                    // A9: the app's own Drops tab icon, as the lower nav bar draws it.
                    Image("NavDrops").renderingMode(.template).resizable().scaledToFit()
                } else {
                    Image(systemName: symbol).font(.system(size: 19))
                }
            }
            .frame(width: 22, height: 22)
            .foregroundStyle(SettingsTheme.icon)
            .padding(.leading, SettingsTheme.sideInset)
            .padding(.trailing, 14)
            .accessibilityHidden(true)
        }
    }
}

/// The whole row toggles (A3.3). SwiftUI's `Toggle` only reacts to its own
/// switch, so the row is a button that draws one and reads to VoiceOver as a
/// real toggle, with its subtitle (A8).
struct ToggleRowView: View {
    let row: SettingsRow
    var from = "page"
    @Environment(SettingsStore.self) private var store

    var body: some View {
        let key = row.key ?? ""
        let ruledOut = store.isDisabled(row)
        let disabled = ruledOut || !store.canEdit(row)
        let isOn = ruledOut ? false : store.bool(key)
        let binding = Binding(get: { isOn }, set: { new in
            Task { await store.set(key, .bool(new), from: from) }
        })

        Button { binding.wrappedValue = !isOn } label: {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(row.title ?? "").font(.system(size: 17)).foregroundStyle(SettingsTheme.textPrimary)
                    if let subtitle = row.subtitle {
                        Text(subtitle).font(.system(size: 14)).foregroundStyle(SettingsTheme.textSecondary)
                    }
                }
                Spacer(minLength: 0)
                Toggle("", isOn: .constant(isOn))
                    .labelsHidden()
                    .tint(SettingsTheme.accent)
                    .allowsHitTesting(false)
            }
            .padding(.leading, row.icon == nil ? SettingsTheme.sideInset : SettingsTheme.iconInset)
            .padding(.trailing, SettingsTheme.sideInset)
            .padding(.vertical, 12)
            .frame(minHeight: SettingsTheme.rowMinHeight)
            .contentShape(Rectangle())
        }
        .buttonStyle(SettingsPressStyle())
        .disabled(disabled)
        .opacity(ruledOut ? 0.4 : 1)
        .accessibilityRepresentation {
            Toggle(isOn: binding) {
                Text(row.title ?? "")
                if let subtitle = row.subtitle { Text(subtitle) }
            }
            .disabled(disabled)
        }
    }
}

struct ActionLabel: View {
    let row: SettingsRow

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(row.title ?? "")
                .font(.system(size: 17))
                .foregroundStyle(row.isDestructive ? SettingsTheme.danger : SettingsTheme.accentText)
            if let subtitle = row.subtitle {
                Text(subtitle).font(.system(size: 14)).foregroundStyle(SettingsTheme.textSecondary)
            }
        }
        .padding(.horizontal, SettingsTheme.sideInset)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, minHeight: SettingsTheme.rowMinHeight, alignment: .leading)
        .contentShape(Rectangle())
    }
}

struct InfoRowView: View {
    let row: SettingsRow
    @Environment(SettingsStore.self) private var store
    @Environment(\.authStore) private var authStore
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let value = SettingsValues.text(row.value, store: store, user: authStore.user) ?? ""
        let stacked = typeSize.isAccessibilitySize
        HStack(alignment: .firstTextBaseline) {
            VStack(alignment: .leading, spacing: 2) {
                Text(row.title ?? "").font(.system(size: 17)).foregroundStyle(SettingsTheme.textPrimary)
                if let subtitle = row.subtitle {
                    Text(subtitle).font(.system(size: 14)).foregroundStyle(SettingsTheme.textSecondary)
                }
                if stacked, !value.isEmpty {
                    Text(value).font(.system(size: 15)).foregroundStyle(SettingsTheme.textSecondary)
                }
            }
            Spacer(minLength: 12)
            if !stacked, !value.isEmpty {
                Text(value).font(.system(size: 15)).foregroundStyle(SettingsTheme.textSecondary)
            }
        }
        .padding(.horizontal, SettingsTheme.sideInset)
        .padding(.vertical, 12)
        .frame(minHeight: SettingsTheme.rowMinHeight)
        .contentShape(Rectangle())
        .contextMenu {
            Button("Copy") {
                UIPasteboard.general.string =
                    SettingsValues.copyText(row, store: store, user: authStore.user) ?? value
            }
        }
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Custom rows (A3.3)

struct SettingsCustomRow: View {
    let row: SettingsRow
    var from = "page"

    var body: some View {
        switch row.component {
        case "profile_card": ProfileCardRow()
        case "checkup_card": CheckupCardRow()
        case "study_status": StudyStatusRow()
        case "study_schedule": StudyScheduleRow()
        default: EmptyView()
        }
    }
}

/// A3.3: avatar 52, the name with its seal and plan badge, `@handle` under
/// it, a chevron. Opens the Account page.
struct ProfileCardRow: View {
    @Environment(\.authStore) private var authStore

    var body: some View {
        NavigationLink(value: SettingsRoute.page("account")) {
            HStack(spacing: 12) {
                UserAvatar(name: authStore.user?.name ?? "", imageURL: authStore.user?.avatar, size: 52)
                VStack(alignment: .leading, spacing: 2) {
                    NameWithBadges(
                        text: authStore.user?.name ?? "",
                        isVerified: authStore.user?.isVerified ?? false,
                        plan: authStore.user?.subscriptionTier ?? .free,
                        nameFont: .system(17, .semibold),
                        color: SettingsTheme.textPrimary,
                        userType: authStore.user?.type ?? .individual
                    )
                    Text("@\(authStore.user?.username ?? "")")
                        .font(.system(size: 14))
                        .foregroundStyle(SettingsTheme.textSecondary)
                }
                Spacer(minLength: 8)
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(SettingsTheme.textSecondary)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, SettingsTheme.sideInset)
            .frame(minHeight: 76)
            .contentShape(Rectangle())
            .accessibilityElement(children: .combine)
        }
        .buttonStyle(SettingsPressStyle())
    }
}

/// A3.3. Dismissing hides the card; the Safety and support row stays.
struct CheckupCardRow: View {
    @Environment(SettingsStore.self) private var store
    @State private var showCheckup = false

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            ZStack {
                Circle().fill(SettingsTheme.accentWash).frame(width: 36, height: 36)
                Image(systemName: "checkmark.shield")
                    .font(.system(size: 17))
                    .foregroundStyle(SettingsTheme.accent)
            }
            .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 8) {
                Text("Privacy Checkup")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(SettingsTheme.textPrimary)
                Text("Choose who sees your drops, who can message you and how people find you. About 2 minutes.")
                    .font(.system(size: 14))
                    .foregroundStyle(SettingsTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
                Button {
                    SettingsTracking.checkupStarted(from: "card")
                    showCheckup = true
                } label: {
                    Text("Start")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 18)
                        .frame(height: 32)
                        .background(SettingsTheme.accent)
                        .clipShape(Capsule())
                }
                .buttonStyle(.plain)
            }

            Spacer(minLength: 0)

            Button {
                SettingsTracking.checkupCardDismissed()
                Task { await store.set("checkup.card_dismissed", .bool(true), from: "page") }
            } label: {
                Image(systemName: "xmark")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(SettingsTheme.textSecondary)
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Dismiss Privacy Checkup")
        }
        .padding(.leading, SettingsTheme.sideInset)
        .padding(.vertical, 14)
        .fullScreenCover(isPresented: $showCheckup) {
            CheckupFlow().environment(store)
        }
    }
}


/// The four existing flows that are sheets today and stay sheets (A6.1).
enum SettingsPresentedScreen: String, Identifiable {
    case phone, changePassword, deactivate, delete

    var id: String { rawValue }

    init?(to: String) {
        switch to {
        case "screen:phone": self = .phone
        case "screen:change_password": self = .changePassword
        case "screen:deactivate": self = .deactivate
        case "screen:delete": self = .delete
        default: return nil
        }
    }
}
