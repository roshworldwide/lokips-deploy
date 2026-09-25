import Foundation
import SwiftUI
import UserNotifications
#if canImport(UIKit)
import UIKit
#endif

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
            }
        case .authorized, .provisional, .ephemeral:
            registerForRemoteNotifications()
        case .denied:
            break
        @unknown default:
            break
        }
    }

    func resyncIfPossible() async {
        guard let token else { return }
        await register(token: token)
    }

    func handleSignOut() async {
        if let token {
            try? await service.unregister(apnsToken: token)
        }
        self.token = nil
    }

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

private struct PushTokenStoreKey: @preconcurrency EnvironmentKey {
    @MainActor static let defaultValue = PushTokenStore()
}

extension EnvironmentValues {
    var pushTokenStore: PushTokenStore {
        get { self[PushTokenStoreKey.self] }
        set { self[PushTokenStoreKey.self] = newValue }
    }
}
