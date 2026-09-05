import Foundation

/// `/blocks` + `/mutes` — server-side block/mute lists, so a block applies
/// across devices. The local `AccountBlockStore` mirror is refreshed from
/// these endpoints (`replaceBlocked` / `replaceMuted`).
struct BlockService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    // MARK: - Blocks

    /// POST /blocks/:userId. Server-side a block also unfollows both ways.
    @discardableResult
    func block(_ userId: String) async throws -> Bool {
        let isBlocked = try await client.request(
            Endpoint(path: "/blocks/\(userId)", method: .POST),
            as: IsBlockedResponse.self
        ).isBlocked
        await Analytics.shared.track(.userBlocked, ["target_user_id": .string(userId)])
        return isBlocked
    }

    /// DELETE /blocks/:userId.
    @discardableResult
    func unblock(_ userId: String) async throws -> Bool {
        try await client.request(
            Endpoint(path: "/blocks/\(userId)", method: .DELETE),
            as: IsBlockedResponse.self
        ).isBlocked
    }

    /// GET /blocks — everyone the viewer has blocked.
    func blockedUsers() async throws -> [UserStub] {
        try await client.request(
            Endpoint(path: "/blocks", method: .GET),
            as: BlockedListResponse.self
        ).blocked
    }

    // MARK: - Mutes

    /// POST /mutes/:userId.
    @discardableResult
    func mute(_ userId: String) async throws -> Bool {
        try await client.request(
            Endpoint(path: "/mutes/\(userId)", method: .POST),
            as: IsMutedResponse.self
        ).isMuted
    }

    /// DELETE /mutes/:userId.
    @discardableResult
    func unmute(_ userId: String) async throws -> Bool {
        try await client.request(
            Endpoint(path: "/mutes/\(userId)", method: .DELETE),
            as: IsMutedResponse.self
        ).isMuted
    }

    /// GET /mutes — everyone the viewer has muted.
    func mutedUsers() async throws -> [UserStub] {
        try await client.request(
            Endpoint(path: "/mutes", method: .GET),
            as: MutedListResponse.self
        ).muted
    }
}
