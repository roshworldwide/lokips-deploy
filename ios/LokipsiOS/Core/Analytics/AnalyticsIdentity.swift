import Foundation

enum AnalyticsIdentity {
    private static let internalUsernames: Set<String> = [
        "qa_reviewer", "lokips", "lokipsofficial", "admin", "test", "demo",
    ]

    private static let internalDomains: Set<String> = [
        "lokips.com", "lenn.co.in",
    ]

    static func isInternal(email: String?, username: String?) -> Bool {
        if let u = username?.lowercased() {
            if internalUsernames.contains(u) { return true }
            if u.hasPrefix("qa_") || u.hasPrefix("qacheck") || u.hasPrefix("test_") { return true }
        }
        if let e = email?.lowercased(), let at = e.lastIndex(of: "@") {
            let domain = String(e[e.index(after: at)...])
            if internalDomains.contains(domain) { return true }
        }
        return false
    }
}

enum AnalyticsLaunch {
    private static let lock = NSLock()
    nonisolated(unsafe) private static var pending: Analytics.SessionSource?

    static func note(_ source: Analytics.SessionSource) {
        lock.lock(); defer { lock.unlock() }
        pending = source
    }

    static func consumeSource() -> Analytics.SessionSource {
        lock.lock(); defer { lock.unlock() }
        defer { pending = nil }
        return pending ?? .cold
    }
}
