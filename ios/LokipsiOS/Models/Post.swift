import Foundation

/// Mirrors the backend `publicPost(...)` serializer in
/// `backend/src/lib/serializers.ts`. Includes counts and viewer state.
///
/// Note: `media` is a `[String]` of URLs in current backend behavior (the
/// serializer JSON.parses `media_json`). If a future post stores media as
/// objects, decode into a richer type. For v1 a string array is sufficient.
struct Post: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let userId: String
    let authorName: String
    let authorHandle: String
    var authorAvatar: String?
    var authorOpenToWork: Bool = false
    var authorIsHiring: Bool = false
    /// Author's paid tier — drives the crown badge in author rows (backend `authorSubscriptionTier`).
    var authorSubscriptionTier: SubscriptionTier = .free

    var content: String
    var media: [String]
    var mediaType: PostMediaType?
    var hashtags: [String]

    var clubId: String?
    var threadId: String?
    var parentId: String?
    var isThreadHead: Bool

    var replySettings: ReplySettings

    /// ISO8601 (`timestamp`) and Unix-ms (`createdAt`). Backend sends both;
    /// we keep both for display vs math.
    var timestamp: String
    var createdAt: Int64

    var likes: Int
    var reposts: Int
    /// Reply count from backend's COUNT(*) on replies. Maps to "Comments".
    var comments: Int
    var shares: Int
    var impressions: Int

    var isLiked: Bool
    var isReposted: Bool
    var isSaved: Bool

    /// Epoch-millis UTC publish time for a queued post; nil once live.
    var scheduledAt: Int64?
    /// True while the post is queued (hidden from feeds until due).
    var isScheduled: Bool = false

    enum CodingKeys: String, CodingKey {
        case id, userId, authorName, authorHandle, authorAvatar
        case authorOpenToWork, authorIsHiring, authorSubscriptionTier
        case content, media, mediaType, hashtags
        case clubId, threadId, parentId, isThreadHead
        case replySettings, timestamp, createdAt
        case likes, reposts, comments, shares, impressions
        case isLiked, isReposted, isSaved
        case scheduledAt, isScheduled
    }
}

extension Post {
    /// Custom decode so fields the backend added later (author flags, tier,
    /// scheduling) fall back to defaults when absent — keeps cached posts and
    /// older fixtures decodable.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        userId = try c.decode(String.self, forKey: .userId)
        authorName = try c.decode(String.self, forKey: .authorName)
        authorHandle = try c.decode(String.self, forKey: .authorHandle)
        authorAvatar = try c.decodeIfPresent(String.self, forKey: .authorAvatar)
        authorOpenToWork = try c.decodeIfPresent(Bool.self, forKey: .authorOpenToWork) ?? false
        authorIsHiring = try c.decodeIfPresent(Bool.self, forKey: .authorIsHiring) ?? false
        authorSubscriptionTier = try c.decodeIfPresent(SubscriptionTier.self, forKey: .authorSubscriptionTier) ?? .free
        content = try c.decode(String.self, forKey: .content)
        media = try c.decode([String].self, forKey: .media)
        mediaType = try c.decodeIfPresent(PostMediaType.self, forKey: .mediaType)
        hashtags = try c.decode([String].self, forKey: .hashtags)
        clubId = try c.decodeIfPresent(String.self, forKey: .clubId)
        threadId = try c.decodeIfPresent(String.self, forKey: .threadId)
        parentId = try c.decodeIfPresent(String.self, forKey: .parentId)
        isThreadHead = try c.decodeIfPresent(Bool.self, forKey: .isThreadHead) ?? false
        replySettings = try c.decode(ReplySettings.self, forKey: .replySettings)
        timestamp = try c.decode(String.self, forKey: .timestamp)
        createdAt = try c.decode(Int64.self, forKey: .createdAt)
        likes = try c.decode(Int.self, forKey: .likes)
        reposts = try c.decode(Int.self, forKey: .reposts)
        comments = try c.decode(Int.self, forKey: .comments)
        shares = try c.decodeIfPresent(Int.self, forKey: .shares) ?? 0
        impressions = try c.decodeIfPresent(Int.self, forKey: .impressions) ?? 0
        isLiked = try c.decodeIfPresent(Bool.self, forKey: .isLiked) ?? false
        isReposted = try c.decodeIfPresent(Bool.self, forKey: .isReposted) ?? false
        isSaved = try c.decodeIfPresent(Bool.self, forKey: .isSaved) ?? false
        scheduledAt = try c.decodeIfPresent(Int64.self, forKey: .scheduledAt)
        isScheduled = try c.decodeIfPresent(Bool.self, forKey: .isScheduled) ?? false
    }
}

struct ReplySettings: Codable, Hashable, Sendable {
    var permission: ReplyPermission
    var canChange: Bool
}

// MARK: - Convenience

extension Post {
    /// Best display URL for the post's hero media (first item), or nil.
    var heroMediaURL: URL? {
        guard let first = media.first, let url = URL(string: first) else { return nil }
        return url
    }

    /// Returns a copy with one engagement count adjusted by `delta`. Used
    /// for optimistic updates without mutating the cached store value
    /// in-place.
    func adjustingLikes(by delta: Int) -> Post {
        var copy = self
        copy.likes = max(0, copy.likes + delta)
        copy.isLiked = delta > 0
        return copy
    }

    func adjustingReposts(by delta: Int) -> Post {
        var copy = self
        copy.reposts = max(0, copy.reposts + delta)
        copy.isReposted = delta > 0
        return copy
    }

    func togglingSaved() -> Post {
        var copy = self
        copy.isSaved.toggle()
        return copy
    }
}

// MARK: - List envelopes

struct PostListEnvelope: Decodable {
    let posts: [Post]
    let nextCursor: String?
}

struct PostEnvelope: Decodable {
    let post: Post
}

// MARK: - Create / update payloads

struct CreatePostPayload: Encodable {
    var content: String
    var media: [String]?
    var mediaType: PostMediaType?
    var clubId: String?
    var threadId: String?
    var parentId: String?
    var isThreadHead: Bool?
    var replyPermission: ReplyPermission?
    /// Epoch-millis UTC — queue the post instead of publishing immediately.
    var scheduledAt: Int64?
}

/// Body for `PATCH /posts/:id`. `scheduledAt` re-schedules a queued post;
/// set `publishNow` to send an explicit `scheduledAt: null` (= publish now).
struct UpdatePostPayload: Encodable {
    var content: String?
    var media: [String]?
    var replyPermission: ReplyPermission?
    var scheduledAt: Int64?
    /// When true, an explicit `"scheduledAt": null` is sent — the backend
    /// publishes the queued post immediately. (A merely-nil `scheduledAt`
    /// is omitted from the JSON and leaves the schedule untouched.)
    var publishNow: Bool = false

    enum CodingKeys: String, CodingKey {
        case content, media, replyPermission, scheduledAt
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encodeIfPresent(content, forKey: .content)
        try c.encodeIfPresent(media, forKey: .media)
        try c.encodeIfPresent(replyPermission, forKey: .replyPermission)
        if publishNow {
            try c.encodeNil(forKey: .scheduledAt)
        } else {
            try c.encodeIfPresent(scheduledAt, forKey: .scheduledAt)
        }
    }
}
