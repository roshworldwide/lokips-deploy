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

    private var generation = 0

    private let service: PostService

    init(service: PostService = PostService()) {
        self.service = service
    }

    struct TabState {
        var postIds: [String] = []
        var nextCursor: String?
        var isLoading: Bool = false
        var isRefreshing: Bool = false
        var error: APIError?
        var hasMore: Bool = true
    }

    func post(for id: String) -> Post? { postsById[id] }

    func reset() {
        lastFullRefreshAt = .distantPast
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

    private(set) var lastFullRefreshAt = Date.distantPast

    func refresh(_ kind: PostService.FeedKind) async {
        let gen = generation
        await Analytics.shared.track(.feedRefreshed, ["source": .string(kind.analyticsSource)])
        var s = state(kind)
        s.isRefreshing = true
        s.error = nil
        setState(s, for: kind)

        do {
            let (posts, cursor) = try await service.feed(
                kind, cursor: nil, limit: 20, seed: UUID().uuidString
            )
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
            ImagePrefetch.warm(posts.flatMap { post -> [URL] in
                var urls: [URL] = []
                if let hero = post.heroMediaURL { urls.append(hero) }
                if let avatar = post.authorAvatar, let url = URL(string: avatar) { urls.append(url) }
                return urls
            })
            var newState = state(kind)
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

    func peekNewPosts(_ kind: PostService.FeedKind) async throws -> [Post] {
        let gen = generation
        let (posts, _) = try await service.feed(kind, cursor: nil, limit: 20)
        guard gen == generation else { return [] }
        mergePosts(posts)
        let known = Set(state(kind).postIds)
        return posts.filter { !known.contains($0.id) }
    }

    func prependAll(_ posts: [Post], into kind: PostService.FeedKind = .forYou) {
        guard !posts.isEmpty else { return }
        mergePosts(posts)
        let ids = posts.map(\.id)
        let idSet = Set(ids)
        var s = state(kind)
        s.postIds = ids + s.postIds.filter { !idSet.contains($0) }
        setState(s, for: kind)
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

    func recordImpression(_ id: String) async {
        guard !loggedImpressions.contains(id) else { return }
        loggedImpressions.insert(id)
        await service.logImpression(id)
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
