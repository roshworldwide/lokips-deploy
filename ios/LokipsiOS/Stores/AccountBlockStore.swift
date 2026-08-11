import Foundation

/// A blocked/muted account remembered on-device (web parity — the web keeps
/// these in `lokips_blocked_users` / `lokips_muted_users`).
struct BlockedAccount: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let name: String
    let username: String
    let avatar: String?
}

extension BlockedAccount {
    /// Convenience for mirroring server rows (`GET /blocks` / `GET /mutes`).
    init(_ stub: UserStub) {
        self.init(id: stub.id, name: stub.name, username: stub.username, avatar: stub.avatar)
    }
}

/// Client-side blocked + muted account lists (UserDefaults). Used by Settings →
/// Blocked & Muted and to filter the feed.
enum AccountBlockStore {
    private static let blockedKey = "lokips_blocked_users"
    private static let mutedKey = "lokips_muted_users"

    static var blocked: [BlockedAccount] { read(blockedKey) }
    static var muted: [BlockedAccount] { read(mutedKey) }

    static func block(_ a: BlockedAccount) { upsert(a, blockedKey) }
    static func unblock(_ id: String) { remove(id, blockedKey) }
    static func mute(_ a: BlockedAccount) { upsert(a, mutedKey) }
    static func unmute(_ id: String) { remove(id, mutedKey) }

    /// Overwrite the local mirror with server truth from `GET /blocks`.
    static func replaceBlocked(_ list: [BlockedAccount]) { write(list, blockedKey) }
    /// Overwrite the local mirror with server truth from `GET /mutes`.
    static func replaceMuted(_ list: [BlockedAccount]) { write(list, mutedKey) }

    /// Whether a user's content should be hidden (blocked or muted).
    static func isHidden(userId: String) -> Bool {
        blocked.contains { $0.id == userId } || muted.contains { $0.id == userId }
    }

    private static func read(_ key: String) -> [BlockedAccount] {
        guard let data = UserDefaults.standard.data(forKey: key) else { return [] }
        return (try? JSONDecoder().decode([BlockedAccount].self, from: data)) ?? []
    }
    private static func write(_ list: [BlockedAccount], _ key: String) {
        UserDefaults.standard.set(try? JSONEncoder().encode(list), forKey: key)
    }
    private static func upsert(_ a: BlockedAccount, _ key: String) {
        var list = read(key).filter { $0.id != a.id }
        list.insert(a, at: 0)
        write(list, key)
    }
    private static func remove(_ id: String, _ key: String) {
        write(read(key).filter { $0.id != id }, key)
    }
}
