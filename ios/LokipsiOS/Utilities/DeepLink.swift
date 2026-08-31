import Foundation

/// A shared Lokips URL resolved to an in-app destination.
///
/// Universal Links: a `https://lokips.com/...` link tapped in WhatsApp, Mail or
/// Safari opens the APP instead of the browser. Before this, every shared link
/// bounced the recipient to the website even with Lokips installed — the app
/// declared no associated domain and handled no incoming URL at all.
///
/// The shapes mirror `ShareLinks` (what we emit) plus the forms the web app and
/// older shares produce, so a link from any surface resolves:
///
///   /post/:id                      → post
///   /post/:id/thread/:replyId      → post (opens the thread's post)
///   /profile/:username             → profile
///   /@username                     → profile   (web's short form)
///   /tool/:idOrSlug                → tool
///   /club/:idOrSlug                → club
///
/// Anything else — marketing pages, unknown paths — deliberately returns nil so
/// the system falls back to opening the website, which is the correct behaviour
/// for a page the app has no screen for.
enum DeepLink: Equatable {
    case post(String)
    case profile(String)
    case tool(String)
    case club(String)

    /// Hosts we claim. Must stay in step with the `applinks:` entitlement in
    /// project.yml and the AASA file served from the web app.
    static let hosts: Set<String> = ["lokips.com", "www.lokips.com"]

    /// Resolve an incoming URL, or nil to let the system open it in a browser.
    static func parse(_ url: URL) -> DeepLink? {
        guard let host = url.host?.lowercased(), hosts.contains(host) else { return nil }
        // Drop empty segments so "/post//x" and trailing slashes behave.
        let parts = url.path.split(separator: "/").map(String.init).filter { !$0.isEmpty }
        guard let first = parts.first else { return nil }

        switch first.lowercased() {
        case "post":
            // /post/:id and /post/:id/thread/:replyId both land on the post.
            guard parts.count >= 2, !parts[1].isEmpty else { return nil }
            return .post(parts[1])

        case "profile":
            guard parts.count >= 2 else { return nil }
            return profile(fromHandle: parts[1])

        case "tool":
            guard parts.count >= 2, !parts[1].isEmpty else { return nil }
            return .tool(parts[1])

        case "club":
            guard parts.count >= 2, !parts[1].isEmpty else { return nil }
            return .club(parts[1])

        default:
            // Web's short profile form: /@username
            if first.hasPrefix("@"), parts.count == 1 {
                return profile(fromHandle: String(first.dropFirst()))
            }
            return nil
        }
    }

    /// Usernames are shared both bare and @-prefixed; normalise to bare.
    private static func profile(fromHandle raw: String) -> DeepLink? {
        let handle = raw.hasPrefix("@") ? String(raw.dropFirst()) : raw
        guard !handle.isEmpty else { return nil }
        return .profile(handle)
    }
}
