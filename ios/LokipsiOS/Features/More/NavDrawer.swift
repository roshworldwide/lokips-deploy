import SwiftUI

/// What a drawer row does when tapped.
enum DrawerAction: Equatable {
    case section(MainTabView.Tab)   // switch the (hidden) tab selection
    case more(MoreRoute)            // push onto the profile stack (reuses MoreRoute routing)
    case comingSoon(String)         // destinations with no iOS screen yet (Videos, Services)
}

/// Left navigation drawer — a native rendering of the web `LogoDropdownMenu`
/// (`src/components/LogoDropdownMenu.tsx`): logo + close header, a profile
/// section with an account menu, the 12 nav items in web order (icon + text-xl
/// label) with a "More" submenu, Settings & Privacy, and Logout.
struct NavDrawer: View {
    @Environment(\.authStore) private var authStore

    var onNavigate: (DrawerAction) -> Void
    var onClose: () -> Void

    @State private var showAccountMenu = false
    @State private var showAddAccount = false

    /// Home-indicator inset (the drawer ignores the bottom safe area, so we add
    /// it back to the last row). 0 on devices without a home indicator.
    private var bottomSafeInset: CGFloat {
        (UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows)
            .first(where: \.isKeyWindow)?.safeAreaInsets.bottom) ?? 0
    }

    // Web order (navigationConfig.ts), lucide → SF Symbols.
    private var items: [(icon: String, label: String, action: DrawerAction)] {
        [
            ("person.2",                 "Social",            .section(.social)),
            ("play.rectangle",           "Videos",            .more(.videos)),
            ("globe",                    "Web Network",       .more(.tools)),
            ("bubble.left",              "Messages",          .section(.messages)),
            ("person",                   "Profile",           .section(.profile)),
            ("bookmark",                 "Saved",             .more(.saved)),
            ("bell",                     "Notifications",     .section(.activity)),
            ("briefcase",                "Work",              .more(.jobs)),
            ("wallet.pass",              "Executive Room",    .more(.premium)),
            ("wrench.and.screwdriver",   "Services",          .more(.services)),
        ]
    }

    // The web "More" submenu (LogoDropdownMenu.tsx / Android `NavDrawer.MoreRow`).
    private var moreItems: [(label: String, action: DrawerAction)] {
        [
            ("Clubs",       .more(.clubs)),
            ("Ads Office",  .more(.ads)),
            // ("Innovation",  .more(.innovation)), // temporarily hidden
            ("Dashboard",   .more(.analyticsPro)),
            ("Revenue",     .more(.revenueAnalytics)),
            ("Help Centre", .more(.helpCentre)),
        ]
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            header
            profileSection
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(items, id: \.label) { item in
                        row(icon: item.icon, label: item.label) { onNavigate(item.action) }
                    }
                    moreRow
                }
                .padding(.vertical, 8)
            }
            Divider().overlay(Color.lokipsBorder)
            row(icon: "gearshape", label: "Settings & Privacy", labelSize: 16) {
                onNavigate(.more(.settings))
            }
            Divider().overlay(Color.lokipsBorder)
            Button {
                Task { await authStore.signOut() }
                onClose()
            } label: {
                Text("Log out @\(authStore.user?.username ?? "")")
                    .font(LokipsFont.sans(15, .medium))
                    .foregroundStyle(.lokipsError)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 14)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            // The drawer ignores the bottom safe area so its background fills the
            // screen — pad the last row up so it clears the home indicator.
            .padding(.bottom, bottomSafeInset)
        }
        .background(Color.lokipsBackground)
    }

    // MARK: - Header (logo + close)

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

    // MARK: - Profile section

    private var profileSection: some View {
        VStack(spacing: 0) {
            HStack(spacing: 12) {
                Button { onNavigate(.section(.profile)) } label: {
                    UserAvatar(name: authStore.user?.name ?? "User", imageURL: authStore.user?.avatar, size: 44)
                }
                .buttonStyle(.plain)
                VStack(alignment: .leading, spacing: 1) {
                    Text(authStore.user?.name ?? "User")
                        .font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                    Text("@\(authStore.user?.username ?? "")")
                        .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted).lineLimit(1)
                }
                Spacer()
                Button { withAnimation(.snappy(duration: 0.2)) { showAccountMenu.toggle() } } label: {
                    Image(systemName: "ellipsis").font(.system(size: 16)).foregroundStyle(.lokipsMuted)
                }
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
                                    Text(acct.name).font(LokipsFont.sans(14, .medium)).foregroundStyle(.lokipsInk).lineLimit(1)
                                    Text("@\(acct.username)").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted).lineLimit(1)
                                }
                                Spacer()
                            }
                        }
                        .buttonStyle(.plain)
                    }
                    accountButton(icon: "plus", "Add an existing account") { showAddAccount = true }
                    accountButton(icon: "person.badge.plus", "Create a new account") { showAddAccount = true }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 12)
            }
        }
        .overlay(alignment: .bottom) { Divider().overlay(Color.lokipsBorder) }
        .fullScreenCover(isPresented: $showAddAccount) {
            AddAccountCover()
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

    // MARK: - Rows

    private func row(icon: String, label: String, labelSize: CGFloat = 20, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 16) {
                Image(systemName: icon)
                    .font(.system(size: 22))
                    .foregroundStyle(.lokipsInk)
                    .frame(width: 26, alignment: .center)
                Text(label)
                    .font(LokipsFont.sans(labelSize, .medium))
                    .foregroundStyle(.lokipsInk)
                Spacer()
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    /// "More" opens a popup menu (not an inline expand the user must scroll past).
    private var moreRow: some View {
        Menu {
            ForEach(moreItems, id: \.label) { sub in
                Button { onNavigate(sub.action) } label: { Text(sub.label) }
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

/// Presents the auth flow to add/switch into another account. Dismisses once a
/// different account becomes active (the new session is auto-saved to
/// `MultiAccountStore` on sign-in/up).
private struct AddAccountCover: View {
    @Environment(\.authStore) private var authStore
    @Environment(\.dismiss) private var dismiss
    @State private var startUserId: String?

    var body: some View {
        AuthLandingView()
            .overlay(alignment: .topTrailing) {
                Button { dismiss() } label: {
                    Image(systemName: "xmark.circle.fill")
                        .font(.system(size: 26)).foregroundStyle(.lokipsMuted)
                        .padding(16)
                }
            }
            .onAppear { startUserId = authStore.user?.id }
            .onChange(of: authStore.user?.id) { _, newId in
                if newId != startUserId { dismiss() }
            }
    }
}
