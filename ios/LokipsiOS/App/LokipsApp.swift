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
                    // Wire the account-switch reset FIRST, before any auth
                    // activity: AuthStore calls this hook SYNCHRONOUSLY before
                    // publishing a different account's `.signedIn`, so the
                    // wipe always beats the remounted views' first fetch.
                    // (The old post-publish reset in handleAuthChange raced
                    // the new feed's refresh — its generation bump landed
                    // AFTER the refresh started and the good response was
                    // discarded: "No posts yet" on every switch, issue 2.)
                    // Clearing `activeUserId` records that the wipe already
                    // ran, keeping handleAuthChange's reset a pure backstop.
                    authStore.onAccountScopedReset = {
                        resetAccountScopedState()
                        activeUserId = nil
                    }
                    // App-lifetime StoreKit 2 transaction listener — renewals,
                    // Ask-to-Buy approvals, and redemptions that didn't finish
                    // in a previous session (Apple requires it to start early
                    // in the app's lifecycle).
                    subscriptionStore.startTransactionListener()
                    // Single bootstrap on cold launch.
                    await Analytics.shared.restore()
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
        // Any move off .signedIn swaps the root out for Login/Signup. Stop
        // inline video FIRST: the feed's own onDisappear is not guaranteed to
        // land before the swap, which left a clip audible under the auth
        // screens (client 2026-08-21).
        if case .signedIn = phase {} else {
            NotificationCenter.default.post(name: .lokipsStopVideos, object: nil)
        }
        switch phase {
        case .signedIn(let user):
            // BACKSTOP only. The account-scoped wipe normally already ran
            // SYNCHRONOUSLY inside AuthStore, before this phase published
            // (onAccountScopedReset — which also nils activeUserId, so this
            // branch sees nil and skips). Running the reset here, AFTER the
            // phase flip, is too late as a primary mechanism: the fresh view
            // tree's first refresh is already in flight and the late
            // generation bump discards its response (issue 2). It stays as
            // defense in depth: if some future path publishes a different
            // account without the hook, wipe now rather than leak User A's
            // data into User B's session. Same-id transitions (profile edits
            // republish `.signedIn`) must NOT reset. Sign-in after a clean
            // sign-out has `activeUserId == nil` — the stores were already
            // wiped by the `.signedOut` branch below.
            if let previous = activeUserId, previous != user.id {
                resetAccountScopedState()
            }
            activeUserId = user.id
            await Analytics.shared.identify(
                userId: user.id,
                accountType: user.type.rawValue,
                // The spec's plan vocabulary is basic/portfolio/bureaucrat;
                // the model calls the free tier `free`.
                plan: user.subscriptionTier == .free ? "basic" : user.subscriptionTier.rawValue,
                isInternal: AnalyticsIdentity.isInternal(email: user.email, username: user.username)
            )
            notificationStore.start()
            inboxStore.start()
            await notificationStore.refresh()
            await inboxStore.refresh()
            await pushTokenStore.requestAuthorizationIfNeeded()
            await pushTokenStore.resyncIfPossible()
        case .signedOut:
            activeUserId = nil
            await Analytics.shared.endSession()
            await Analytics.shared.identify(userId: nil, accountType: nil, plan: nil, isInternal: false)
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
            await Analytics.shared.startSession(source: AnalyticsLaunch.consumeSource())
            if case .signedIn = authStore.phase {
                notificationStore.start()
                inboxStore.start()
                await notificationStore.refresh()
                await inboxStore.refresh()
            }
        case .background:
            // endSession flushes; a backgrounded app will not run the 5s timer.
            // Only `.background` — `.inactive` is transient (app switcher,
            // control centre) and ending there splits one visit into many.
            await Analytics.shared.endSession()
            notificationStore.stop()
            inboxStore.stop()
        case .inactive:
            notificationStore.stop()
            inboxStore.stop()
        @unknown default:
            break
        }
    }
}
