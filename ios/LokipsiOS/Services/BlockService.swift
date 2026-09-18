import Foundation

struct BlockService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    @discardableResult
    func block(_ userId: String) async throws -> Bool {
        let isBlocked = try await client.request(
            Endpoint(path: "/blocks/\(userId)", method: .POST),
            as: IsBlockedResponse.self
        ).isBlocked
        await Analytics.shared.track(.userBlocked, ["target_user_id": .string(userId)])
        return isBlocked
    }

    @discardableResult
    func unblock(_ userId: String) async throws -> Bool {
        try await client.request(
            Endpoint(path: "/blocks/\(userId)", method: .DELETE),
            as: IsBlockedResponse.self
        ).isBlocked
    }

    func blockedUsers() async throws -> [UserStub] {
        try await client.request(
            Endpoint(path: "/blocks", method: .GET),
            as: BlockedListResponse.self
        ).blocked
    }

    @discardableResult
    func mute(_ userId: String) async throws -> Bool {
        try await client.request(
            Endpoint(path: "/mutes/\(userId)", method: .POST),
            as: IsMutedResponse.self
        ).isMuted
    }

    @discardableResult
    func unmute(_ userId: String) async throws -> Bool {
        try await client.request(
            Endpoint(path: "/mutes/\(userId)", method: .DELETE),
            as: IsMutedResponse.self
        ).isMuted
    }

    func mutedUsers() async throws -> [UserStub] {
        try await client.request(
            Endpoint(path: "/mutes", method: .GET),
            as: MutedListResponse.self
        ).muted
    }
}
