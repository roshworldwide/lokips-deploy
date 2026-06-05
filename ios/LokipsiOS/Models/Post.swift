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
}

struct UpdatePostPayload: Encodable {
    var content: String?
    var media: [String]?
    var replyPermission: ReplyPermission?
}
