import UIKit
import UserNotifications

final class AppDelegate: NSObject, UIApplicationDelegate {

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func application(
        _ application: UIApplication,
        didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
    ) {
        let tokenHex = deviceToken.map { String(format: "%02x", $0) }.joined()
        Task { @MainActor in
            NotificationCenter.default.post(
                name: .lokipsAPNsTokenReceived,
                object: nil,
                userInfo: ["token": tokenHex]
            )
        }
    }

    /// iOS woke the app because background uploads finished (B2). The
    /// completion handler is called once `MessageUploadSession` says it has
    /// delivered everything.
    func application(
        _ application: UIApplication,
        handleEventsForBackgroundURLSession identifier: String,
        completionHandler: @escaping () -> Void
    ) {
        guard identifier == MessageUploadSession.backgroundIdentifier else {
            completionHandler()
            return
        }
        MessageUploadSession.backgroundCompletionHandler = .init(completionHandler)
        // Touching the session is what makes URLSession reconnect to it and
        // start delivering the finished tasks.
        _ = MessageUploadSession.background
    }

    func application(
        _ application: UIApplication,
        didFailToRegisterForRemoteNotificationsWithError error: Error
    ) {
        #if DEBUG
        print("[AppDelegate] APNs registration failed: \(error.localizedDescription)")
        #endif
    }
}

extension AppDelegate: UNUserNotificationCenterDelegate {

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler:
            @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        if let payload = LokipsPushPayload(userInfo: notification.request.content.userInfo) {
            // @MainActor keeps this queued behind main-actor work already
            // scheduled (the scene-phase session start), as before these
            // methods became nonisolated.
            Task { @MainActor in await Analytics.shared.track(.notificationReceived, ["type": .string(payload.type.rawValue)]) }
            // An open chat fetches the new message straight away (Blank 70).
            if payload.type == .message, let conversationId = payload.conversationId {
                Task { @MainActor in
                    NotificationCenter.default.post(
                        name: .lokipsMessagePushReceived, object: nil,
                        userInfo: ["conversationId": conversationId]
                    )
                }
            }
        }
        completionHandler([.banner, .list, .sound, .badge])
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let userInfo = response.notification.request.content.userInfo
        if let payload = LokipsPushPayload(userInfo: userInfo) {
            // Queued on the main actor so it lands after the session that
            // AnalyticsLaunch.note(.notif) below starts.
            Task { @MainActor in await Analytics.shared.track(.notificationOpened, ["type": .string(payload.type.rawValue)]) }
            AnalyticsLaunch.note(.notif)
            NotificationCenter.default.post(
                name: .lokipsPushTapped,
                object: nil,
                userInfo: ["payload": payload]
            )
        }
        completionHandler()
    }
}

struct LokipsPushPayload {
    let type: NotificationType
    let postId: String?
    let conversationId: String?
    let actorId: String?
    /// Where a tap lands, for a push about a screen: `refer/joining`.
    let route: String?

    init?(userInfo: [AnyHashable: Any]) {
        guard
            let typeRaw = userInfo["type"] as? String,
            let type = NotificationType(rawValue: typeRaw)
        else { return nil }
        self.type = type
        self.postId = userInfo["postId"] as? String
        self.conversationId = userInfo["conversationId"] as? String
        self.actorId = userInfo["actorId"] as? String
        self.route = userInfo["route"] as? String
    }
}

extension Notification.Name {
    static let lokipsAPNsTokenReceived = Notification.Name("LokipsAPNsTokenReceived")
    static let lokipsPushTapped = Notification.Name("LokipsPushTapped")
    /// A message push arrived while the app was in the foreground.
    static let lokipsMessagePushReceived = Notification.Name("LokipsMessagePushReceived")
}
