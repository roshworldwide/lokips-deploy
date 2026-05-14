import Foundation
import SwiftUI
import UserNotifications
#if canImport(UIKit)
import UIKit
#endif

/// Manages the APNs device token lifecycle:
///   1. After sign-in, request notification authorization (once per device).
///   2. On `.lokipsAPNsTokenReceived` (from AppDelegate), POST it to the
///      backend's `/devices/register` endpoint.
///   3. On sign-out, POST `/devices/unregister` so the server stops pushing
///      to a now-unauthenticated phone.
///   4. Token rotation (re-issued by Apple) just re-fires step 2 and the
///      backend upserts via ON CONFLICT.
@Observable
@MainActor
final class PushTokenStore {
    private(set) var token: String?
    private(set) var authorizationStatus: UNAuthorizationStatus = .notDetermined
    private(set) var isRegisteringWithBackend: Bool = false
    private(set) var lastRegisterError: APIError?

    private let service: DeviceTokenService
    private let center: UNUserNotificationCenter

    init(
        service: DeviceTokenService = DeviceTokenService(),
        center: UNUserNotificationCenter = .current()
    ) {
        self.service = service
        self.center = center

        // Listen for tokens that arrive from AppDelegate.
        NotificationCenter.default.addObserver(
            forName: .lokipsAPNsTokenReceived,
            object: nil,
            queue: .main
        ) { [weak self] note in
            guard let token = note.userInfo?["token"] as? String else { return }
            Task { @MainActor in
                await self?.handleToken(token)
            }
        }
    }

    // MARK: - Public

    /// Call once after sign-in / onboarding. Asks the user for permission,
    /// then (if granted) registers the app for remote notifications. APNs
    /// then calls back into AppDelegate which posts `.lokipsAPNsTokenReceived`.
    func requestAuthorizationIfNeeded() async {
        let settings = await center.notificationSettings()
        authorizationStatus = settings.authorizationStatus

        switch settings.authorizationStatus {
        case .notDetermined:
            do {
                let granted = try await center.requestAuthorization(
                    options: [.alert, .sound, .badge]
                )
                authorizationStatus = granted ? .authorized : .denied
                if granted {
                    registerForRemoteNotifications()
                }
            } catch {
                // Treat as denied. Polling keeps badge fresh in foreground.
            }
        case .authorized, .provisional, .ephemeral:
            // Re-register on every sign-in so backend has a current token.
            registerForRemoteNotifications()
        case .denied:
            // User declined previously. Settings panel offers a way back.
            break
        @unknown default:
            break
        }
    }

    /// Send the current token to the backend (if we have one). Called after
    /// sign-in if we already had a token from a previous session.
    func resyncIfPossible() async {
        guard let token else { return }
        await register(token: token)
    }

    /// Backend unregister + clear local token cache. Call from
    /// `AuthStore.signOut()`.
    func handleSignOut() async {
        if let token {
            try? await service.unregister(apnsToken: token)
        }
        self.token = nil
    }

    // MARK: - Internals

    private func registerForRemoteNotifications() {
        #if canImport(UIKit)
        UIApplication.shared.registerForRemoteNotifications()
        #endif
    }

    private func handleToken(_ token: String) async {
        self.token = token
        await register(token: token)
    }

    private func register(token: String) async {
        isRegisteringWithBackend = true
        defer { isRegisteringWithBackend = false }
        do {
            try await service.register(apnsToken: token)
            lastRegisterError = nil
        } catch let err as APIError {
            lastRegisterError = err
        } catch {
            lastRegisterError = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
        }
    }
}

// MARK: - Environment

private struct PushTokenStoreKey: EnvironmentKey {
    @MainActor static let defaultValue = PushTokenStore()
}

extension EnvironmentValues {
    var pushTokenStore: PushTokenStore {
        get { self[PushTokenStoreKey.self] }
        set { self[PushTokenStoreKey.self] = newValue }
    }
}
