import Foundation

/// Session-scoped stale-while-revalidate cache for user profiles.
///
/// Opening a profile used to block on `GET /users/:username` every single
/// time (~1s even on a fast connection — client 2026-08-16, issue 6). Views
/// now render the cached user instantly and refresh in the background;
/// search results pre-warm the cache so a result → profile tap is instant.
///
/// In-memory only, keyed by lowercase username. Trimmed users (the minimal
/// blocked/private payloads) are cached too — they're what the server wants
/// shown — and `invalidate` clears one entry after mutations that change how
/// the profile renders (block/unblock, follow of a private account).
@MainActor
enum ProfileCache {
    struct Entry {
        let user: User
        let fetchedAt: Date
    }

    private static var entries: [String: Entry] = [:]

    /// How long an entry may serve as fresh with no background refresh at all.
    /// Beyond it the cached user is STILL returned (instant paint), but the
    /// caller is told to revalidate.
    static let freshFor: TimeInterval = 30

    static func cached(_ username: String) -> Entry? {
        entries[key(username)]
    }

    static func store(_ user: User) {
        entries[key(user.username)] = Entry(user: user, fetchedAt: Date())
    }

    /// Bulk pre-warm from any list that carries full users (search results,
    /// suggestions, followers…).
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
