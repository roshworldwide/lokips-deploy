import Foundation

struct OkResponse: Decodable {
    var ok: Bool = true

    enum CodingKeys: String, CodingKey { case ok }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = try c.decodeIfPresent(Bool.self, forKey: .ok) ?? true
    }
}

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

struct BlockedListResponse: Decodable {
    var blocked: [UserStub] = []

    enum CodingKeys: String, CodingKey { case blocked }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        blocked = try c.decodeIfPresent([UserStub].self, forKey: .blocked) ?? []
    }
}

struct MutedListResponse: Decodable {
    var muted: [UserStub] = []

    enum CodingKeys: String, CodingKey { case muted }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        muted = try c.decodeIfPresent([UserStub].self, forKey: .muted) ?? []
    }
}

struct NotificationSeenBody: Encodable {
    let ids: [String]
}
