import Foundation

struct BlockedAccount: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let name: String
    let username: String
    let avatar: String?
    var botBadgeLabel: String?
}

extension BlockedAccount {
    init(_ stub: UserStub) {
        self.init(id: stub.id, name: stub.name, username: stub.username, avatar: stub.avatar,
                  botBadgeLabel: stub.botBadgeLabel)
    }
}

enum AccountBlockStore {
    private static let blockedKey = "lokips_blocked_users"
    private static let mutedKey = "lokips_muted_users"

    static var blocked: [BlockedAccount] { read(blockedKey) }
    static var muted: [BlockedAccount] { read(mutedKey) }

    static func block(_ a: BlockedAccount) { upsert(a, blockedKey) }
    static func unblock(_ id: String) { remove(id, blockedKey) }
    static func mute(_ a: BlockedAccount) { upsert(a, mutedKey) }
    static func unmute(_ id: String) { remove(id, mutedKey) }

    static func replaceBlocked(_ list: [BlockedAccount]) { write(list, blockedKey) }
    static func replaceMuted(_ list: [BlockedAccount]) { write(list, mutedKey) }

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
