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

    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(\.authStore, authStore)
                .environment(\.feedStore, feedStore)
                .environment(\.notificationStore, notificationStore)
                .environment(\.inboxStore, inboxStore)
                .environment(\.pushTokenStore, pushTokenStore)
                .task {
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
    ///   - Signed in: start notification polling, request APNs permission.
    ///   - Signed out: stop polling, unregister APNs token from backend.
    @MainActor
    private func handleAuthChange(_ phase: AuthStore.Phase) async {
        switch phase {
        case .signedIn:
            notificationStore.start()
            inboxStore.start()
            await notificationStore.refresh()
            await inboxStore.refresh()
            await pushTokenStore.requestAuthorizationIfNeeded()
            await pushTokenStore.resyncIfPossible()
        case .signedOut:
            await pushTokenStore.handleSignOut()
            notificationStore.reset()
            inboxStore.reset()
        case .bootstrapping, .pendingEmailVerification:
            // Pending signup: no account exists yet — nothing to start/stop,
            // and the previous account's polling state is left as-is.
            break
        }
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
