import XCTest
@testable import LokipsiOS

@MainActor
final class FeedStoreTests: XCTestCase {

    func test_prependAddsToTopAndPopulatesCache() async {
        let store = FeedStore()
        let post = Self.makePost(id: "p1", likes: 0)
        store.prepend(post)
        XCTAssertEqual(store.posts(.forYou).map(\.id), ["p1"])
        XCTAssertNotNil(store.post(for: "p1"))
    }

    func test_prependDeduplicates() async {
        let store = FeedStore()
        let post = Self.makePost(id: "p1", likes: 0)
        store.prepend(post)
        store.prepend(post)
        XCTAssertEqual(store.posts(.forYou).count, 1)
    }

    func test_removeDropsAcrossAllTabs() async {
        let store = FeedStore()
        let post = Self.makePost(id: "p1", likes: 0)
        store.prepend(post, into: .forYou)
        store.prepend(post, into: .following)
        store.prepend(post, into: .trending)
        XCTAssertEqual(store.posts(.forYou).count, 1)
        store.remove("p1")
        XCTAssertEqual(store.posts(.forYou).count, 0)
        XCTAssertEqual(store.posts(.following).count, 0)
        XCTAssertEqual(store.posts(.trending).count, 0)
        XCTAssertNil(store.post(for: "p1"))
    }

    func test_resetRestoresPristineState() async {
        let store = FeedStore()
        let p1 = Self.makePost(id: "p1", likes: 3)
        let p2 = Self.makePost(id: "p2", likes: 1)
        store.prepend(p1, into: .forYou)
        store.prepend(p2, into: .following)
        store.prepend(p1, into: .trending)
        store.cache([p2])
        store.forYou.nextCursor = "cursor-1"
        store.forYou.hasMore = false
        store.following.isLoading = true
        store.following.error = .unauthorized
        store.trending.isRefreshing = true

        store.reset()

        XCTAssertNil(store.post(for: "p1"))
        XCTAssertNil(store.post(for: "p2"))
        for tab in [store.forYou, store.following, store.trending] {
            XCTAssertTrue(tab.postIds.isEmpty)
            XCTAssertNil(tab.nextCursor)
            XCTAssertFalse(tab.isLoading)
            XCTAssertFalse(tab.isRefreshing)
            XCTAssertNil(tab.error)
            XCTAssertTrue(tab.hasMore)
        }
        for kind in [PostService.FeedKind.forYou, .following, .trending] {
            XCTAssertTrue(store.posts(kind).isEmpty)
        }
    }

    func test_resetLeavesStoreUsableForTheNextAccount() async {
        let store = FeedStore()
        store.prepend(Self.makePost(id: "old-account-post", likes: 5))
        store.reset()
        store.prepend(Self.makePost(id: "new-account-post", likes: 0))
        XCTAssertEqual(store.posts(.forYou).map(\.id), ["new-account-post"])
        XCTAssertNil(store.post(for: "old-account-post"))
    }

    func test_postAdjustingLikesIsPure() {
        let post = Self.makePost(id: "p1", likes: 4)
        let bumped = post.adjustingLikes(by: 1)
        XCTAssertEqual(bumped.likes, 5)
        XCTAssertTrue(bumped.isLiked)
        XCTAssertEqual(post.likes, 4)
        XCTAssertFalse(post.isLiked)
    }

    func test_postAdjustingLikesClampsAtZero() {
        let post = Self.makePost(id: "p1", likes: 0)
        let unliked = post.adjustingLikes(by: -1)
        XCTAssertEqual(unliked.likes, 0)
        XCTAssertFalse(unliked.isLiked)
    }

    private static func makePost(id: String, likes: Int) -> Post {
        Post(
            id: id,
            userId: "u1",
            authorName: "Author",
            authorHandle: "author",
            authorAvatar: nil,
            content: "",
            media: [],
            mediaType: nil,
            hashtags: [],
            clubId: nil,
            threadId: nil,
            parentId: nil,
            isThreadHead: true,
            replySettings: .init(permission: .everyone, canChange: true),
            timestamp: "",
            createdAt: 0,
            likes: likes,
            reposts: 0,
            comments: 0,
            shares: 0,
            impressions: 0,
            isLiked: false,
            isReposted: false,
            isSaved: false
        )
    }
}
