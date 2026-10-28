import Foundation

enum DropKind: String, Codable, Hashable { case photo, video }

struct DropSegment: Identifiable, Hashable, Codable {
    var id: String
    var kind: DropKind
    var mediaURL: URL
    var start: Double
    var end: Double
    var postedAt: Date
    var authorId: String
    var authorName: String
    var authorHandle: String
    var eventId: String?
    var isMine: Bool
    /// The author's badges (C1). Additive — a server that doesn't send them
    /// shows none (`docs/badges-backend-todo.md`).
    var authorIsVerified: Bool = false
    var authorPlan: SubscriptionTier = .free
    /// The author's avatar, for the options sheet's identity row (C1).
    var authorAvatarURL: URL?
    /// Does the signed-in person follow this author (C1)? Nil when the server
    /// didn't say — the sheet then works it out from the session, which
    /// already knows (`docs/drops-viewer-options.md` §2).
    var authorFollowState: FollowState?
    /// Mentions on the drop, drawn by the viewer over the media and left out
    /// of the picture itself, so they work on photos and videos alike and
    /// stay tappable (A2.1). Empty from a server that doesn't send them.
    var mentions: [DropMention] = []
    /// Set when this drop is someone else's drop reshared into this one.
    var reshare: DropReshare?
    /// The media's dominant colour, for the reshare composer's gradient.
    var color: String?
    /// A video segment's frame at `start`.
    var posterURL: URL?
    /// Text and stickers on the drop, from either app (DropStickers.swift).
    /// Drawn by the viewer over the media; empty from a drop without any.
    var stickers: [DropSticker] = []

    enum CodingKeys: String, CodingKey {
        case id, kind, mediaURL, start, end, postedAt
        case authorId, authorName, authorHandle, eventId, isMine
        case authorIsVerified, authorPlan, authorAvatarURL
        case mentions, reshare, color
        case posterURL = "posterUrl"
        case stickers
    }

    init(id: String, kind: DropKind, mediaURL: URL, start: Double, end: Double,
         postedAt: Date, authorId: String, authorName: String, authorHandle: String,
         eventId: String?, isMine: Bool,
         authorIsVerified: Bool = false, authorPlan: SubscriptionTier = .free,
         authorAvatarURL: URL? = nil, authorFollowState: FollowState? = nil,
         mentions: [DropMention] = [], reshare: DropReshare? = nil,
         color: String? = nil, posterURL: URL? = nil, stickers: [DropSticker] = []) {
        self.stickers = stickers
        self.authorIsVerified = authorIsVerified
        self.authorPlan = authorPlan
        self.authorAvatarURL = authorAvatarURL
        self.authorFollowState = authorFollowState
        self.id = id
        self.kind = kind
        self.mediaURL = mediaURL
        self.start = start
        self.end = end
        self.postedAt = postedAt
        self.authorId = authorId
        self.authorName = authorName
        self.authorHandle = authorHandle
        self.eventId = eventId
        self.isMine = isMine
        self.mentions = mentions
        self.reshare = reshare
        self.color = color
        self.posterURL = posterURL
    }

    /// The new fields are all `decodeIfPresent`, so a response from a server
    /// that has never heard of mentions decodes exactly as it did before.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        kind = try c.decode(DropKind.self, forKey: .kind)
        mediaURL = try c.decode(URL.self, forKey: .mediaURL)
        start = try c.decode(Double.self, forKey: .start)
        end = try c.decode(Double.self, forKey: .end)
        postedAt = try c.decode(Date.self, forKey: .postedAt)
        authorId = try c.decode(String.self, forKey: .authorId)
        authorName = try c.decode(String.self, forKey: .authorName)
        authorHandle = try c.decode(String.self, forKey: .authorHandle)
        eventId = try c.decodeIfPresent(String.self, forKey: .eventId)
        isMine = try c.decode(Bool.self, forKey: .isMine)
        authorIsVerified = (try? c.decodeIfPresent(Bool.self, forKey: .authorIsVerified)).flatMap { $0 } ?? false
        authorPlan = (try? c.decodeIfPresent(SubscriptionTier.self, forKey: .authorPlan)).flatMap { $0 } ?? .free
        authorAvatarURL = try? c.decodeIfPresent(URL.self, forKey: .authorAvatarURL)
        // Not on the wire as a `FollowState`: the app resolves it.
        authorFollowState = nil
        mentions = (try? c.decodeIfPresent([DropMention].self, forKey: .mentions)).flatMap { $0 } ?? []
        reshare = try? c.decodeIfPresent(DropReshare.self, forKey: .reshare)
        color = try? c.decodeIfPresent(String.self, forKey: .color)
        posterURL = try? c.decodeIfPresent(URL.self, forKey: .posterURL)
        stickers = ((try? c.decodeIfPresent([LossyDropSticker].self, forKey: .stickers)) ?? nil)?
            .compactMap(\.sticker) ?? []
    }
}

/// Someone mentioned on a drop, and where their sticker sits.
///
/// `x` and `y` are the sticker's centre from 0 to 1 **across the media
/// itself**, not the screen, so the same numbers place it identically in the
/// composer, in the viewer and on another phone. `rotation` is radians about
/// that centre.
struct DropMention: Codable, Hashable, Sendable, Identifiable {
    var userId: String
    var handle: String
    var name: String?
    var avatarURL: URL?
    /// Additive (C1): the chip shows this person's badges after their handle.
    var isVerified: Bool = false
    var plan: SubscriptionTier = .free
    var x: Double
    var y: Double
    var scale: Double
    var rotation: Double

    var id: String { userId }

    enum CodingKeys: String, CodingKey {
        case userId, handle, name, x, y, scale, rotation
        case isVerified, plan
        case avatarURL = "avatarUrl"
    }

    init(userId: String, handle: String, name: String? = nil, avatarURL: URL? = nil,
         isVerified: Bool = false, plan: SubscriptionTier = .free,
         x: Double, y: Double, scale: Double = 1, rotation: Double = 0) {
        self.userId = userId
        self.handle = handle
        self.name = name
        self.avatarURL = avatarURL
        self.isVerified = isVerified
        self.plan = plan
        self.x = x
        self.y = y
        self.scale = scale
        self.rotation = rotation
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        userId = try c.decode(String.self, forKey: .userId)
        handle = (try? c.decodeIfPresent(String.self, forKey: .handle)).flatMap { $0 } ?? ""
        name = try? c.decodeIfPresent(String.self, forKey: .name)
        avatarURL = try? c.decodeIfPresent(URL.self, forKey: .avatarURL)
        isVerified = (try? c.decodeIfPresent(Bool.self, forKey: .isVerified)).flatMap { $0 } ?? false
        plan = (try? c.decodeIfPresent(SubscriptionTier.self, forKey: .plan)).flatMap { $0 } ?? .free
        x = (try? c.decodeIfPresent(Double.self, forKey: .x)).flatMap { $0 } ?? 0.5
        y = (try? c.decodeIfPresent(Double.self, forKey: .y)).flatMap { $0 } ?? 0.5
        scale = (try? c.decodeIfPresent(Double.self, forKey: .scale)).flatMap { $0 } ?? 1
        rotation = (try? c.decodeIfPresent(Double.self, forKey: .rotation)).flatMap { $0 } ?? 0
    }
}

/// Another drop placed inside this one (A2.4). `rect` is the card's frame
/// after scaling and before rotation, relative to the posted image.
struct DropReshare: Codable, Hashable, Sendable {
    var dropId: String
    var authorId: String
    var handle: String
    var name: String?
    var avatarURL: URL?
    /// Additive (C1): the reshare header and its chip show the original
    /// author's badges.
    var isVerified: Bool = false
    var plan: SubscriptionTier = .free
    var rect: NormalizedRect
    var rotation: Double

    enum CodingKeys: String, CodingKey {
        case dropId, authorId, handle, name, rect, rotation
        case isVerified, plan
        case avatarURL = "avatarUrl"
    }

    init(dropId: String, authorId: String, handle: String, name: String? = nil,
         avatarURL: URL? = nil, isVerified: Bool = false,
         plan: SubscriptionTier = .free, rect: NormalizedRect, rotation: Double = 0) {
        self.dropId = dropId
        self.authorId = authorId
        self.handle = handle
        self.name = name
        self.avatarURL = avatarURL
        self.isVerified = isVerified
        self.plan = plan
        self.rect = rect
        self.rotation = rotation
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        dropId = try c.decode(String.self, forKey: .dropId)
        authorId = (try? c.decodeIfPresent(String.self, forKey: .authorId)).flatMap { $0 } ?? ""
        handle = (try? c.decodeIfPresent(String.self, forKey: .handle)).flatMap { $0 } ?? ""
        name = try? c.decodeIfPresent(String.self, forKey: .name)
        avatarURL = try? c.decodeIfPresent(URL.self, forKey: .avatarURL)
        isVerified = (try? c.decodeIfPresent(Bool.self, forKey: .isVerified)).flatMap { $0 } ?? false
        plan = (try? c.decodeIfPresent(SubscriptionTier.self, forKey: .plan)).flatMap { $0 } ?? .free
        rect = (try? c.decodeIfPresent(NormalizedRect.self, forKey: .rect)).flatMap { $0 }
            ?? NormalizedRect(x: 0.11, y: 0.11, w: 0.78, h: 0.78)
        rotation = (try? c.decodeIfPresent(Double.self, forKey: .rotation)).flatMap { $0 } ?? 0
    }
}

/// A rectangle from 0 to 1 in each axis of the media it sits on.
struct NormalizedRect: Codable, Hashable, Sendable {
    var x: Double
    var y: Double
    var w: Double
    var h: Double

    init(x: Double, y: Double, w: Double, h: Double) {
        self.x = x
        self.y = y
        self.w = w
        self.h = h
    }
}

/// What the app sends when it posts a drop.
struct MentionPlacement: Codable, Sendable {
    var userId: String
    var x: Double
    var y: Double
    var scale: Double
    var rotation: Double
}

struct ResharePlacement: Codable, Sendable {
    var dropId: String
    var rect: NormalizedRect
    var rotation: Double
}

struct DropPostMeta: Codable, Sendable {
    var mentions: [MentionPlacement] = []
    var reshare: ResharePlacement?

    var isEmpty: Bool { mentions.isEmpty && reshare == nil }
}

/// Someone who can be mentioned, in the composer's sheet.
struct MentionCandidate: Identifiable, Hashable, Sendable, Codable {
    var id: String
    var name: String
    var handle: String
    var avatarURL: URL?

    enum CodingKeys: String, CodingKey {
        case id, name, handle
        case avatarURL = "avatarUrl"
    }
}

/// One drop looked up on its own, so a message card or a notification can
/// open the viewer on it.
struct DropLookup: Sendable {
    var segment: DropSegment
    var person: DropPerson?
    var event: DropEvent?
    /// False once the drop has expired or been deleted.
    var available: Bool
    /// True only for the mentioned person, while it is available, when the
    /// author's account is public and neither has blocked the other.
    var canReshare: Bool
}

struct DropPerson: Identifiable, Hashable, Codable {
    var id: String
    var name: String
    var handle: String
    var avatarURL: URL?
    var segments: [DropSegment]
    var unseen: Bool
    /// Additive (C1), as on the segment.
    var isVerified: Bool = false
    var plan: SubscriptionTier = .free

    enum CodingKeys: String, CodingKey {
        case id, name, handle, avatarURL, segments, unseen, isVerified, plan
    }

    init(id: String, name: String, handle: String, avatarURL: URL? = nil,
         segments: [DropSegment], unseen: Bool,
         isVerified: Bool = false, plan: SubscriptionTier = .free) {
        self.id = id
        self.name = name
        self.handle = handle
        self.avatarURL = avatarURL
        self.segments = segments
        self.unseen = unseen
        self.isVerified = isVerified
        self.plan = plan
    }

    /// Lenient for the same reason `DropSegment` and `DropMention` are: a
    /// property default is **not** used by the synthesised decoder, so
    /// `isVerified` and `plan` would be required keys. Nothing decodes a
    /// `DropPerson` off the wire today — `LokipsDropsAPI` builds them from
    /// its own optional wire types — but the type is `Codable`, so the next
    /// thing that caches or restores one would have hit it.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        handle = (try? c.decodeIfPresent(String.self, forKey: .handle)).flatMap { $0 } ?? ""
        name = (try? c.decodeIfPresent(String.self, forKey: .name)).flatMap { $0 } ?? handle
        avatarURL = (try? c.decodeIfPresent(URL.self, forKey: .avatarURL)).flatMap { $0 }
        segments = (try? c.decodeIfPresent([DropSegment].self, forKey: .segments)).flatMap { $0 } ?? []
        unseen = (try? c.decodeIfPresent(Bool.self, forKey: .unseen)).flatMap { $0 } ?? false
        isVerified = (try? c.decodeIfPresent(Bool.self, forKey: .isVerified)).flatMap { $0 } ?? false
        plan = (try? c.decodeIfPresent(SubscriptionTier.self, forKey: .plan)).flatMap { $0 } ?? .free
    }
}

struct DropEvent: Identifiable, Hashable, Codable {
    var id: String
    var name: String
    var coverURL: URL?
    var location: String
    var hours: Int
    var createdAt: Date
    var ownerId: String
    var segments: [DropSegment]
    var unseen: Bool
    var dropCountLabel: String { segments.count == 1 ? "1 drop" : "\(segments.count) drops" }
}

struct DropsFeed: Codable {
    var people: [DropPerson]
    var events: [DropEvent]
    var mine: [DropSegment]
}

enum DropRoute: Identifiable, Hashable {
    case mine
    case person(String)
    case event(String)
    var id: String {
        switch self {
        case .mine: return "me"
        case .person(let id): return id
        case .event(let id): return "event:\(id)"
        }
    }
}

enum DropRules {
    static let videoChunk = 59.0
    static let maxBytes = 200 * 1024 * 1024
    static let photoSeconds = [15, 30, 45, 60]
    static let eventHours = [12, 18, 24, 36, 48]
    static let peoplePage = 8
    /// A2.1: at most ten people on one drop.
    static let maxMentions = 10
    /// A2.4: the reshared card starts at 78% of the canvas, centred.
    static let reshareCardWidth = 0.78
    static let reshareScaleRange = 0.5...1.6
    static let stickerScaleRange = 0.5...2.5
    static func resultsLabel(_ count: Int, _ query: String) -> String {
        "\(count) results for “\(query)”"
    }
    static func ago(_ date: Date, now: Date = .now) -> String {
        let seconds = max(0, now.timeIntervalSince(date))
        let minutes = Int(seconds / 60)
        if minutes < 1 { return "Just now" }
        if minutes < 60 { return minutes == 1 ? "1 minute ago" : "\(minutes) minutes ago" }
        let hours = minutes / 60
        if hours < 24 { return hours == 1 ? "1 hour ago" : "\(hours) hours ago" }
        let days = hours / 24
        return days == 1 ? "1 day ago" : "\(days) days ago"
    }
}

/// What a profile avatar's ring says (A3, C5). Named for the state, not
/// the view: `DropRing` is the ring view in `Theme.swift`. The same meaning as the Drops
/// tray's rings: blue until the viewer has watched them all, then silver.
enum DropRingState: String, Codable, Hashable, Sendable {
    case none, unseen, seen

    /// A `dropsRing` string from the server; anything unrecognised means no
    /// ring, never a wrong one.
    init(raw: String?) { self = DropRingState(rawValue: raw ?? "") ?? .none }

    var showsRing: Bool { self != .none }
}

// MARK: - Reporting a drop

/// Why someone is reporting a drop (A4.1). The raw value is what the server
/// stores, so don't rename one without a `reasonsVersion` bump (C2).
enum DropReportReason: String, CaseIterable, Identifiable, Codable, Sendable {
    case spam, nudity, harassment, hate, violence
    case selfHarm = "self_harm"
    case childSafety = "child_safety"
    case illegalGoods = "illegal_goods"
    case misinformation, impersonation, ip, other

    var id: String { rawValue }

    var label: String {
        switch self {
        case .spam: return "Spam or scam"
        case .nudity: return "Nudity or sexual content"
        case .harassment: return "Bullying or harassment"
        case .hate: return "Hate speech or symbols"
        case .violence: return "Violence or threats"
        case .selfHarm: return "Suicide or self-harm"
        case .childSafety: return "Child safety"
        case .illegalGoods: return "Illegal or regulated goods"
        case .misinformation: return "False or misleading information"
        case .impersonation: return "Impersonation"
        case .ip: return "Copyright or trademark"
        case .other: return "Something else"
        }
    }

    var hint: String {
        switch self {
        case .spam: return "Fake offers, phishing links, or the same thing posted again and again."
        case .nudity: return "Nudity, sexual acts or sexual services."
        case .harassment: return "Targeting, shaming or threatening someone."
        case .hate: return "Attacking people for who they are, or showing hate symbols."
        case .violence: return "Threats, graphic violence or dangerous acts."
        case .selfHarm: return "Showing, encouraging or promoting suicide or self-harm."
        case .childSafety: return "Anything that sexualises, endangers or exploits a child."
        case .illegalGoods: return "Selling drugs, weapons or other regulated items."
        case .misinformation: return "False claims, or AI-made or edited media meant to mislead."
        case .impersonation: return "Pretending to be you, someone else or a brand."
        case .ip: return "Using your photo, video, music or brand without permission."
        case .other: return "Tell us what's wrong."
        }
    }

    /// An extra note above the details field, for the three reasons where
    /// what the person does next matters as much as the report.
    var callout: String? {
        switch self {
        case .childSafety: return "Please don't save, screenshot or share it. Reporting it is enough."
        case .selfHarm: return "If someone is in immediate danger, contact local emergency services."
        case .ip: return "We may share your name and this report with the person who posted, so they can respond."
        default: return nil
        }
    }

    var needsDetails: Bool { self == .other }
    var showsEmergencyLine: Bool { self == .selfHarm || self == .violence || self == .childSafety }
}

enum DropReportRules {
    static let detailsMax = 500
    /// Non-space characters needed before "Something else" can be sent.
    static let otherMinimum = 10
    static let counterFrom = 400
    static let reasonsVersion = 1

    /// Whether this reason and this text may be submitted (A4.2).
    static func canSubmit(reason: DropReportReason, details: String) -> Bool {
        guard reason.needsDetails else { return true }
        return details.unicodeScalars.filter { !$0.properties.isWhitespace }.count >= otherMinimum
    }
}

struct DropReportResult: Sendable {
    var alreadyReported: Bool
    /// Every segment of the reported drop, so a long video's parts all go.
    var hiddenSegmentIds: [String]
}

enum DropReportError: Error, Sendable {
    case offline, rateLimited, server
    /// The drop is gone. Carries its segment ids when the server still knows
    /// them, so they can be hidden anyway (C2).
    case notFound(hiddenSegmentIds: [String])
}

/// Characters as Unicode code points — the same count on iOS, Android and
/// the server, so text the app accepts is never refused for length (A4.2).
extension String {
    var codePointCount: Int { unicodeScalars.count }

    func prefixCodePoints(_ count: Int) -> String {
        String(String.UnicodeScalarView(unicodeScalars.prefix(count)))
    }
}


/// Someone who saw one of your drops, and whether they liked it.
///
/// `GET /drops/:id/viewers` — own drop only, which the server enforces
/// (`backend/src/routes/drops.routes.ts`). One list carries both: a liker
/// is a viewer with `liked` set, so the sheet's two sections are two
/// filters of the same rows and the counts can never disagree.
struct DropViewer: Identifiable, Hashable, Sendable {
    var id: String
    var name: String
    var handle: String
    var avatarURL: URL?
    var liked: Bool
    var viewedAt: Date
}

/// What the activity sheet shows, in one value so the viewer can tell
/// "not loaded yet" from "nobody yet" without a second flag.
struct DropActivity: Equatable, Sendable {
    var viewers: [DropViewer] = []
    var loaded = false

    var likers: [DropViewer] { viewers.filter(\.liked) }
    var viewCount: Int { viewers.count }
    var likeCount: Int { likers.count }
}
