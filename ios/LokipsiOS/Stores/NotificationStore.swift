import Foundation
import SwiftUI

/// Global notification state. Two responsibilities:
///   1. Track unread count (drives the tab-bar badge).
///   2. Poll `/notifications/unread-count` every 30 s while the app is in
///      the foreground (mirrors web's web-app polling cadence).
/// The full notification list lives in `NotificationsView` (per-view paginator).
@Observable
@MainActor
final class NotificationStore {
    private(set) var unreadCount: Int = 0
    private(set) var lastSyncedAt: Date?

    private let service: NotificationService
    private var pollTask: Task<Void, Never>?

    /// Bumped by `reset()`. A refresh already awaiting the network when the
    /// reset happened (account switch) captures the old value and discards
    /// its response instead of writing the previous account's badge count
    /// into the cleared store.
    private var generation = 0

    /// 30 s mirror of web's `useNotificationBell` polling interval.
    var pollInterval: TimeInterval = 30

    init(service: NotificationService = NotificationService()) {
        self.service = service
    }

    // MARK: - Lifecycle

    /// Start polling. Idempotent; safe to call when app re-enters foreground.
    func start() {
        stop()
        pollTask = Task { [weak self] in
            await self?.runLoop()
        }
    }

    /// Stop polling. Called on backgrounding and on sign-out.
    func stop() {
        pollTask?.cancel()
        pollTask = nil
    }

    /// One-shot refresh; safe to call from view appearance.
    func refresh() async {
        let gen = generation
        do {
            let count = try await service.unreadCount()
            // Store was reset (account switch) mid-request: this count belongs
            // to the previous account. Drop it.
            guard gen == generation else { return }
            unreadCount = count
            lastSyncedAt = .now
        } catch {
            // Swallow — polling will catch the next round.
        }
    }

    /// Wipe local state on sign-out / account switch. Stops polling; the next
    /// account's sign-in calls `start()` again (clean restart).
    func reset() {
        stop()
        generation += 1
        unreadCount = 0
        lastSyncedAt = nil
    }

    // MARK: - Mark-read helpers (used by NotificationsView)

    /// Local bulk-seen decrement — the server call is handled by the caller
    /// (NotificationsView batches visible ids into one POST /notifications/read).
    func decrementUnread() {
        if unreadCount > 0 { unreadCount -= 1 }
    }

    func markRead(_ id: String) async {
        // Optimistic decrement (don't go below 0).
        if unreadCount > 0 { unreadCount -= 1 }
        do { try await service.markRead(id) }
        catch {
            // Roll back optimistic on failure.
            unreadCount += 1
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

    // MARK: - Internals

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

// MARK: - Environment plumbing

private struct NotificationStoreKey: EnvironmentKey {
    @MainActor static let defaultValue = NotificationStore()
}

extension EnvironmentValues {
    var notificationStore: NotificationStore {
        get { self[NotificationStoreKey.self] }
        set { self[NotificationStoreKey.self] = newValue }
    }
}
