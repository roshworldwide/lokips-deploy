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

    /// Web app URL, derived from the API host. Used for flows that only exist on
    /// the web (e.g. publishing a tool to the Web Network).
    static let webBaseURL: URL = {
        let host = apiBaseURL.host ?? ""
        if host.contains("localhost") || host.contains("127.0.0.1") {
            return URL(string: "http://localhost:8080")!
        }
        return URL(string: "https://lokips.com")!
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

    /// App Store Guideline 3.1.1: selling digital goods (Premium subscription,
    /// job credits, ad-campaign funding) through a non-StoreKit processor inside
    /// the app is rejected. For v1 we DISABLE in-app purchasing of digital goods
    /// (Option B): tiers/credits/campaigns are shown read-only; web-purchased
    /// entitlements still work. StoreKit 2 IAP is the planned fast-follow.
    /// NOTE: physical/in-person Services (consultations, dev work, etc.) are
    /// real-world services (Guideline 3.1.5(a)) and keep their payment flow —
    /// this flag does NOT gate those.
    static let purchasesEnabled = false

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
