import Foundation

/// Canonical shareable URLs — every share surface routes through here so a
/// shared link always lands on the matching page of the web app.
///
/// The path shapes are web's `ROUTE_PATHS` (src/lib/index.ts):
///   profile  /profile/:username     post  /post/:postId
///   thread   /post/:postId/thread/:replyId
///   tool     /tool/:id              club  /club/:id
///
/// Before this, iOS shared `lokips.com/@user` (no such route — the SPA
/// catch-all dumped recipients on the social feed) and bare "Check out …"
/// strings with no URL at all (client 2026-08-16, issue 7).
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
