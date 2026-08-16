import SwiftUI

/// App entry point. Owns the global stores and threads them through the
/// environment. Push notifications + URL scheme handling live in
/// `AppDelegate.swift` (registered via `@UIApplicationDelegateAdaptor`).
@main
struct LokipsApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate

    @State private var authStore = AuthStore()
    @State private var feedStore = FeedStore()
    @State private var notificationStore = NotificationStore()
    @State private var inboxStore = InboxStore()
    @State private var pushTokenStore = PushTokenStore()
    @State private var subscriptionStore = SubscriptionStore()

    /// The account the shared stores currently hold data FOR. The stores live
    /// for the app's lifetime, so when the signed-in user id changes to a
    /// DIFFERENT account (switcher, or a new sign-in layered over a pending
    /// signup) everything account-scoped must be wiped — otherwise User B
    /// lands on User A's cached feed/inbox/badges (client 2026-08-18, issue 1).
    @State private var activeUserId: String?

    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(\.authStore, authStore)
                .environment(\.feedStore, feedStore)
                .environment(\.notificationStore, notificationStore)
                .environment(\.inboxStore, inboxStore)
                .environment(\.pushTokenStore, pushTokenStore)
                .environment(\.subscriptionStore, subscriptionStore)
                .task {
                    // App-lifetime StoreKit 2 transaction listener — renewals,
                    // Ask-to-Buy approvals, and redemptions that didn't finish
                    // in a previous session (Apple requires it to start early
                    // in the app's lifecycle).
                    subscriptionStore.startTransactionListener()
                    // Single bootstrap on cold launch.
                    await authStore.bootstrap()
                }
                .onChange(of: authStore.phase) { _, newPhase in
                    Task { await handleAuthChange(newPhase) }
                }
                .onChange(of: scenePhase) { _, newPhase in
                    Task { await handleScenePhase(newPhase) }
                }
                // Theme parity with web (Settings → Appearance: Light/Dark/System,
                // default Light). System → follow the device (nil scheme).
                .preferredColorScheme(themeScheme)
        }
    }

    /// Reads the same `lokips_theme` preference the Settings picker writes.
    @AppStorage("lokips_theme") private var theme = "light"
    private var themeScheme: ColorScheme? {
        switch theme { case "dark": return .dark; case "system": return nil; default: return .light }
    }

    // MARK: - Lifecycle wiring

    /// Drives the side-effects keyed off auth state:
    ///   - Signed in: reset stores if the ACCOUNT changed, then start
    ///     notification polling, request APNs permission.
    ///   - Signed out: stop polling, wipe every account-scoped store,
    ///     unregister APNs token from backend.
    @MainActor
    private func handleAuthChange(_ phase: AuthStore.Phase) async {
        switch phase {
        case .signedIn(let user):
            // A DIFFERENT account is now active. Wipe the previous account's
            // data BEFORE starting the new account's polling/refreshes so
            // nothing stale is left for the fresh view tree (RootView remounts
            // it via `.id(user.id)`) to pick up. Same-id transitions (profile
            // edits republish `.signedIn`) must NOT reset. Sign-in after a
            // clean sign-out has `activeUserId == nil` — the stores were
            // already wiped by the `.signedOut` branch below.
            if let previous = activeUserId, previous != user.id {
                resetAccountScopedState()
            }
            activeUserId = user.id
            notificationStore.start()
            inboxStore.start()
            await notificationStore.refresh()
            await inboxStore.refresh()
            await pushTokenStore.requestAuthorizationIfNeeded()
            await pushTokenStore.resyncIfPossible()
        case .signedOut:
            activeUserId = nil
            await pushTokenStore.handleSignOut()
            resetAccountScopedState()
        case .bootstrapping, .pendingEmailVerification:
            // Mid-switch (bootstrapping) or pending signup: keep everything —
            // the previous account may come back (cancelled signup), and the
            // reset happens on whichever `.signedIn`/`.signedOut` follows.
            break
        }
    }

    /// Everything that holds data belonging to ONE signed-in account: the
    /// three shared stores plus the static session caches (profiles, search
    /// browse tabs, tool searches — all of which carry viewer-specific
    /// isLiked/isSaved/follow state).
    @MainActor
    private func resetAccountScopedState() {
        feedStore.reset()
        notificationStore.reset()
        inboxStore.reset()
        ProfileCache.removeAll()
        SearchSessionCache.removeAll()
        ToolSearchSessionCache.shared.removeAll()
    }

    /// Pause polling when the app backgrounds; resume on foreground.
    @MainActor
    private func handleScenePhase(_ phase: ScenePhase) async {
        switch phase {
        case .active:
            if case .signedIn = authStore.phase {
                notificationStore.start()
                inboxStore.start()
                await notificationStore.refresh()
                await inboxStore.refresh()
            }
        case .background, .inactive:
            notificationStore.stop()
            inboxStore.stop()
        @unknown default:
            break
        }
    }
}
