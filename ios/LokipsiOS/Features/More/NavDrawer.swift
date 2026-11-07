import SwiftUI

enum DrawerAction: Equatable {
    case section(MainTabView.Tab)
    case more(MoreRoute)
    case comingSoon(String)
    /// Leaves the app for the sister site, in a Safari sheet. The only row
    /// that doesn't push a screen.
    case developerConsult
    /// Refer & User Fest. Pushed on Social's stack, as the `.more` rows are.
    case refer
}

struct NavDrawer: View {
    @Environment(\.authStore) private var authStore

    var onNavigate: (DrawerAction) -> Void
    var onClose: () -> Void

    @State private var showAccountMenu = false
    @State private var addAccountMode: AddAccountMode?

    private var bottomSafeInset: CGFloat {
        (UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows)
            .first(where: \.isKeyWindow)?.safeAreaInsets.bottom) ?? 0
    }

    private var items: [(icon: String, label: String, action: DrawerAction)] {
        var rows: [(icon: String, label: String, action: DrawerAction)] = [
            ("person.2",                 "Social",            .section(.social)),
            ("asset:NavVideos",          "Clips",             .more(.videos)),
            ("globe",                    "Web Network",       .more(.tools)),
            ("asset:NavMessages",        "Messages",          .section(.messages)),
            ("person",                   "Profile",           .section(.profile)),
            ("bookmark",                 "Saved",             .more(.saved)),
            ("bell",                     "Notifications",     .section(.activity)),
            (GemIcon.sentinel,           "Executive Room",    .more(.premium)),
            // Developer Consult replaced Services here on 2026-10-25. It is
            // the only row that leaves the app, which is what the arrow
            // says — see `docs/developer-consult-menu.md`.
            ("asset:DeveloperConsult",   "Developer Consult", .developerConsult),
        ]
        // Directly above More, where the boss asked for it: `moreRow` is drawn
        // right after `items`, so last here is that spot. See `docs/refer-ios.md`.
        if ReferFeatureFlags.isOn {
            rows.append(("asset:ReferUserFest", "Refer & User Fest", .refer))
        }
        return rows
    }

    /// The menu's labels, in order — read by `DeveloperConsultMenuTests` so
    /// a row can't be added, removed or reordered unnoticed.
    var menuLabelsForTest: [String] { items.map(\.label) }

    private var moreItems: [(icon: String, label: String, action: DrawerAction)] {
        [
            ("megaphone",           "Ads Office",  .more(.ads)),
            ("chart.bar",           "Dashboard",   .more(.analyticsPro)),
            ("indianrupeesign.square", "Revenue",  .more(.revenueAnalytics)),
            ("questionmark.circle", "Help Centre", .more(.helpCentre)),
        ]
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            header
            profileSection
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(items, id: \.label) { item in
                        row(icon: item.icon, label: item.label,
                            opensWeb: item.action == .developerConsult) {
                            onNavigate(item.action)
                        }
                    }
                    moreRow
                }
                .padding(.vertical, 8)
            }
            Divider().overlay(Color.lokipsBorder)
            row(icon: "gearshape", label: "Settings & Privacy", labelSize: 16) {
                onNavigate(.more(.settings()))
            }
            Divider().overlay(Color.lokipsBorder)
            Button {
                Task { await authStore.signOut() }
                onClose()
            } label: {
                HStack(spacing: 12) {
                    Image(systemName: "rectangle.portrait.and.arrow.right")
                        .font(.system(size: 22))
                        .foregroundStyle(.lokipsError)
                    Text("Log out @\(authStore.user?.username ?? "")")
                        .font(LokipsFont.sans(14, .medium))
                        .foregroundStyle(.lokipsError)
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.bottom, bottomSafeInset)
        }
        .background(Color.lokipsBackground)
    }

    private var header: some View {
        HStack {
            Image("LokipsLogo").resizable().scaledToFill()
                .frame(width: 32, height: 32).clipShape(Circle())
            Spacer()
            Button(action: onClose) {
                Image(systemName: "xmark").font(.system(size: 18)).foregroundStyle(.lokipsInk)
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 12)
        .overlay(alignment: .bottom) { Divider().overlay(Color.lokipsBorder) }
    }

    private var profileSection: some View {
        VStack(spacing: 0) {
            HStack(spacing: 12) {
                Button { onNavigate(.section(.profile)) } label: {
                    UserAvatar(name: authStore.user?.name ?? "User", imageURL: authStore.user?.avatar, size: 48)
                }
                .buttonStyle(.plain)
                VStack(alignment: .leading, spacing: 1) {
                    NameWithBadges(text: authStore.user?.name ?? "User",
                                   isVerified: authStore.user?.isVerified ?? false,
                                   plan: authStore.user?.subscriptionTier ?? .free,
                                   nameFont: .lokips(16, .semibold),
                                   userType: authStore.user?.type ?? .individual)
                    Text("@\(authStore.user?.username ?? "")")
                        .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted).lineLimit(1)
                }
                Spacer()
                Button { withAnimation(.snappy(duration: 0.2)) { showAccountMenu.toggle() } } label: {
                    Image(systemName: "ellipsis").font(.system(size: 16)).foregroundStyle(.lokipsInk)
                }
                .accessibilityLabel("Account options")
            }
            .padding(16)

            if showAccountMenu {
                VStack(alignment: .leading, spacing: 4) {
                    ForEach(otherAccounts) { acct in
                        Button {
                            Task { await authStore.switchAccount(to: acct.id) }
                            onClose()
                        } label: {
                            HStack(spacing: 12) {
                                UserAvatar(name: acct.name, imageURL: acct.avatar, size: 32)
                                VStack(alignment: .leading, spacing: 0) {
                                    NameWithBadges(text: acct.name,
                                                   isVerified: acct.verified,
                                                   plan: acct.tier,
                                                   nameFont: .lokips(14, .medium))
                                    Text("@\(acct.username)").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted).lineLimit(1)
                                }
                                Spacer()
                            }
                        }
                        .buttonStyle(.plain)
                    }
                    accountButton(icon: "plus", "Add an existing account") { addAccountMode = .login }
                    accountButton(icon: "person.2", "Create a new account") { addAccountMode = .signup }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 12)
            }
        }
        .overlay(alignment: .bottom) { Divider().overlay(Color.lokipsBorder) }
        .fullScreenCover(item: $addAccountMode) { mode in
            AddAccountCover(initialMode: mode)
        }
    }

    private var otherAccounts: [SavedAccount] {
        MultiAccountStore.accounts.filter { $0.id != authStore.user?.id }
    }

    private func accountButton(icon: String, _ label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: icon)
                    .font(.system(size: 15)).foregroundStyle(.lokipsInk)
                    .frame(width: 32, height: 32)
                    .background(Color.lokipsHover).clipShape(Circle())
                Text(label).font(LokipsFont.sans(14, .medium)).foregroundStyle(.lokipsInk)
                Spacer()
            }
        }
        .buttonStyle(.plain)
    }

    private func row(icon: String, label: String, labelSize: CGFloat = 20,
                     opensWeb: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 16) {
                Group {
                    if icon == GemIcon.sentinel {
                        GemIcon(size: 22)
                    } else if icon.hasPrefix("asset:") {
                        // An asset-catalog icon: Clips and Messages use the lower
                        // nav bar's, so both show the same play circle / envelope.
                        Image(String(icon.dropFirst("asset:".count)))
                            .renderingMode(.template)
                            .resizable()
                            .frame(width: 24, height: 24)
                            .foregroundStyle(.lokipsInk)
                    } else {
                        Image(systemName: icon)
                            .font(.system(size: 22))
                            .foregroundStyle(.lokipsInk)
                    }
                }
                .frame(width: 26, alignment: .center)
                Text(label)
                    .font(LokipsFont.sans(labelSize, .medium))
                    .foregroundStyle(.lokipsInk)
                Spacer()
                if opensWeb {
                    Image(systemName: "arrow.up.right")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(.lokipsMuted)
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityHint(opensWeb ? "Opens developerhelp.lokips.com" : "")
    }

    private var moreRow: some View {
        Menu {
            ForEach(moreItems, id: \.label) { sub in
                Button { onNavigate(sub.action) } label: { Label(sub.label, systemImage: sub.icon) }
            }
        } label: {
            HStack(spacing: 16) {
                Image(systemName: "ellipsis")
                    .font(.system(size: 22))
                    .foregroundStyle(.lokipsInk)
                    .frame(width: 26, alignment: .center)
                Text("More")
                    .font(LokipsFont.sans(20, .medium))
                    .foregroundStyle(.lokipsInk)
                Spacer()
                Image(systemName: "chevron.up.chevron.down")
                    .font(.system(size: 12))
                    .foregroundStyle(.lokipsMuted)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .contentShape(Rectangle())
        }
    }
}

enum AddAccountMode: Identifiable {
    case login, signup
    var id: Self { self }
}

private struct AddAccountCover: View {
    let initialMode: AddAccountMode

    @Environment(\.authStore) private var authStore
    @Environment(\.dismiss) private var dismiss
    @State private var startUserId: String?
    @State private var mode: AddAccountMode?

    var body: some View {
        NavigationStack {
            switch mode ?? initialMode {
            case .login:  LoginView(onSignUp: { mode = .signup })
            case .signup: SignupView()
            }
        }
        .overlay(alignment: .top) { ToastHost() }
        .onAppear { startUserId = authStore.user?.id }
        .onChange(of: authStore.user?.id) { _, newId in
            // Only another account closes the cover. While a signup waits for
            // its email code `user` reads nil (SignupView holds the auth flow
            // and parks the pending phase), and the code step is in here.
            guard let newId else { return }
            if newId != startUserId { dismiss() }
        }
    }
}
