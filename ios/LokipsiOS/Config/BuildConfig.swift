import Foundation

/// Build-time configuration sourced from Info.plist (which is itself populated
/// by Lokips.xcconfig at compile time). Keeping the indirection means there's
/// exactly one place in code that knows the API base URL.
enum BuildConfig {
    /// API base URL for this build configuration.
    /// - Debug builds → `http://localhost:4000/api/v1`
    /// - Release builds → `https://api.lokips.com/api/v1`
    static let apiBaseURL: URL = {
        guard
            let raw = Bundle.main.object(forInfoDictionaryKey: "LokipsAPIBaseURL") as? String,
            let url = URL(string: raw)
        else {
            // Falling back here means the xcconfig didn't propagate to
            // Info.plist. Hard-fail in DEBUG so the bug is loud during dev.
            #if DEBUG
            fatalError("LokipsAPIBaseURL missing from Info.plist — check Lokips.xcconfig wiring")
            #else
            return URL(string: "https://api.lokips.com/api/v1")!
            #endif
        }
        return url
    }()

    /// Bundle identifier (com.lokips.ios). Used as APNs topic.
    static let bundleID: String = {
        Bundle.main.bundleIdentifier ?? "com.lokips.ios"
    }()

    /// Build version, e.g. "1.0.0 (1)".
    static let versionString: String = {
        let v = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "?"
        let b = Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "?"
        return "\(v) (\(b))"
    }()

    /// Whether this build was compiled in Debug. Use sparingly — feature
    /// flags are better than scattered #if DEBUG checks.
    static let isDebug: Bool = {
        #if DEBUG
        return true
        #else
        return false
        #endif
    }()
}
