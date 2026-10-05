import SwiftUI

@main
struct LokipsApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate

    @State private var authStore = AuthStore()
    @State private var feedStore = FeedStore()
    @State private var notificationStore = NotificationStore()
    @State private var inboxStore = InboxStore()
    @State private var pushTokenStore = PushTokenStore()
    @State private var subscriptionStore = SubscriptionStore()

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
                    // Listening before the first "open this video" is posted: a
                    // `shared` first touched by VideosView missed that one.
                    _ = VideosLaunch.shared
                    authStore.onAccountScopedReset = {
                        resetAccountScopedState()
                        activeUserId = nil
                    }
                    subscriptionStore.startTransactionListener()
                    await Analytics.shared.restore()
                    await authStore.bootstrap()
                }
                .onChange(of: authStore.phase) { _, newPhase in
                    Task { await handleAuthChange(newPhase) }
                }
                .onChange(of: scenePhase) { _, newPhase in
                    // Here rather than in the feed: it hears the phases even
                    // while the feed is under a pushed page or another tab.
                    feedStore.scenePhaseChanged(to: newPhase)
                    Task { await handleScenePhase(newPhase) }
                }
                .onPreferenceChange(LightOnlyScreenKey.self) { lightOnlyScreen = $0 }
                .preferredColorScheme(lightOnlyScreen ? .light : themeScheme)
        }
    }

    // A light-only screen is showing (MainTabView's Opinions screens).
    @State private var lightOnlyScreen = false

    @AppStorage("lokips_theme") private var theme = "light"
    private var themeScheme: ColorScheme? {
        switch theme { case "dark": return .dark; case "system": return nil; default: return .light }
    }

    @MainActor
    private func handleAuthChange(_ phase: AuthStore.Phase) async {
        if case .signedIn = phase {} else {
            NotificationCenter.default.post(name: .lokipsStopVideos, object: nil)
        }
        switch phase {
        case .signedIn(let user):
            if let previous = activeUserId, previous != user.id {
                resetAccountScopedState()
            }
            activeUserId = user.id
            await Analytics.shared.identify(
                userId: user.id,
                accountType: user.type.rawValue,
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
            break
        }
    }

    @MainActor
    private func resetAccountScopedState() {
        feedStore.reset()
        notificationStore.reset()
        inboxStore.reset()
        ProfileCache.removeAll()
        SearchSessionCache.removeAll()
        SendPostPresenter.shared.reset()
        ToolSearchSessionCache.shared.removeAll()
    }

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
