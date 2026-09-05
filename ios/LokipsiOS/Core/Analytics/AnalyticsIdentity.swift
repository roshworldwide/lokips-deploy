import Foundation

/// Decides the spec's `is_internal` flag — "true for staff and seeded
/// accounts" — which weekly reports filter out.
///
/// Kept as a pure function so it is testable and so the rule lives in one
/// place: getting this wrong quietly inflates every number in the report,
/// and it is the kind of thing nobody re-checks once it looks plausible.
enum AnalyticsIdentity {
    /// Handles used by QA and the seeded demo data.
    private static let internalUsernames: Set<String> = [
        "qa_reviewer", "lokips", "lokipsofficial", "admin", "test", "demo",
    ]

    /// Company domains whose accounts are staff.
    private static let internalDomains: Set<String> = [
        "lokips.com", "lenn.co.in",
    ]

    static func isInternal(email: String?, username: String?) -> Bool {
        if let u = username?.lowercased() {
            if internalUsernames.contains(u) { return true }
            // Seeded accounts from the QA harness: qa_reviewer, qacheck123…
            if u.hasPrefix("qa_") || u.hasPrefix("qacheck") || u.hasPrefix("test_") { return true }
        }
        if let e = email?.lowercased(), let at = e.lastIndex(of: "@") {
            let domain = String(e[e.index(after: at)...])
            if internalDomains.contains(domain) { return true }
        }
        return false
    }
}

/// Remembers how the app was brought to the foreground so `session_started`
/// can report `cold`, `notif` or `deep_link` rather than always saying `cold`.
///
/// A notification tap and a Universal Link both activate the scene, and the
/// scene-phase callback cannot tell why on its own — whoever handled the tap
/// records it here first, and the session consumes it.
enum AnalyticsLaunch {
    private static let lock = NSLock()
    nonisolated(unsafe) private static var pending: Analytics.SessionSource?

    static func note(_ source: Analytics.SessionSource) {
        lock.lock(); defer { lock.unlock() }
        pending = source
    }

    /// Returns the recorded source once, then falls back to `cold`.
    static func consumeSource() -> Analytics.SessionSource {
        lock.lock(); defer { lock.unlock() }
        defer { pending = nil }
        return pending ?? .cold
    }
}
