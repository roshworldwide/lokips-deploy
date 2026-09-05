import UIKit
import UserNotifications

/// Handles two things SwiftUI can't yet do natively:
///   1. APNs device-token receipt (forwards to `PushTokenStore`).
///   2. Deep link / push payload routing (forwards via NotificationCenter so
///      whichever view is on screen can react).
final class AppDelegate: NSObject, UIApplicationDelegate {

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    // MARK: - APNs registration

    func application(
        _ application: UIApplication,
        didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
    ) {
        let tokenHex = deviceToken.map { String(format: "%02x", $0) }.joined()
        Task { @MainActor in
            // PushTokenStore picks this up and registers with the backend.
            NotificationCenter.default.post(
                name: .lokipsAPNsTokenReceived,
                object: nil,
                userInfo: ["token": tokenHex]
            )
        }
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

// MARK: - Notification handling (foreground + tap)

extension AppDelegate: UNUserNotificationCenterDelegate {

    /// Foreground: show banner + sound. Without this method, foreground
    /// pushes are silent on iOS.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler:
            @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        // Foreground delivery. A push arriving while the app is backgrounded
        // is never handed to the process at all, so notification_received
        // undercounts by design on iOS — the tap event is the reliable one.
        if let payload = LokipsPushPayload(userInfo: notification.request.content.userInfo) {
            Task { await Analytics.shared.track(.notificationReceived, ["type": .string(payload.type.rawValue)]) }
        }
        completionHandler([.banner, .list, .sound, .badge])
    }

    /// User tapped a notification. Decode the payload and broadcast a deep-link
    /// event so the right View can route.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let userInfo = response.notification.request.content.userInfo
        if let payload = LokipsPushPayload(userInfo: userInfo) {
            Task { await Analytics.shared.track(.notificationOpened, ["type": .string(payload.type.rawValue)]) }
            // Funnel D is notification_received -> notification_opened ->
            // session_started, so the session that follows must report `notif`
            // rather than `cold`.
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

// MARK: - Push payload

/// Decoded from the APNs `aps.custom` object the backend sends. Used by views
/// to route after a push tap.
struct LokipsPushPayload {
    let type: NotificationType
    let postId: String?
    let conversationId: String?
    let actorId: String?

    init?(userInfo: [AnyHashable: Any]) {
        guard
            let typeRaw = userInfo["type"] as? String,
            let type = NotificationType(rawValue: typeRaw)
        else { return nil }
        self.type = type
        self.postId = userInfo["postId"] as? String
        self.conversationId = userInfo["conversationId"] as? String
        self.actorId = userInfo["actorId"] as? String
    }
}

// MARK: - Notification names

extension Notification.Name {
    /// Posted when APNs hands us a device token. PushTokenStore listens.
    static let lokipsAPNsTokenReceived = Notification.Name("LokipsAPNsTokenReceived")
    /// Posted when the user taps a notification. Active view routes.
    static let lokipsPushTapped = Notification.Name("LokipsPushTapped")
}
