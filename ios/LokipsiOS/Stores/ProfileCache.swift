import Foundation

@MainActor
enum ProfileCache {
    struct Entry {
        let user: User
        let fetchedAt: Date
    }

    private static var entries: [String: Entry] = [:]

    static let freshFor: TimeInterval = 30

    static func cached(_ username: String) -> Entry? {
        entries[key(username)]
    }

    static func store(_ user: User) {
        entries[key(user.username)] = Entry(user: user, fetchedAt: Date())
    }

    static func warm(_ users: [User]) {
        for u in users { store(u) }
    }

    static func invalidate(_ username: String) {
        entries.removeValue(forKey: key(username))
    }

    static func removeAll() {
        entries.removeAll()
    }

    private static func key(_ username: String) -> String {
        username.lowercased()
    }
}
