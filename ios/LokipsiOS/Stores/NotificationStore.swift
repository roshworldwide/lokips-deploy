import Foundation
import SwiftUI

@Observable
@MainActor
final class NotificationStore {
    private(set) var unreadCount: Int = 0
    private(set) var lastSyncedAt: Date?

    private let service: NotificationService
    private var pollTask: Task<Void, Never>?

    private var generation = 0

    var pollInterval: TimeInterval = 30

    init(service: NotificationService = NotificationService()) {
        self.service = service
    }

    func start() {
        stop()
        pollTask = Task { [weak self] in
            await self?.runLoop()
        }
    }

    func stop() {
        pollTask?.cancel()
        pollTask = nil
    }

    func refresh() async {
        let gen = generation
        do {
            let count = try await service.unreadCount()
            guard gen == generation else { return }
            unreadCount = count
            lastSyncedAt = .now
        } catch {
        }
    }

    func reset() {
        stop()
        generation += 1
        unreadCount = 0
        lastSyncedAt = nil
    }

    func decrementUnread() {
        if unreadCount > 0 { unreadCount -= 1 }
    }

    /// False when the server didn't store it, so the caller can try again.
    /// A 404 means the notification is gone, which needs no retry.
    @discardableResult
    func markRead(_ id: String) async -> Bool {
        if unreadCount > 0 { unreadCount -= 1 }
        do {
            try await service.markRead(id)
            return true
        } catch APIError.notFound {
            return true
        } catch {
            unreadCount += 1
            return false
        }
    }

    func markAllRead() async {
        let snapshot = unreadCount
        unreadCount = 0
        do { try await service.markAllRead() }
        catch {
            unreadCount = snapshot
        }
    }

    private func runLoop() async {
        while !Task.isCancelled {
            await refresh()
            do {
                try await Task.sleep(nanoseconds: UInt64(pollInterval * 1_000_000_000))
            } catch {
                return
            }
        }
    }
}

private struct NotificationStoreKey: @preconcurrency EnvironmentKey {
    @MainActor static let defaultValue = NotificationStore()
}

extension EnvironmentValues {
    var notificationStore: NotificationStore {
        get { self[NotificationStoreKey.self] }
        set { self[NotificationStoreKey.self] = newValue }
    }
}
