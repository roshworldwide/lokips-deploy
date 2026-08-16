import Foundation
import SwiftUI

/// Shared inbox state: conversation list + total unread badge.
/// Polls /conversations every 10 s while in the foreground (matches web's
/// useInbox cadence). Per-conversation messages live in ConversationView's
/// local state — only the list itself is shared.
@Observable
@MainActor
final class InboxStore {
    private(set) var conversations: [Conversation] = []
    private(set) var isLoading: Bool = false
    private(set) var lastError: APIError?
    private(set) var lastSyncedAt: Date?

    /// Sum of per-conversation unread counts. Drives the tab-bar badge.
    var totalUnread: Int {
        conversations.reduce(0) { $0 + $1.unreadCount }
    }

    private let service: MessageService
    private var pollTask: Task<Void, Never>?

    /// Bumped by `reset()`. A refresh that was already awaiting the network
    /// when the reset happened (account switch) captures the old value and
    /// discards its response instead of painting the previous account's
    /// conversations back into the cleared store.
    private var generation = 0

    /// 10 s mirror of web's `useInbox` interval.
    var pollInterval: TimeInterval = 10

    init(service: MessageService = MessageService()) {
        self.service = service
    }

    // MARK: - Lifecycle

    func start() {
        stop()
        pollTask = Task { [weak self] in await self?.runLoop() }
    }

    func stop() {
        pollTask?.cancel()
        pollTask = nil
    }

    /// Back to a cold-launch blank (also zeroes `totalUnread`, which is
    /// derived from `conversations`). Stops polling; the next account's
    /// sign-in calls `start()` again, so reset → start is a clean restart.
    func reset() {
        stop()
        generation += 1
        conversations = []
        isLoading = false
        lastError = nil
        lastSyncedAt = nil
    }

    /// One-shot refresh; safe to call from view appearance.
    func refresh() async {
        let gen = generation
        isLoading = conversations.isEmpty  // shimmer only on first load
        do {
            let list = try await service.conversations()
            // Store was reset (account switch) mid-request: this list belongs
            // to the previous account. Drop it.
            guard gen == generation else { return }
            conversations = list
            lastSyncedAt = .now
            lastError = nil
        } catch let err as APIError {
            guard gen == generation else { return }
            lastError = err
        } catch {
            guard gen == generation else { return }
            lastError = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
        }
        isLoading = false
    }

    // MARK: - Mutations

    /// Optimistically zero a conversation's unread count after the user
    /// opens it. Called from ConversationView. The real POST /read is fired
    /// separately by the view; this method just keeps the inbox badge in
    /// sync with what the user has visually seen.
    func optimisticallyMarkRead(_ conversationId: String) {
        guard let idx = conversations.firstIndex(where: { $0.id == conversationId }) else { return }
        conversations[idx].unreadCount = 0
    }

    /// Bump a conversation to the top of the list when a new message arrives
    /// in it (either from polling refresh or from a local send).
    func bumpToTop(_ conversationId: String, lastMessage: Conversation.Preview, lastMessageAt: Int64) {
        guard let idx = conversations.firstIndex(where: { $0.id == conversationId }) else { return }
        var conv = conversations[idx]
        conv.lastMessage = lastMessage
        conversations.remove(at: idx)
        conversations.insert(conv, at: 0)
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

// MARK: - Environment

private struct InboxStoreKey: EnvironmentKey {
    @MainActor static let defaultValue = InboxStore()
}

extension EnvironmentValues {
    var inboxStore: InboxStore {
        get { self[InboxStoreKey.self] }
        set { self[InboxStoreKey.self] = newValue }
    }
}
