import XCTest
@testable import LokipsiOS

/// FeedStore's optimistic-engagement helpers without a live HTTPClient.
/// We exercise the post-mutation surface (prepend / remove / toggle helpers
/// through the Post extension) so a regression in counter math gets caught
/// in CI rather than by the user's feed.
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

    func test_postAdjustingLikesIsPure() {
        let post = Self.makePost(id: "p1", likes: 4)
        let bumped = post.adjustingLikes(by: 1)
        XCTAssertEqual(bumped.likes, 5)
        XCTAssertTrue(bumped.isLiked)
        // Original is untouched.
        XCTAssertEqual(post.likes, 4)
        XCTAssertFalse(post.isLiked)
    }

    func test_postAdjustingLikesClampsAtZero() {
        let post = Self.makePost(id: "p1", likes: 0)
        let unliked = post.adjustingLikes(by: -1)
        XCTAssertEqual(unliked.likes, 0)
        XCTAssertFalse(unliked.isLiked)
    }

    // MARK: - Helpers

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
