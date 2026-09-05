import Foundation
import SwiftUI

/// Shared cache for the three feed tabs (For You / Following / Trending) +
/// engagement state. Lives at the App level via Environment so multiple
/// screens (Feed, Profile, Saved, HashtagFeed) share the same single source
/// of truth for any given post.
///
/// Why a store and not per-view models: an optimistic like in Feed should
/// reflect in Profile and PostDetail of the same post. Without a shared
/// store you get stale counts across tabs (which was the web bug R14
/// before we fixed it).
@Observable
@MainActor
final class FeedStore {
    // Per-tab state
    var forYou = TabState()
    var following = TabState()
    var trending = TabState()

    /// Authoritative cached post-by-id. Cards bind to `store.post(for:)`.
    /// Optimistic mutations update this dictionary so every surface sees
    /// the change.
    private(set) var postsById: [String: Post] = [:]

    /// Posts whose impression has already been logged this session (don't
    /// double-count).
    private var loggedImpressions: Set<String> = []

    /// Bumped by `reset()`. Async work captures it before awaiting the network
    /// and discards its result if it changed — otherwise a request fired for
    /// account A could complete AFTER an account switch and paint A's posts
    /// (with A's isLiked/isSaved flags) into B's freshly-reset store.
    private var generation = 0

    private let service: PostService

    init(service: PostService = PostService()) {
        self.service = service
    }

    // MARK: - Public

    struct TabState {
        var postIds: [String] = []
        var nextCursor: String?
        var isLoading: Bool = false
        var isRefreshing: Bool = false
        var error: APIError?
        var hasMore: Bool = true
    }

    func post(for id: String) -> Post? { postsById[id] }

    /// Wipe every piece of account-scoped state back to a cold-launch blank:
    /// all three tab lists, the post cache (posts carry the VIEWER's
    /// isLiked/isReposted/isSaved flags, so they must never survive an account
    /// switch), and the impression-dedup set (the next account's views are new
    /// impressions). Called on account switch and sign-out (client 2026-08-18,
    /// issue 1: User B saw User A's cached feed).
    func reset() {
        lastFullRefreshAt = .distantPast
        generation += 1
        forYou = TabState()
        following = TabState()
        trending = TabState()
        postsById = [:]
        loggedImpressions = []
    }

    /// Returns the live array of posts for a tab in display order.
    func posts(_ kind: PostService.FeedKind) -> [Post] {
        state(kind).postIds.compactMap { postsById[$0] }
    }

    // MARK: - Fetching

    /// When the last FULL refresh ran (any tab) — app-level, so view
    /// recreation (tab switches, back-navigation) can tell a genuinely stale
    /// feed from one that was just refreshed (client 2026-08-17: returning to
    /// Social must NOT refresh).
    private(set) var lastFullRefreshAt = Date.distantPast

    func refresh(_ kind: PostService.FeedKind) async {
        let gen = generation
        await Analytics.shared.track(.feedRefreshed, ["source": .string(kind.analyticsSource)])
        var s = state(kind)
        s.isRefreshing = true
        s.error = nil
        setState(s, for: kind)

        do {
            // Fresh seed per refresh → a different random sample every time
            // ("random shuffling"); the cursor carries the seed so load-more
            // continues THIS shuffle.
            let (posts, cursor) = try await service.feed(
                kind, cursor: nil, limit: 20, seed: UUID().uuidString
            )
            // The store was reset (account switch) while this request was in
            // flight — the response belongs to the previous account. Drop it.
            guard gen == generation else { return }
            mergePosts(posts)
            var newState = state(kind)
            newState.postIds = posts.map(\.id)
            newState.nextCursor = cursor
            newState.hasMore = cursor != nil
            newState.isRefreshing = false
            setState(newState, for: kind)
            lastFullRefreshAt = Date()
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

    func loadMore(_ kind: PostService.FeedKind) async {
        let gen = generation
        var s = state(kind)
        guard s.hasMore, !s.isLoading, !s.isRefreshing, let cursor = s.nextCursor else { return }
        s.isLoading = true
        setState(s, for: kind)
        do {
            let (posts, nextCursor) = try await service.feed(kind, cursor: cursor, limit: 20)
            guard gen == generation else { return }
            mergePosts(posts)
            // Prefetch this page's images so they're warm before they scroll in.
            ImagePrefetch.warm(posts.flatMap { post -> [URL] in
                var urls: [URL] = []
                if let hero = post.heroMediaURL { urls.append(hero) }
                if let avatar = post.authorAvatar, let url = URL(string: avatar) { urls.append(url) }
                return urls
            })
            var newState = state(kind)
            // Append, dedupe by id.
            let existing = Set(newState.postIds)
            newState.postIds.append(contentsOf: posts.map(\.id).filter { !existing.contains($0) })
            newState.nextCursor = nextCursor
            newState.hasMore = nextCursor != nil
            newState.isLoading = false
            setState(newState, for: kind)
        } catch let err as APIError {
            guard gen == generation else { return }
            var newState = state(kind)
            newState.error = err
            newState.isLoading = false
            setState(newState, for: kind)
        } catch {
            guard gen == generation else { return }
            var newState = state(kind)
            newState.isLoading = false
            setState(newState, for: kind)
        }
    }

    // MARK: - Mutations (optimistic)

    func toggleLike(_ id: String) async {
        guard let current = postsById[id] else { return }
        let gen = generation
        let next = !current.isLiked
        postsById[id] = current.adjustingLikes(by: next ? 1 : -1)
        if next { Haptics.lightTap() }
        do {
            if next { try await service.like(id) }
            else { try await service.unlike(id) }
            // After the server confirms, not on the optimistic flip: a tap
            // that rolls back below must not be reported as a like.
            await Analytics.shared.track(next ? .postLiked : .postUnliked, ["post_id": .string(id)])
        } catch {
            // Rollback on failure — unless the store was reset mid-flight
            // (account switch): re-inserting the OLD account's copy would let
            // `mergePosts` later carry its engagement flags onto the new
            // account's view of the same post.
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

    /// Seed posts into the single-source-of-truth cache without assigning them
    /// to a tab. Used by PostDetail / HashtagFeed / Profile so their cards read
    /// the same authoritative `postsById` (keeping engagement in sync
    /// everywhere).
    func cache(_ posts: [Post]) {
        mergePosts(posts)
    }

    /// Adjust a cached post's reply ("comments") count — called after a reply
    /// is successfully submitted so the feed card's count updates immediately
    /// instead of waiting for the next refresh.
    func adjustComments(_ id: String, by delta: Int) {
        guard var post = postsById[id] else { return }
        post.comments = max(0, post.comments + delta)
        postsById[id] = post
    }

    /// Poll page 1 WITHOUT touching tab order/scroll: fetches the newest page,
    /// merges it into the SSOT cache, and returns the posts not already in the
    /// tab. Used by the feed's background "new posts" poll — the caller buffers
    /// them behind a pill instead of yanking the list.
    func peekNewPosts(_ kind: PostService.FeedKind) async throws -> [Post] {
        let gen = generation
        let (posts, _) = try await service.feed(kind, cursor: nil, limit: 20)
        // Reset raced the poll (account switch) — don't merge the previous
        // account's posts into the fresh store.
        guard gen == generation else { return [] }
        mergePosts(posts)
        let known = Set(state(kind).postIds)
        return posts.filter { !known.contains($0.id) }
    }

    /// Prepend a batch of posts (buffered "new posts"), preserving their order.
    func prependAll(_ posts: [Post], into kind: PostService.FeedKind = .forYou) {
        guard !posts.isEmpty else { return }
        mergePosts(posts)
        let ids = posts.map(\.id)
        let idSet = Set(ids)
        var s = state(kind)
        s.postIds = ids + s.postIds.filter { !idSet.contains($0) }
        setState(s, for: kind)
    }

    /// Insert a freshly-created post at the top of the For You feed. Used by
    /// ComposePostView after a successful post.
    func prepend(_ post: Post, into kind: PostService.FeedKind = .forYou) {
        postsById[post.id] = post
        var s = state(kind)
        s.postIds.removeAll(where: { $0 == post.id })
        s.postIds.insert(post.id, at: 0)
        setState(s, for: kind)
    }

    /// Remove a post from every tab (called after successful delete).
    func remove(_ id: String) {
        postsById.removeValue(forKey: id)
        for kind in [PostService.FeedKind.forYou, .following, .trending] {
            var s = state(kind)
            s.postIds.removeAll(where: { $0 == id })
            setState(s, for: kind)
        }
    }

    // MARK: - Impressions

    /// Call once per post as it scrolls into view. Idempotent per session.
    func recordImpression(_ id: String) async {
        guard !loggedImpressions.contains(id) else { return }
        loggedImpressions.insert(id)
        await service.logImpression(id)
    }

    // MARK: - Internals

    private func mergePosts(_ posts: [Post]) {
        for p in posts {
            // If the post already exists with optimistic state, keep that
            // state's `isLiked/isReposted/isSaved` but overwrite counts from
            // the server (the server is authoritative on totals).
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

// MARK: - Environment plumbing

private struct FeedStoreKey: EnvironmentKey {
    @MainActor static let defaultValue = FeedStore()
}

extension EnvironmentValues {
    var feedStore: FeedStore {
        get { self[FeedStoreKey.self] }
        set { self[FeedStoreKey.self] = newValue }
    }
}
