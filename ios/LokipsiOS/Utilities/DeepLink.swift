import Foundation

enum DeepLink: Equatable {
    case post(String)
    case profile(String)
    case tool(String)

    static let hosts: Set<String> = ["lokips.com", "www.lokips.com"]

    /// A link waiting for the screen that can open it. One that launches the app can arrive before `MainTabView`
    /// exists, even with the session already signed in, so posting it to whoever's listening would lose it.
    /// In memory only: it belongs to this launch.
    @MainActor static var pending: URL?

    static func parse(_ url: URL) -> DeepLink? {
        guard let host = url.host?.lowercased(), hosts.contains(host) else { return nil }
        let parts = url.path.split(separator: "/").map(String.init).filter { !$0.isEmpty }
        guard let first = parts.first else { return nil }

        switch first.lowercased() {
        case "post":
            guard parts.count >= 2, !parts[1].isEmpty else { return nil }
            return .post(parts[1])

        case "profile":
            guard parts.count >= 2 else { return nil }
            return profile(fromHandle: parts[1])

        case "tool":
            guard parts.count >= 2, !parts[1].isEmpty else { return nil }
            return .tool(parts[1])

        default:
            if first.hasPrefix("@"), parts.count == 1 {
                return profile(fromHandle: String(first.dropFirst()))
            }
            return nil
        }
    }

    private static func profile(fromHandle raw: String) -> DeepLink? {
        let handle = raw.hasPrefix("@") ? String(raw.dropFirst()) : raw
        guard !handle.isEmpty else { return nil }
        return .profile(handle)
    }
}
