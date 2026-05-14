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

    func reset() {
        stop()
        conversations = []
        lastError = nil
        lastSyncedAt = nil
    }

    /// One-shot refresh; safe to call from view appearance.
    func refresh() async {
        isLoading = conversations.isEmpty  // shimmer only on first load
        do {
            let list = try await service.conversations()
            conversations = list
            lastSyncedAt = .now
            lastError = nil
        } catch let err as APIError {
            lastError = err
        } catch {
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
