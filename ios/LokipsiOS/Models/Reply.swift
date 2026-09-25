import Foundation

struct Reply: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let postId: String
    var parentReplyId: String?
    let userId: String
    let authorName: String
    let authorHandle: String
    var authorAvatar: String?
    var authorSubscriptionTier: SubscriptionTier?
    var authorIsBot: Bool = false
    var authorBotLabel: String?

    var content: String
    var mentionedUsers: [String]

    var isHidden: Bool
    var hiddenBy: String?

    var timestamp: String
    var createdAt: Int64

    var likes: Int
    var reposts: Int
    var repliesCount: Int = 0
    var saves: Int = 0
    var isLiked: Bool = false
    var isReposted: Bool = false
    var isSaved: Bool = false

    enum CodingKeys: String, CodingKey {
        case id, postId, parentReplyId, userId
        case authorName, authorHandle, authorAvatar, authorSubscriptionTier
        case authorIsBot, authorBotLabel
        case content, mentionedUsers, isHidden, hiddenBy
        case timestamp, createdAt
        case likes, reposts, repliesCount, saves
        case isLiked, isReposted, isSaved
    }
}

extension Reply {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        postId = try c.decode(String.self, forKey: .postId)
        parentReplyId = try c.decodeIfPresent(String.self, forKey: .parentReplyId)
        userId = try c.decode(String.self, forKey: .userId)
        authorName = try c.decode(String.self, forKey: .authorName)
        authorHandle = try c.decode(String.self, forKey: .authorHandle)
        authorAvatar = try c.decodeIfPresent(String.self, forKey: .authorAvatar)
        authorSubscriptionTier = try c.decodeIfPresent(SubscriptionTier.self, forKey: .authorSubscriptionTier)
        authorIsBot = try c.decodeIfPresent(Bool.self, forKey: .authorIsBot) ?? false
        authorBotLabel = try c.decodeIfPresent(String.self, forKey: .authorBotLabel)
        content = try c.decode(String.self, forKey: .content)
        mentionedUsers = try c.decodeIfPresent([String].self, forKey: .mentionedUsers) ?? []
        isHidden = try c.decodeIfPresent(Bool.self, forKey: .isHidden) ?? false
        hiddenBy = try c.decodeIfPresent(String.self, forKey: .hiddenBy)
        timestamp = try c.decode(String.self, forKey: .timestamp)
        createdAt = try c.decode(Int64.self, forKey: .createdAt)
        likes = try c.decode(Int.self, forKey: .likes)
        reposts = try c.decode(Int.self, forKey: .reposts)
        repliesCount = try c.decodeIfPresent(Int.self, forKey: .repliesCount) ?? 0
        saves = try c.decodeIfPresent(Int.self, forKey: .saves) ?? 0
        isLiked = try c.decodeIfPresent(Bool.self, forKey: .isLiked) ?? false
        isReposted = try c.decodeIfPresent(Bool.self, forKey: .isReposted) ?? false
        isSaved = try c.decodeIfPresent(Bool.self, forKey: .isSaved) ?? false
    }
}

extension Reply {
    var authorBotBadgeLabel: String? { BotBadgeText.label(isBot: authorIsBot, label: authorBotLabel) }
}

extension Reply {
    struct Node: Identifiable, Hashable {
        let reply: Reply
        var children: [Node]
        var id: String { reply.id }
    }

    static func tree(from replies: [Reply]) -> [Node] {
        var byParent: [String: [Reply]] = [:]
        var roots: [Reply] = []
        for r in replies {
            if let parent = r.parentReplyId {
                byParent[parent, default: []].append(r)
            } else {
                roots.append(r)
            }
        }
        func build(_ r: Reply) -> Node {
            let kids = (byParent[r.id] ?? [])
                .sorted { $0.createdAt < $1.createdAt }
                .map(build)
            return Node(reply: r, children: kids)
        }
        return roots.sorted { $0.createdAt < $1.createdAt }.map(build)
    }
}

struct ReplyListEnvelope: Decodable {
    let replies: [Reply]
    let nextCursor: String?
}

struct ReplyEnvelope: Decodable {
    let reply: Reply
}

struct CreateReplyPayload: Encodable {
    let content: String
    var parentReplyId: String?
    var mentionedUsers: [String]?
}
