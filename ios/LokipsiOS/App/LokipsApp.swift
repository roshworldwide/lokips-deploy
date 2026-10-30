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
    /// One Drops store for the signed-in account, so the Drops tab, Messages
    /// and Profile all read the same drops and the same seen state (B2).
    @State private var dropsSession = DropsSession()

    @State private var activeUserId: String?

    @Environment(\.scenePhase) private var scenePhase

    #if DEBUG
    init() {
        // Before the first request of any kind: the update check asks the
        // App Store as soon as the app is active, ahead of the launch task.
        UITestRoutes.installIfAsked()
    }
    #endif

    var body: some Scene {
        WindowGroup {
            #if DEBUG
            // The Drops composer tour (DEBUG only): no sign-in, no network.
            if DropsComposerTourLaunch.isRequested {
                DropsComposerTour()
            } else {
                app
            }
            #else
            app
            #endif
        }
    }

    private var app: some View {
            RootView()
                .environment(\.authStore, authStore)
                .environment(\.feedStore, feedStore)
                .environment(\.notificationStore, notificationStore)
                .environment(\.inboxStore, inboxStore)
                .environment(\.pushTokenStore, pushTokenStore)
                .environment(\.subscriptionStore, subscriptionStore)
                .environment(\.dropsSession, dropsSession)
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
                    #if DEBUG
                    // Debug builds only, and only with the UI tour's launch
                    // argument: open on a stub session instead of asking a
                    // server who we are. Compiled out of Release entirely.
                    UITestStubs.installIfAsked()
                    if let stub = UITestStubs.stubUser {
                        authStore.useStubSession(stub)
                    } else {
                        await authStore.bootstrap()
                    }
                    #else
                    await authStore.bootstrap()
                    #endif
                }
                .onChange(of: authStore.phase) { oldPhase, newPhase in
                    // The same account with fresher data — a follow
                    // (`AuthStore.setFollowing`), a profile edit — is not a new
                    // session: identifying it and re-registering push again
                    // would be one more round of requests per follow tap.
                    guard !Self.isSameSession(oldPhase, newPhase) else { return }
                    Task { await handleAuthChange(newPhase) }
                }
                .onChange(of: scenePhase) { _, newPhase in
                    // Here rather than in the feed: it hears the phases even
                    // while the feed is under a pushed page or another tab.
                    feedStore.scenePhaseChanged(to: newPhase)
                    Task { await handleScenePhase(newPhase) }
                    // Every update is mandatory: ask the App Store again on the
                    // way back (at most every 10 minutes).
                    if newPhase == .active { Task { await AppUpdateGate.shared.check() } }
                }
                .task { await AppUpdateGate.shared.check() }
                .preferredColorScheme(themeScheme)
    }

    @AppStorage("lokips_theme") private var theme = "light"
    private var themeScheme: ColorScheme? {
        switch theme { case "dark": return .dark; case "system": return nil; default: return .light }
    }

    /// Signed in as the same account before and after, with nothing
    /// `handleAuthChange` reads about it changed.
    static func isSameSession(_ old: AuthStore.Phase, _ new: AuthStore.Phase) -> Bool {
        guard case .signedIn(let a) = old, case .signedIn(let b) = new else { return false }
        return a.id == b.id && a.type == b.type && a.subscriptionTier == b.subscriptionTier
            && a.email == b.email && a.username == b.username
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
            dropsSession.use(userId: user.id)
            // Only when the new Settings screen is on: touching the store
            // parses the settings schema, and a build with the flag off
            // should never pay for that.
            if SettingsFeatureFlags.isOn { SettingsStore.shared.use(accountId: user.id) }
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
            dropsSession.use(userId: nil)
            // The settings cache holds preferences only, but it is per
            // account and goes with the account (B3).
            SettingsCache.removeAll()
            if SettingsFeatureFlags.isOn { SettingsStore.shared.use(accountId: "") }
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
        ReplyComposerPresenter.shared.reset()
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
