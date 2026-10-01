import Foundation
import SwiftUI

@Observable
@MainActor
final class FeedStore {
    var forYou = TabState()
    var following = TabState()
    var trending = TabState()

    private(set) var postsById: [String: Post] = [:]

    private var loggedImpressions: Set<String> = []

    /// Counts the feeds loaded: each refresh replaces the whole feed, and the
    /// feed's rows are rebuilt for it (so a post shown again is reported again).
    private(set) var feedRound = 0

    private var generation = 0

    private let service: PostService

    init(service: PostService = PostService()) {
        self.service = service
    }

    /// One server-built feed (at most 20 posts). There is no load-more: the
    /// user refreshes for a new feed, and posts they've seen drop out of it.
    struct TabState {
        var postIds: [String] = []
        var isRefreshing: Bool = false
        var error: APIError?
    }

    func post(for id: String) -> Post? { postsById[id] }

    func reset() {
        backgroundedAt = nil
        newFeedDue = false
        generation += 1
        forYou = TabState()
        following = TabState()
        trending = TabState()
        postsById = [:]
        loggedImpressions = []
    }

    func posts(_ kind: PostService.FeedKind) -> [Post] {
        state(kind).postIds.compactMap { postsById[$0] }
    }

    /// "A new feed after more than 2 minutes away." Away is out of the app:
    /// from going to the background to being active again. Time on another
    /// page or tab of the app never counts (coming back from a post keeps the
    /// feed), and neither does .inactive on its own (Control Center, a system
    /// alert). The phases come from the app (LokipsApp), which sees them
    /// whichever screen is showing.
    static let awayLimit: TimeInterval = 120

    /// When the app went to the background; nil while it's in front.
    private var backgroundedAt: Date?

    /// Back after more than `awayLimit` out of the app: the Social feed loads
    /// a new feed now if it's on screen, or else the next time it is.
    private(set) var newFeedDue = false

    func scenePhaseChanged(to phase: ScenePhase, at now: Date = Date()) {
        switch phase {
        case .background:
            if backgroundedAt == nil { backgroundedAt = now }
        case .active:
            if let since = backgroundedAt, now.timeIntervalSince(since) > Self.awayLimit {
                newFeedDue = true
            }
            backgroundedAt = nil
        case .inactive:
            break
        @unknown default:
            break
        }
    }

    /// Asked when the feed is on screen: load a new feed if none is loaded
    /// yet (a cold start, a new account) or the app is back after more than
    /// 2 minutes away. Asking clears the "away" flag.
    func takeNewFeedDue(_ kind: PostService.FeedKind) -> Bool {
        let due = newFeedDue
        newFeedDue = false
        return due || state(kind).postIds.isEmpty
    }

    func refresh(_ kind: PostService.FeedKind) async {
        // Each request builds a whole new feed; a second one while one is in
        // flight (open and foreground both fire at launch) would swap the list twice.
        var s = state(kind)
        guard !s.isRefreshing else { return }
        let gen = generation
        s.isRefreshing = true
        s.error = nil
        setState(s, for: kind)
        await Analytics.shared.track(.feedRefreshed, ["source": .string(kind.analyticsSource)])
        // Reset meanwhile (signed out, or another account): this load is
        // dropped, so don't ask. After a 401 it would go out without a token
        // and bring back an anonymous feed.
        guard gen == generation else { return }

        do {
            let (posts, _) = try await service.feed(
                kind, cursor: nil, limit: 20, seed: UUID().uuidString
            )
            guard gen == generation else { return }
            mergePosts(posts)
            ImagePrefetch.warm(posts.flatMap { post -> [URL] in
                var urls: [URL] = []
                if let hero = post.heroMediaURL { urls.append(hero) }
                if let avatar = post.authorAvatar, let url = URL(string: avatar) { urls.append(url) }
                return urls
            })
            var newState = state(kind)
            newState.postIds = posts.map(\.id)
            newState.isRefreshing = false
            setState(newState, for: kind)
            // A new feed: its posts are reported afresh. The server's fallback
            // (nothing unseen left) serves least recently shown first, so a post
            // shown again must move its last-seen time.
            loggedImpressions = []
            feedRound += 1
        } catch let err as APIError {
            guard gen == generation else { return }
            var newState = state(kind)
            newState.error = err
            newState.isRefreshing = false
            setState(newState, for: kind)
        } catch {
            guard gen == generation else { return }
            var newState = state(kind)
            newState.error = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
            newState.isRefreshing = false
            setState(newState, for: kind)
        }
    }

    func toggleLike(_ id: String) async {
        guard let current = postsById[id] else { return }
        let gen = generation
        let next = !current.isLiked
        postsById[id] = current.adjustingLikes(by: next ? 1 : -1)
        if next { Haptics.lightTap() }
        do {
            if next { try await service.like(id) }
            else { try await service.unlike(id) }
            await Analytics.shared.track(next ? .postLiked : .postUnliked, ["post_id": .string(id)])
        } catch {
            if gen == generation { postsById[id] = current }
        }
    }

    func toggleRepost(_ id: String) async {
        guard let current = postsById[id] else { return }
        let gen = generation
        let next = !current.isReposted
        postsById[id] = current.adjustingReposts(by: next ? 1 : -1)
        if next { Haptics.lightTap() }
        do {
            if next { try await service.repost(id) }
            else { try await service.unrepost(id) }
        } catch {
            if gen == generation { postsById[id] = current }
        }
    }

    func toggleSave(_ id: String) async {
        guard let current = postsById[id] else { return }
        let gen = generation
        let next = !current.isSaved
        postsById[id] = current.togglingSaved()
        do {
            if next { try await service.save(id) }
            else { try await service.unsave(id) }
        } catch {
            if gen == generation { postsById[id] = current }
        }
    }

    func cache(_ posts: [Post]) {
        mergePosts(posts)
    }

    func adjustComments(_ id: String, by delta: Int) {
        guard var post = postsById[id] else { return }
        post.comments = max(0, post.comments + delta)
        postsById[id] = post
    }

    func prepend(_ post: Post, into kind: PostService.FeedKind = .forYou) {
        postsById[post.id] = post
        var s = state(kind)
        s.postIds.removeAll(where: { $0 == post.id })
        s.postIds.insert(post.id, at: 0)
        setState(s, for: kind)
    }

    func remove(_ id: String) {
        postsById.removeValue(forKey: id)
        for kind in [PostService.FeedKind.forYou, .following, .trending] {
            var s = state(kind)
            s.postIds.removeAll(where: { $0 == id })
            setState(s, for: kind)
        }
    }

    /// Tells the server this post was on screen, once per feed (a refresh
    /// starts over). The server leaves viewed posts out of later feeds, so a
    /// failed report is forgotten and retried the next time the post shows.
    func recordImpression(_ id: String) async {
        guard !loggedImpressions.contains(id) else { return }
        loggedImpressions.insert(id)
        let gen = generation
        if await !service.logImpression(id), gen == generation {
            loggedImpressions.remove(id)
        }
    }

    private func mergePosts(_ posts: [Post]) {
        for p in posts {
            if let existing = postsById[p.id] {
                var merged = p
                merged.isLiked = existing.isLiked
                merged.isReposted = existing.isReposted
                merged.isSaved = existing.isSaved
                postsById[p.id] = merged
            } else {
                postsById[p.id] = p
            }
        }
    }

    private func state(_ kind: PostService.FeedKind) -> TabState {
        switch kind {
        case .forYou:     return forYou
        case .following:  return following
        case .trending:   return trending
        }
    }

    private func setState(_ s: TabState, for kind: PostService.FeedKind) {
        switch kind {
        case .forYou:     forYou = s
        case .following:  following = s
        case .trending:   trending = s
        }
    }
}

private struct FeedStoreKey: @preconcurrency EnvironmentKey {
    @MainActor static let defaultValue = FeedStore()
}

extension EnvironmentValues {
    var feedStore: FeedStore {
        get { self[FeedStoreKey.self] }
        set { self[FeedStoreKey.self] = newValue }
    }
}
