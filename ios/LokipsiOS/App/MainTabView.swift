import SwiftUI

/// Five-tab root for signed-in users.
/// P1 placeholder — most tabs render `ComingSoonView` until each module lands.
/// The signed-in plumbing (auth store, sign-out) is wired here so the
/// Foundation phase compiles and runs end-to-end.
struct MainTabView: View {
    @Environment(\.authStore) private var authStore
    @State private var selection: Tab = .social

    enum Tab: Hashable { case social, search, compose, notifications, profile }

    var body: some View {
        TabView(selection: $selection) {
            NavigationStack {
                ComingSoonView(title: "Feed", phase: "P2")
                    .toolbar { signOutButton }
            }
            .tabItem { Label("Social", systemImage: "house.fill") }
            .tag(Tab.social)

            NavigationStack {
                ComingSoonView(title: "Search", phase: "P3")
            }
            .tabItem { Label("Search", systemImage: "magnifyingglass") }
            .tag(Tab.search)

            // Compose is a sheet, not a tab destination. We intercept the
            // tap in `onChange(of:)` and present the sheet.
            Color.clear
                .tabItem { Label("Compose", systemImage: "plus.app.fill") }
                .tag(Tab.compose)

            NavigationStack {
                ComingSoonView(title: "Notifications", phase: "P3")
            }
            .tabItem { Label("Activity", systemImage: "bell.fill") }
            .tag(Tab.notifications)

            NavigationStack {
                ComingSoonView(title: "Profile", phase: "P2")
                    .toolbar { signOutButton }
            }
            .tabItem { Label("Profile", systemImage: "person.fill") }
            .tag(Tab.profile)
        }
        .onChange(of: selection) { _, newValue in
            if newValue == .compose {
                // Reset to Social and present compose (wired in P2).
                selection = .social
            }
        }
    }

    @ToolbarContentBuilder
    private var signOutButton: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            Button("Sign Out") {
                Task { await authStore.signOut() }
            }
        }
    }
}

/// Placeholder used by tabs that don't have a real screen yet.
/// Will be deleted once every tab has its own implementation.
struct ComingSoonView: View {
    let title: String
    let phase: String

    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: "hammer.fill")
                .font(.system(size: 48))
                .foregroundStyle(.secondary)
            Text(title)
                .font(.title2.bold())
            Text("Coming in \(phase)")
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .navigationTitle(title)
    }
}

#Preview {
    MainTabView()
        .environment(\.authStore, AuthStore())
}
