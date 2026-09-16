import Foundation

/// One signed-in account remembered on-device (web `multiAccountStore` parity).
struct SavedAccount: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let token: String
    let name: String
    let username: String
    let avatar: String?
}

/// Local multi-account list (no server-side account registry — switching just
/// swaps the active JWT and re-bootstraps). Persisted to UserDefaults as JSON,
/// mirroring the web's `lokips_accounts` localStorage key.
enum MultiAccountStore {
    private static let key = "lokips_accounts"

    /// A token this close to expiry counts as already dead. The bias is
    /// deliberate: being wrong here must let someone sign in again, never lock
    /// them out.
    private static let clockSkew: TimeInterval = 60

    /// Remembered accounts, minus any whose token has expired.
    ///
    /// An expired JWT can never be revived, so its row is not a session any
    /// more — dropping it here is what stops "already logged in on this
    /// device" from blocking the owner after the ~12–14 day auto-logout. A
    /// token we cannot read is KEPT (we can't prove it is dead) but never
    /// counts as live, so it can't lock anyone out either.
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

    /// Add or refresh an account, floating it to the top (most recent first).
    static func upsert(token: String, user: User) {
        var list = accounts.filter { $0.id != user.id }
        list.insert(SavedAccount(id: user.id, token: token, name: user.name,
                                 username: user.username, avatar: user.avatar), at: 0)
        write(list)
    }

    static func remove(_ id: String) { write(accounts.filter { $0.id != id }) }

    /// Drop the row holding a specific (dead) token — used by forceSignOut so
    /// a revoked session can't be replayed from the account switcher.
    static func removeByToken(_ token: String) { write(accounts.filter { $0.token != token }) }

    static func token(for id: String) -> String? { accounts.first { $0.id == id }?.token }

    // MARK: - Session liveness

    /// `exp` from a JWT payload, or nil when the token isn't a readable JWT.
    static func expiry(of token: String) -> Date? {
        let parts = token.split(separator: ".")
        guard parts.count >= 2 else { return nil }
        var base64 = String(parts[1])
            .replacingOccurrences(of: "-", with: "+")
            .replacingOccurrences(of: "_", with: "/")
        // Base64URL drops the padding JSONDecoder's Data(base64Encoded:) wants.
        base64 += String(repeating: "=", count: (4 - base64.count % 4) % 4)
        guard let data = Data(base64Encoded: base64),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let exp = object["exp"] as? TimeInterval else { return nil }
        return Date(timeIntervalSince1970: exp)
    }

    /// Is this token a LIVE session on this device?
    ///
    /// Only a readable, unexpired JWT counts. An expired one — the ~12–14 day
    /// auto-logout — is a logged-OUT account, and so is a token we cannot
    /// read. Callers use this instead of "is the account in the list?", which
    /// was the bug: the row outlived the token, and "already logged in on this
    /// device" then locked the owner out of their own account.
    static func isSessionLive(_ token: String?) -> Bool {
        guard let token, let exp = expiry(of: token) else { return false }
        return exp.timeIntervalSinceNow > clockSkew
    }

    /// True when `userId` has a stored session on this device that is still live.
    static func hasLiveSession(_ userId: String?) -> Bool {
        guard let userId else { return false }
        return accounts.contains { $0.id == userId && isSessionLive($0.token) }
    }

    /// Known-dead: a JWT we can read whose expiry has passed.
    private static func isKnownExpired(_ token: String) -> Bool {
        guard let exp = expiry(of: token) else { return false }
        return exp.timeIntervalSinceNow <= clockSkew
    }
}
