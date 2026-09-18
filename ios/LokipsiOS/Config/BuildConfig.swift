import Foundation

enum BuildConfig {
    static let apiBaseURL: URL = {
        guard
            let raw = Bundle.main.object(forInfoDictionaryKey: "LokipsAPIBaseURL") as? String,
            let url = URL(string: raw)
        else {
            #if DEBUG
            fatalError("LokipsAPIBaseURL missing from Info.plist — check Lokips.xcconfig wiring")
            #else
            return URL(string: "https://api.lokips.com/api/v1")!
            #endif
        }
        return url
    }()

    static let webBaseURL: URL = {
        let host = apiBaseURL.host ?? ""
        if host.contains("localhost") || host.contains("127.0.0.1") {
            return URL(string: "http://localhost:8080")!
        }
        return URL(string: "https://lokips.com")!
    }()

    static let bundleID: String = {
        Bundle.main.bundleIdentifier ?? "com.lokips.ios"
    }()

    static let versionString: String = {
        let v = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "?"
        let b = Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "?"
        return "\(v) (\(b))"
    }()

    static let purchasesEnabled = false

    static let isDebug: Bool = {
        #if DEBUG
        return true
        #else
        return false
        #endif
    }()
}
