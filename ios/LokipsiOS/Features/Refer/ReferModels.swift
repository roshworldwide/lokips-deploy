import Foundation

enum ReferCampaign: String { case joining, diwali }

struct ReferPerson: Decodable, Identifiable, Hashable {
    let userId: String
    let name: String?
    let handle: String
    let avatarUrl: URL?
    var id: String { userId }
    var displayName: String { (name?.isEmpty == false ? name : nil) ?? handle }
}

struct ReferGift: Decodable, Identifiable, Hashable {
    enum Mark: String, Decodable, Hashable {
        case image, letter, letterDark = "letter_dark"
        init(from decoder: Decoder) throws {
            let raw = try decoder.singleValueContainer().decode(String.self)
            self = Mark(rawValue: raw) ?? .image
        }
    }
    let id: String
    let name: String
    let detail: String
    let mark: Mark
    let imageUrl: URL?
    let chance: Double?
    let chanceLabel: String?
    let available: Bool?

    var isAvailable: Bool { available ?? true }
    /// `mark: image` with no address yet: the live gifts, until there's permission for their logos.
    var drawsImage: Bool { mark == .image && imageUrl != nil }
}

// In an extension, so previews keep the memberwise initializer. The server's
// `detail` column can be null, and one null must not blank a whole screen.
extension ReferGift {
    private enum CodingKeys: String, CodingKey { case id, name, detail, mark, imageUrl, chance, chanceLabel, available }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = try c.decode(String.self, forKey: .name)
        detail = try c.decodeIfPresent(String.self, forKey: .detail) ?? ""
        mark = try c.decodeIfPresent(Mark.self, forKey: .mark) ?? .image
        imageUrl = try c.decodeIfPresent(URL.self, forKey: .imageUrl)
        chance = try c.decodeIfPresent(Double.self, forKey: .chance)
        chanceLabel = try c.decodeIfPresent(String.self, forKey: .chanceLabel)
        available = try c.decodeIfPresent(Bool.self, forKey: .available)
    }
}

struct ReferClaim: Decodable, Hashable {
    let id: String
    let gift: ReferGift
    let claimedAt: String?
    let deliveryNote: String?
    let status: String?
}

// A claim's gift is null if its row was deleted (`ON DELETE SET NULL`). The
// claim still stands, so the page has to keep reading it.
extension ReferClaim {
    private enum CodingKeys: String, CodingKey { case id, gift, claimedAt, deliveryNote, status }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        gift = try c.decodeIfPresent(ReferGift.self, forKey: .gift)
            ?? ReferGift(id: "", name: "Your gift", detail: "", mark: .letter, imageUrl: nil,
                         chance: nil, chanceLabel: nil, available: nil)
        claimedAt = try c.decodeIfPresent(String.self, forKey: .claimedAt)
        deliveryNote = try c.decodeIfPresent(String.self, forKey: .deliveryNote)
        status = try c.decodeIfPresent(String.self, forKey: .status)
    }
}

struct ReferHub: Decodable {
    struct Joining: Decodable {
        let joined: Int
        let followed: Int
        let target: Int
        let canClaim: Bool
        let claim: ReferClaim?
        let gifts: [ReferGift]?
    }
    struct Diwali: Decodable {
        let visible: Bool
        let endsAt: String
        let hasUpload: Bool
        let likes: Int
        let target: Int
        let canClaim: Bool
        let claim: ReferClaim?
        let gifts: [ReferGift]?
    }
    let firstName: String?
    let joining: Joining
    let diwali: Diwali?
}

// In an extension, so previews keep the memberwise initializer.
extension ReferHub.Diwali {
    // A hidden campaign may come as just {"visible": false}: every other field has a default.
    private enum CodingKeys: String, CodingKey { case visible, endsAt, hasUpload, likes, target, canClaim, claim, gifts }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        visible = try c.decodeIfPresent(Bool.self, forKey: .visible) ?? false
        endsAt = try c.decodeIfPresent(String.self, forKey: .endsAt) ?? ""
        hasUpload = try c.decodeIfPresent(Bool.self, forKey: .hasUpload) ?? false
        likes = try c.decodeIfPresent(Int.self, forKey: .likes) ?? 0
        target = try c.decodeIfPresent(Int.self, forKey: .target) ?? 10
        canClaim = try c.decodeIfPresent(Bool.self, forKey: .canClaim) ?? false
        claim = try c.decodeIfPresent(ReferClaim.self, forKey: .claim)
        gifts = try c.decodeIfPresent([ReferGift].self, forKey: .gifts)
    }
}

struct JoiningGift: Decodable {
    let inviteCode: String
    let inviteUrl: URL
    let target: Int
    let joined: [ReferPerson]
    let followed: [ReferPerson]
    let gifts: [ReferGift]
    var canClaim: Bool               // var: set at once after a claim (B4)
    let reason: String?
    var claim: ReferClaim?
}

struct DiwaliGift: Decodable {
    struct Upload: Decodable {
        let id: String
        let name: String
        let kind: String?
        let url: URL?
        var kindLabel: String {
            switch kind {
            case "agent": "Agent"
            case "project": "AI project"
            default: "AI tool"
            }
        }
    }
    let startsAt: String?
    let endsAt: String
    let ended: Bool
    let upload: Upload?
    let likes: [ReferPerson]
    let target: Int
    let gifts: [ReferGift]
    var canClaim: Bool
    let reason: String?
    var claim: ReferClaim?
}

// `endsAt` is null while a campaign has no dates (how the server seeds Diwali).
extension DiwaliGift {
    private enum CodingKeys: String, CodingKey {
        case startsAt, endsAt, ended, upload, likes, target, gifts, canClaim, reason, claim
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        startsAt = try c.decodeIfPresent(String.self, forKey: .startsAt)
        endsAt = try c.decodeIfPresent(String.self, forKey: .endsAt) ?? ""
        ended = try c.decodeIfPresent(Bool.self, forKey: .ended) ?? false
        upload = try c.decodeIfPresent(Upload.self, forKey: .upload)
        likes = try c.decodeIfPresent([ReferPerson].self, forKey: .likes) ?? []
        target = try c.decodeIfPresent(Int.self, forKey: .target) ?? 10
        gifts = try c.decodeIfPresent([ReferGift].self, forKey: .gifts) ?? []
        canClaim = try c.decodeIfPresent(Bool.self, forKey: .canClaim) ?? false
        reason = try c.decodeIfPresent(String.self, forKey: .reason)
        claim = try c.decodeIfPresent(ReferClaim.self, forKey: .claim)
    }
}

struct ReferInviter: Decodable {
    struct Person: Decodable {
        let userId: String?
        let firstName: String?
        let name: String?
        let handle: String
        let avatarUrl: URL?
    }
    let inviter: Person
}

/// A refusal from the server (a 4xx answer with a code). Server failures and no connection are URLErrors.
struct ReferAPIError: Error, Decodable {
    let code: String
    let message: String
}

enum ReferDate {
    /// Parses "2026-11-12T23:59:59+05:30".
    static func parse(_ text: String) -> Date? {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        if let date = formatter.date(from: text) { return date }
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter.date(from: text)
    }

    /// "12 Nov" (short) or "12 November" (long), in the phone's format, in India time,
    /// so the end date is the same day for everyone.
    static func display(_ text: String, long: Bool) -> String {
        guard let date = parse(text) else { return "" }
        var style = Date.FormatStyle().day()
        style = long ? style.month(.wide) : style.month(.abbreviated)
        style.timeZone = TimeZone(identifier: "Asia/Kolkata") ?? .current
        return date.formatted(style)
    }
}
