import Foundation

enum ShareLinks {
    static let base = URL(string: "https://www.lokips.com")!

    static func profile(_ username: String) -> URL {
        base.appendingPathComponent("profile").appendingPathComponent(username)
    }

    static func post(_ postId: String) -> URL {
        base.appendingPathComponent("post").appendingPathComponent(postId)
    }

    static func replyThread(postId: String, replyId: String) -> URL {
        post(postId).appendingPathComponent("thread").appendingPathComponent(replyId)
    }

    static func tool(_ idOrSlug: String) -> URL {
        base.appendingPathComponent("tool").appendingPathComponent(idOrSlug)
    }

    static func club(_ idOrSlug: String) -> URL {
        base.appendingPathComponent("club").appendingPathComponent(idOrSlug)
    }
}
