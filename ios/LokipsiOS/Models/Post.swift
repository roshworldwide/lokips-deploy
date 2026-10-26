import Foundation

struct Post: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let userId: String
    let authorName: String
    let authorHandle: String
    var authorAvatar: String?
    var authorSubscriptionTier: SubscriptionTier = .free
    /// Whether the author is verified (C1 of the badge spec). **The server
    /// does not send this yet** — see `docs/verified-badge-backend-todo.md`.
    /// Until it does, this stays false and post headers show no seal, which
    /// is the spec's own fallback.
    var authorIsVerified: Bool = false

    var content: String
    var media: [String]
    var mediaType: PostMediaType?
    /// Parallel to `media` (migration 050), nil entries where unknown, `[]`
    /// from rows written before it. Best-effort: never required.
    var mediaMeta: [MediaDimensions?] = []
    var hashtags: [String]

    var threadId: String?
    var parentId: String?
    var isThreadHead: Bool

    var replySettings: ReplySettings

    var timestamp: String
    var createdAt: Int64

    var likes: Int
    var reposts: Int
    var comments: Int
    var shares: Int
    var impressions: Int

    var isLiked: Bool
    var isReposted: Bool
    var isSaved: Bool

    var scheduledAt: Int64?
    var poll: PostPoll?
    var isScheduled: Bool = false

    enum CodingKeys: String, CodingKey {
        case id, userId, authorName, authorHandle, authorAvatar
        case authorSubscriptionTier, authorIsVerified
        case content, media, mediaType, mediaMeta, hashtags
        case threadId, parentId, isThreadHead
        case replySettings, timestamp, createdAt
        case likes, reposts, comments, shares, impressions
        case isLiked, isReposted, isSaved
        case scheduledAt, isScheduled, poll
    }
}

extension Post {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        userId = try c.decode(String.self, forKey: .userId)
        authorName = try c.decode(String.self, forKey: .authorName)
        authorHandle = try c.decode(String.self, forKey: .authorHandle)
        authorAvatar = try c.decodeIfPresent(String.self, forKey: .authorAvatar)
        authorSubscriptionTier = try c.decodeIfPresent(SubscriptionTier.self, forKey: .authorSubscriptionTier) ?? .free
        authorIsVerified = (try? c.decodeIfPresent(Bool.self, forKey: .authorIsVerified)).flatMap { $0 } ?? false
        content = try c.decode(String.self, forKey: .content)
        media = try c.decode([String].self, forKey: .media)
        mediaType = try c.decodeIfPresent(PostMediaType.self, forKey: .mediaType)
        mediaMeta = LenientMediaDimensions.decodeArray(from: c, forKey: .mediaMeta)
        hashtags = try c.decode([String].self, forKey: .hashtags)
        threadId = try c.decodeIfPresent(String.self, forKey: .threadId)
        parentId = try c.decodeIfPresent(String.self, forKey: .parentId)
        isThreadHead = try c.decodeIfPresent(Bool.self, forKey: .isThreadHead) ?? false
        replySettings = try c.decode(ReplySettings.self, forKey: .replySettings)
        poll = try c.decodeIfPresent(PostPoll.self, forKey: .poll)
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

extension Post {
    var heroMediaURL: URL? {
        guard let first = media.first, let url = URL(string: first) else { return nil }
        return url
    }

    /// A video post, including one from before `mediaType` existed — its
    /// media URL's extension decides (`MediaTypeRule`, the backend's rule too).
    var isVideoPost: Bool {
        MediaTypeRule.isVideo(mediaType: mediaType?.rawValue, firstMediaURL: media.first)
    }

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

struct PostListEnvelope: Decodable {
    let posts: [Post]
    let nextCursor: String?
    /// The Social feed only: the server's clock when it served the batch — the
    /// "N new posts" pill asks for posts after it (`GET /feed/new?since=`).
    var servedAt: Int64?
}

/// `GET /feed/new`: unseen posts that went live after the feed was served,
/// and up to three of their authors — the "N new posts" pill.
struct NewPostsSummary: Decodable, Equatable, Sendable {
    struct Author: Decodable, Equatable, Sendable, Identifiable {
        let id: String
        let name: String
        let username: String
        let avatar: String?
    }
    var count: Int = 0
    var authors: [Author] = []
}

struct PostEnvelope: Decodable {
    let post: Post
}

struct CreatePostPayload: Encodable {
    var content: String
    var media: [String]?
    /// Media spec §2 — parallel to `media`, one entry per item, `nil` where the
    /// size is unknown. Populated from `MediaMetaCache` just before sending;
    /// omitted entirely when nothing was measured, so an unmeasured post encodes
    /// exactly the payload it did before this existed.
    var mediaMeta: [MediaMeta?]?
    var mediaType: PostMediaType?
    var threadId: String?
    var parentId: String?
    var isThreadHead: Bool?
    var replyPermission: ReplyPermission?
    var scheduledAt: Int64?
    var poll: [String]?
}

struct UpdatePostPayload: Encodable {
    var content: String?
    var media: [String]?
    var replyPermission: ReplyPermission?
    var scheduledAt: Int64?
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

struct PostPoll: Codable, Hashable, Sendable {
    var options: [String] = []
    var votes: [Int] = []
    var totalVotes: Int = 0
    var myVote: Int?

    enum CodingKeys: String, CodingKey { case options, votes, totalVotes, myVote }

    init(options: [String], votes: [Int], totalVotes: Int, myVote: Int?) {
        self.options = options
        self.votes = votes
        self.totalVotes = totalVotes
        self.myVote = myVote
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        options = try c.decodeIfPresent([String].self, forKey: .options) ?? []
        votes = try c.decodeIfPresent([Int].self, forKey: .votes) ?? []
        totalVotes = try c.decodeIfPresent(Int.self, forKey: .totalVotes) ?? 0
        myVote = try c.decodeIfPresent(Int.self, forKey: .myVote)
    }

    func share(_ index: Int) -> Double {
        guard totalVotes > 0, index < votes.count else { return 0 }
        return Double(votes[index]) / Double(totalVotes)
    }
}
