import Foundation

public enum DropMediaKind: String, Codable, Sendable { case photo, video }

public struct DropSegment: Identifiable, Codable, Hashable, Sendable {
    public var id: String
    public var kind: DropMediaKind
    public var mediaURL: URL
    public var start: Double
    public var end: Double
    public var postedAt: Date
    public var authorId: String
    public var authorName: String
    public var authorHandle: String
    public var eventId: String?
    public var isMine: Bool
    /// From the server: the signed-in user liked it.
    public var isLiked: Bool
    /// From the server: false on your own drop, when the author turned replies
    /// off, and on a private account you don't follow ("only followers can reply").
    public var canReply: Bool
    /// From the server, on your own drops only. Nil elsewhere: never invented.
    public var likeCount: Int?
    public var viewCount: Int?

    public init(id: String, kind: DropMediaKind, mediaURL: URL, start: Double, end: Double, postedAt: Date, authorId: String, authorName: String, authorHandle: String, eventId: String? = nil, isMine: Bool,
                isLiked: Bool = false, canReply: Bool = true, likeCount: Int? = nil, viewCount: Int? = nil) {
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
        self.isLiked = isLiked
        self.canReply = canReply
        self.likeCount = likeCount
        self.viewCount = viewCount
    }
}

/// Someone who saw your drop (`GET /drops/:id/viewers`, owner only), and whether they liked it.
public struct DropViewer: Identifiable, Hashable, Sendable {
    public var id: String
    public var name: String
    public var handle: String
    public var avatarURL: URL?
    public var liked: Bool
    public var viewedAt: Date
}

/// A reply to your drop (`GET /drops/:id/replies`, owner only).
public struct DropReply: Identifiable, Hashable, Sendable {
    public var id: String
    public var segmentId: String
    public var authorName: String
    public var text: String
    public var createdAt: Date
}

public struct DropPerson: Identifiable, Hashable, Sendable {
    public var id: String
    public var name: String
    public var handle: String
    public var avatarURL: URL?
    public var segments: [DropSegment]
    public var unseen: Bool
    public init(id: String, name: String, handle: String, avatarURL: URL?, segments: [DropSegment], unseen: Bool) {
        self.id = id
        self.name = name
        self.handle = handle
        self.avatarURL = avatarURL
        self.segments = segments
        self.unseen = unseen
    }
}

public struct DropEvent: Identifiable, Hashable, Sendable {
    public var id: String
    public var name: String
    public var coverURL: URL?
    public var location: String
    public var hours: Int
    public var createdAt: Date
    public var ownerId: String
    public var segments: [DropSegment]
    public var unseen: Bool
    public init(id: String, name: String, coverURL: URL?, location: String, hours: Int, createdAt: Date, ownerId: String, segments: [DropSegment], unseen: Bool) {
        self.id = id
        self.name = name
        self.coverURL = coverURL
        self.location = location
        self.hours = hours
        self.createdAt = createdAt
        self.ownerId = ownerId
        self.segments = segments
        self.unseen = unseen
    }
    public var dropCountLabel: String { segments.count == 1 ? "1 drop" : "\(segments.count) drops" }
}

public enum EventHours: Int, CaseIterable, Identifiable, Sendable {
    case h12 = 12, h18 = 18, h24 = 24, h36 = 36, h48 = 48
    public var id: Int { rawValue }
    public var label: String { "\(rawValue)h" }
}

public struct DropReplyDraft: Hashable, Sendable {
    public var segmentId: String
    public var text: String
}

/// Fonts for the text tool. System fonts only, so nothing is downloaded or bundled.
/// Do not add Google Fonts or other web fonts.
public enum DropTextFont: String, CaseIterable, Identifiable, Sendable {
    case classic, strong, serif, mono
    public var id: String { rawValue }
    public var label: String {
        switch self {
        case .classic: return "Classic"
        case .strong: return "Strong"
        case .serif: return "Serif"
        case .mono: return "Mono"
        }
    }
}

public enum DropsPalette {
    public static let blue = "#1565F0"
    public static let pink = "#E23B8A"
    public static let ink = "#122033"
    public static let silver = "#A8B2BF"
    public static let stage = "#0C1424"
}

public enum DropRules {
    public static let videoChunkSeconds = 59.0
    public static let maxBytes = 200 * 1024 * 1024
    public static let peoplePage = 8
    public static let headerSwapSeconds = 2.0
    /// How long a photo stays on screen before the viewer moves on.
    public static let photoSeconds = 5.0
}

/// "1 result for “x”", "3 results for “x”".
public func dropsResultsLabel(count: Int, query: String) -> String {
    count == 1 ? "1 result for “\(query)”" : "\(count) results for “\(query)”"
}
