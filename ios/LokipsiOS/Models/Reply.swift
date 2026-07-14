import Foundation

/// Mirrors the reply object returned by `GET /posts/:id/replies` and
/// `POST /posts/:id/replies` in the backend.
struct Reply: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let postId: String
    var parentReplyId: String?
    let userId: String
    let authorName: String
    let authorHandle: String
    var authorAvatar: String?

    var content: String
    var mentionedUsers: [String]

    var isHidden: Bool
    var hiddenBy: String?

    var timestamp: String   // ISO8601
    var createdAt: Int64    // Unix ms

    var likes: Int
    var reposts: Int
    var isLiked: Bool
    var isReposted: Bool
}

extension Reply {
    /// Build a visual tree from a flat reply list using parentReplyId.
    /// Returns top-level replies; nested replies live under .children.
    /// Used by PostDetailView.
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
