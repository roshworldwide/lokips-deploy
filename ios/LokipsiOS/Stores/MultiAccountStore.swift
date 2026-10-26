import Foundation

struct SavedAccount: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let token: String
    let name: String
    let username: String
    let avatar: String?
    /// The badges last seen for this account (A8). Optional so accounts
    /// saved before this shipped still decode; they pick their badges up the
    /// next time the account is used or the drawer refreshes them.
    var isVerified: Bool?
    var plan: SubscriptionTier?

    var verified: Bool { isVerified ?? false }
    var tier: SubscriptionTier { plan ?? .free }
}

enum MultiAccountStore {
    private static let key = "lokips_accounts"

    private static let clockSkew: TimeInterval = 60

    static var accounts: [SavedAccount] {
        let stored = storedAccounts
        let live = stored.filter { !isKnownExpired($0.token) }
        if live.count != stored.count { write(live) }
        return live
    }

    private static var storedAccounts: [SavedAccount] {
        guard let data = UserDefaults.standard.data(forKey: key) else { return [] }
        return (try? JSONDecoder().decode([SavedAccount].self, from: data)) ?? []
    }

    private static func write(_ list: [SavedAccount]) {
        UserDefaults.standard.set(try? JSONEncoder().encode(list), forKey: key)
    }

    static func upsert(token: String, user: User) {
        var list = accounts.filter { $0.id != user.id }
        list.insert(SavedAccount(id: user.id, token: token, name: user.name,
                                 username: user.username, avatar: user.avatar), at: 0)
        write(list)
    }

    static func remove(_ id: String) { write(accounts.filter { $0.id != id }) }

    static func removeByToken(_ token: String) { write(accounts.filter { $0.token != token }) }

    static func token(for id: String) -> String? { accounts.first { $0.id == id }?.token }

    static func expiry(of token: String) -> Date? {
        let parts = token.split(separator: ".")
        guard parts.count >= 2 else { return nil }
        var base64 = String(parts[1])
            .replacingOccurrences(of: "-", with: "+")
            .replacingOccurrences(of: "_", with: "/")
        base64 += String(repeating: "=", count: (4 - base64.count % 4) % 4)
        guard let data = Data(base64Encoded: base64),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let exp = object["exp"] as? TimeInterval else { return nil }
        return Date(timeIntervalSince1970: exp)
    }

    static func isSessionLive(_ token: String?) -> Bool {
        guard let token, let exp = expiry(of: token) else { return false }
        return exp.timeIntervalSinceNow > clockSkew
    }

    static func hasLiveSession(_ userId: String?) -> Bool {
        guard let userId else { return false }
        return accounts.contains { $0.id == userId && isSessionLive($0.token) }
    }

    /// The login guard: `userId` already has a live session here, the one in
    /// use or a saved one to switch to. Never while signed out: then there's
    /// nothing to switch from or log out of, so a saved session could only
    /// turn its owner away (one the server has since rejected did, until its
    /// JWT expired).
    static func isAlreadyLoggedIn(_ userId: String, activeUserId: String?, activeToken: String?) -> Bool {
        guard let activeUserId else { return false }
        return hasLiveSession(userId) || (userId == activeUserId && isSessionLive(activeToken))
    }

    private static func isKnownExpired(_ token: String) -> Bool {
        guard let exp = expiry(of: token) else { return false }
        return exp.timeIntervalSinceNow <= clockSkew
    }
}
