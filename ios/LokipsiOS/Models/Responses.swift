import Foundation

/// Small response / request-body wrappers shared across services — the iOS
/// counterpart of Android's centralized `Responses.kt` / `RequestBodies.kt`.
/// Each maps to exactly one backend JSON shape.

/// `{ ok: true }` — generic ack for void-ish endpoints that still return a body.
struct OkResponse: Decodable {
    var ok: Bool = true

    enum CodingKeys: String, CodingKey { case ok }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = try c.decodeIfPresent(Bool.self, forKey: .ok) ?? true
    }
}

/// `POST/DELETE /posts/:id/pin` — the profile's (single) pinned post after the call.
struct PinResponse: Decodable {
    var ok: Bool = true
    var isPinned: Bool = false
    var pinnedPostId: String?

    enum CodingKeys: String, CodingKey { case ok, isPinned, pinnedPostId }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = try c.decodeIfPresent(Bool.self, forKey: .ok) ?? true
        isPinned = try c.decodeIfPresent(Bool.self, forKey: .isPinned) ?? false
        pinnedPostId = try c.decodeIfPresent(String.self, forKey: .pinnedPostId)
    }
}

/// `GET /auth/exists` — is this email/username registered?
struct ExistsResponse: Decodable {
    var exists: Bool = false
    var userId: String?

    enum CodingKeys: String, CodingKey { case exists, userId }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        exists = try c.decodeIfPresent(Bool.self, forKey: .exists) ?? false
        userId = try c.decodeIfPresent(String.self, forKey: .userId)
    }
}

/// `{ ok, isBlocked }` — POST/DELETE `/blocks/:userId`.
struct IsBlockedResponse: Decodable {
    var ok: Bool = true
    let isBlocked: Bool

    enum CodingKeys: String, CodingKey { case ok, isBlocked }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = try c.decodeIfPresent(Bool.self, forKey: .ok) ?? true
        isBlocked = try c.decode(Bool.self, forKey: .isBlocked)
    }
}

/// `{ ok, isMuted }` — POST/DELETE `/mutes/:userId`.
struct IsMutedResponse: Decodable {
    var ok: Bool = true
    let isMuted: Bool

    enum CodingKeys: String, CodingKey { case ok, isMuted }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = try c.decodeIfPresent(Bool.self, forKey: .ok) ?? true
        isMuted = try c.decode(Bool.self, forKey: .isMuted)
    }
}

/// `{ blocked }` — `GET /blocks`. Rows also carry `createdAt`, which we drop.
struct BlockedListResponse: Decodable {
    var blocked: [UserStub] = []

    enum CodingKeys: String, CodingKey { case blocked }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        blocked = try c.decodeIfPresent([UserStub].self, forKey: .blocked) ?? []
    }
}

/// `{ muted }` — `GET /mutes`.
struct MutedListResponse: Decodable {
    var muted: [UserStub] = []

    enum CodingKeys: String, CodingKey { case muted }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        muted = try c.decodeIfPresent([UserStub].self, forKey: .muted) ?? []
    }
}

/// `POST /notifications/read` — bulk mark-seen as items scroll into view.
struct NotificationSeenBody: Encodable {
    let ids: [String]
}
