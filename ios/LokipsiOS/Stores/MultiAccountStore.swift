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

    static var accounts: [SavedAccount] {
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
}
