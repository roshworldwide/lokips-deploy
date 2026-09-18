import Foundation

struct AccountService {
    let client: HTTPClient
    init(client: HTTPClient = .shared) { self.client = client }

    struct Status: Decodable {
        var status: String = "active"
        var deactivatedAt: Int64?
        var deletionScheduledAt: Int64?
        var daysRemaining: Int?

        enum CodingKeys: String, CodingKey { case status, deactivatedAt, deletionScheduledAt, daysRemaining }

        init(status: String, deactivatedAt: Int64?, deletionScheduledAt: Int64?, daysRemaining: Int? = nil) {
            self.status = status
            self.deactivatedAt = deactivatedAt
            self.deletionScheduledAt = deletionScheduledAt
            self.daysRemaining = daysRemaining ?? Self.days(until: deletionScheduledAt)
        }

        private static func days(until ms: Int64?) -> Int? {
            guard let ms else { return nil }
            let seconds = Double(ms) / 1000 - Date().timeIntervalSince1970
            return max(0, Int(ceil(seconds / 86_400)))
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            status = try c.decodeIfPresent(String.self, forKey: .status) ?? "active"
            deactivatedAt = try c.decodeIfPresent(Int64.self, forKey: .deactivatedAt)
            deletionScheduledAt = try c.decodeIfPresent(Int64.self, forKey: .deletionScheduledAt)
            daysRemaining = try c.decodeIfPresent(Int.self, forKey: .daysRemaining)
        }
    }

    private struct ActionBody: Encodable {
        let password: String
        let reason: String
        let reasonOtherText: String?
    }

    private struct DeleteResponse: Decodable {
        let deletionScheduledAt: Int64?
    }

    func status() async throws -> Status {
        try await client.request(Endpoint(path: "/account/status", method: .GET), as: Status.self)
    }

    func deactivate(password: String, reason: String, otherText: String?) async throws {
        try await client.request(
            Endpoint(path: "/account/deactivate", method: .POST,
                     body: ActionBody(password: password, reason: reason, reasonOtherText: otherText))
        )
    }

    @discardableResult
    func scheduleDeletion(password: String, reason: String, otherText: String?) async throws -> Int64? {
        let res = try await client.request(
            Endpoint(path: "/account/delete", method: .POST,
                     body: ActionBody(password: password, reason: reason, reasonOtherText: otherText)),
            as: DeleteResponse.self
        )
        return res.deletionScheduledAt
    }

    func reactivate() async throws {
        try await client.request(Endpoint(path: "/account/reactivate", method: .POST))
    }

    func cancelDeletion() async throws {
        try await client.request(Endpoint(path: "/account/cancel-deletion", method: .POST))
    }
}

enum AccountLeaveReason {
    static let deactivate: [(value: String, label: String)] = [
        ("taking_break", "Just taking a break"),
        ("too_many_notifications", "Too many notifications"),
        ("privacy", "Privacy concerns"),
        ("not_working", "Something isn't working properly"),
        ("alternative", "Found a similar service I prefer"),
        ("other", "Other"),
    ]

    static let delete: [(value: String, label: String)] = [
        ("privacy", "I have privacy concerns"),
        ("no_value", "I'm not getting value"),
        ("too_many_accounts", "I have too many accounts"),
        ("no_people", "I couldn't find people I know"),
        ("not_working", "Something isn't working properly"),
        ("start_fresh", "I want to start fresh with a new account"),
        ("other", "Other"),
    ]
}
