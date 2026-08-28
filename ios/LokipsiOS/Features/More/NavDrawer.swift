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
    /// Which auth screen the add-account cover opens on — the two rows are
    /// distinct destinations on both references (Android `addAccountMode`,
    /// web `/auth?action=login|signup`), not one shared landing.
    @State private var addAccountMode: AddAccountMode?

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
            (GemIcon.sentinel,           "Executive Room",    .more(.premium)),
            ("wrench.and.screwdriver",   "Services",          .more(.services)),
        ]
    }

    // The web "More" submenu (LogoDropdownMenu.tsx / Android `NavDrawer.MoreRow`),
    // icons included — Android renders each entry with a leading Icon.
    private var moreItems: [(icon: String, label: String, action: DrawerAction)] {
        [
            ("person.3",            "Clubs",       .more(.clubs)),
            ("megaphone",           "Ads Office",  .more(.ads)),
            // ("lightbulb", "Innovation", .more(.innovation)), // temporarily hidden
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
                        row(icon: item.icon, label: item.label) { onNavigate(item.action) }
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
                    UserAvatar(name: authStore.user?.name ?? "User", imageURL: authStore.user?.avatar, size: 48)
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
                                    Text(acct.name).font(LokipsFont.sans(14, .medium)).foregroundStyle(.lokipsInk).lineLimit(1)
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

    // MARK: - Rows

    private func row(icon: String, label: String, labelSize: CGFloat = 20, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 16) {
                // `GemIcon.sentinel` is the one glyph with no SF Symbol
                // equivalent — see GemIcon.swift.
                Group {
                    if icon == GemIcon.sentinel {
                        GemIcon(size: 22)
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
            // SwiftUI Menu renders Label icons trailing on iOS (Android puts
            // them leading) — that placement is system-controlled.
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

/// Which auth screen the add-account cover opens on.
enum AddAccountMode: Identifiable {
    case login, signup
    var id: Self { self }
}

/// Presents the auth flow to add/switch into another account. Dismisses once a
/// different account becomes active (the new session is auto-saved to
/// `MultiAccountStore` on sign-in/up).
///
/// Goes STRAIGHT to Login or Signup — neither reference shows the marketing
/// landing during add-account (Android `MainScaffold` branches
/// `SignupScreen` / `LoginScreen`; web navigates to `/auth?action=…`). Both
/// screens carry their own toolbar ✕, so the cover adds no close overlay.
private struct AddAccountCover: View {
    let initialMode: AddAccountMode

    @Environment(\.authStore) private var authStore
    @Environment(\.dismiss) private var dismiss
    @State private var startUserId: String?
    /// Swapped in place by Login's "Sign up" footer, mirroring Android's
    /// `onSignUp = { addAccountMode = "signup" }`.
    @State private var mode: AddAccountMode?

    var body: some View {
        NavigationStack {
            switch mode ?? initialMode {
            case .login:  LoginView(onSignUp: { mode = .signup })
            case .signup: SignupView()
            }
        }
        // A cover is its own presentation layer, so the root ToastHost never
        // paints over it — mount one here too.
        .overlay(alignment: .top) { ToastHost() }
        .onAppear { startUserId = authStore.user?.id }
        .onChange(of: authStore.user?.id) { _, newId in
            if newId != startUserId { dismiss() }
        }
    }
}
