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

    /// Search rows, so a profile opened from them has something to show at
    /// once. Only fills gaps: a search row carries no counts (`followers` reads
    /// 0) and nothing viewer-relative, so it never replaces a profile that was
    /// fetched or followed — search re-runs when you come back to it, and a
    /// revisit then opened on "0 Followers" until the refetch landed.
    static func warm(_ users: [User]) {
        for u in users where entries[key(u.username)] == nil { store(u) }
    }

    /// A follow change the server just confirmed (`AuthStore.setFollowing`):
    /// the cached profile of `userId` takes it on, so the next visit doesn't
    /// open on the state from before the tap. `followers` is the server's count
    /// when it sent one; otherwise the count moves by one, and only if this
    /// entry didn't already reflect the change — `delta` is what the session's
    /// own list says changed, used when the entry can't tell.
    static func noteFollow(of userId: String, following: Bool, requested: Bool, followers: Int?, delta: Int) {
        for (key, entry) in entries where entry.user.id == userId {
            var user = entry.user
            if let followers {
                user.followers = max(0, followers)
            } else {
                let change = user.isFollowing.map { $0 == following ? 0 : (following ? 1 : -1) } ?? delta
                user.followers = max(0, user.followers + change)
            }
            user.isFollowing = following
            user.isFollowRequested = requested
            entries[key] = Entry(user: user, fetchedAt: entry.fetchedAt)
        }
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
