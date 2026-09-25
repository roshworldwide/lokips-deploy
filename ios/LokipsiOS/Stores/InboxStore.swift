import Foundation
import SwiftUI

@Observable
@MainActor
final class InboxStore {
    private(set) var conversations: [Conversation] = []
    private(set) var isLoading: Bool = false
    private(set) var lastError: APIError?
    private(set) var lastSyncedAt: Date?

    var totalUnread: Int {
        conversations.reduce(0) { $0 + $1.unreadCount }
    }

    private let service: MessageService
    private var pollTask: Task<Void, Never>?

    private var generation = 0

    var pollInterval: TimeInterval = 10

    init(service: MessageService = MessageService()) {
        self.service = service
    }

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
        generation += 1
        conversations = []
        isLoading = false
        lastError = nil
        lastSyncedAt = nil
    }

    func refresh() async {
        let gen = generation
        isLoading = conversations.isEmpty
        do {
            let list = try await service.conversations()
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

    func optimisticallyMarkRead(_ conversationId: String) {
        guard let idx = conversations.firstIndex(where: { $0.id == conversationId }) else { return }
        conversations[idx].unreadCount = 0
    }

    func bumpToTop(_ conversationId: String, lastMessage: Conversation.Preview, lastMessageAt: Int64) {
        guard let idx = conversations.firstIndex(where: { $0.id == conversationId }) else { return }
        var conv = conversations[idx]
        conv.lastMessage = lastMessage
        conversations.remove(at: idx)
        conversations.insert(conv, at: 0)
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

private struct InboxStoreKey: @preconcurrency EnvironmentKey {
    @MainActor static let defaultValue = InboxStore()
}

extension EnvironmentValues {
    var inboxStore: InboxStore {
        get { self[InboxStoreKey.self] }
        set { self[InboxStoreKey.self] = newValue }
    }
}
