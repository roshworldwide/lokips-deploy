import XCTest
@testable import LokipsiOS

/// Round-trip every Codable model through JSONDecoder using fixtures that
/// mirror the actual backend payload shape. Catches regressions where a
/// model gets out of sync with the Fastify response.
///
/// These tests don't hit the network — they're hermetic, fast, and run
/// every CI build.
final class ModelDecodingTests: XCTestCase {
    private let decoder = JSONDecoder()

    // MARK: - User

    func test_decodingUser() throws {
        let json = """
        {
          "id": "usr_abc",
          "name": "Test User",
          "username": "test_user",
          "email": "test@example.com",
          "bio": "",
          "avatar": null,
          "banner": null,
          "type": "individual",
          "isVerified": false,
          "verifiedAt": null,
          "isOnboarded": true,
          "allowMessages": true,
          "emailVerified": true,
          "emailVerifiedAt": 1700000000000,
          "phone": null,
          "phoneVerified": false,
          "joinedDate": "2026-01-01T00:00:00Z",
          "createdAt": 1700000000000,
          "tagline": null,
          "industry": null,
          "companySize": null,
          "country": null,
          "city": null,
          "description": null,
          "currentRole": null,
          "professionalCompany": null,
          "companyLink": null,
          "website": null,
          "location": null,
          "openToWork": false,
          "isHiring": false,
          "subscriptionTier": "free",
          "subscriptionStartedAt": null,
          "followers": 0,
          "following": 0,
          "interests": [],
          "followingList": []
        }
        """
        let user = try decoder.decode(User.self, from: Data(json.utf8))
        XCTAssertEqual(user.id, "usr_abc")
        XCTAssertEqual(user.username, "test_user")
        XCTAssertEqual(user.type, .individual)
        XCTAssertEqual(user.subscriptionTier, .free)
        XCTAssertFalse(user.phoneVerified)
        // createdAt is 2023 (well past the 24h grace) and phone is unverified,
        // so the gate must trigger: mustVerifyPhone = !phoneVerified && age >= 24h.
        XCTAssertTrue(user.mustVerifyPhone)
    }

    // MARK: - Post

    func test_decodingPost_andAdjustmentHelpers() throws {
        let json = """
        {
          "id": "pst_xyz",
          "userId": "usr_abc",
          "authorName": "Test",
          "authorHandle": "test",
          "authorAvatar": null,
          "content": "Hello #world",
          "media": [],
          "mediaType": null,
          "hashtags": ["world"],
          "clubId": null,
          "threadId": null,
          "parentId": null,
          "isThreadHead": true,
          "replySettings": { "permission": "everyone", "canChange": true },
          "timestamp": "2026-01-01T00:00:00Z",
          "createdAt": 1700000000000,
          "likes": 5,
          "reposts": 1,
          "comments": 2,
          "shares": 0,
          "impressions": 99,
          "isLiked": false,
          "isReposted": false,
          "isSaved": false
        }
        """
        let post = try decoder.decode(Post.self, from: Data(json.utf8))
        XCTAssertEqual(post.likes, 5)
        XCTAssertEqual(post.hashtags, ["world"])
        XCTAssertEqual(post.replySettings.permission, .everyone)

        // adjustingLikes should both bump the count and flip isLiked.
        let liked = post.adjustingLikes(by: 1)
        XCTAssertEqual(liked.likes, 6)
        XCTAssertTrue(liked.isLiked)

        // togglingSaved flips the flag.
        let saved = post.togglingSaved()
        XCTAssertTrue(saved.isSaved)
    }

    // MARK: - Notification + filter

    func test_decodingNotification() throws {
        let json = """
        {
          "id": "ntf_1",
          "type": "like",
          "actorId": "usr_abc",
          "postId": "pst_1",
          "payload": {
            "userName": "Alice",
            "userHandle": "alice",
            "postPreview": "Hello world"
          },
          "isRead": false,
          "createdAt": 1700000000000
        }
        """
        let note = try decoder.decode(LokipsNotification.self, from: Data(json.utf8))
        XCTAssertEqual(note.type, .like)
        XCTAssertEqual(note.payload?.userName, "Alice")
        XCTAssertEqual(note.summary, "Alice liked your post")
        XCTAssertEqual(note.preview, "Hello world")
        XCTAssertEqual(note.iconName, "heart.fill")
    }

    // MARK: - Reply tree

    func test_replyTreeBuild() {
        let r1 = Reply(id: "r1", postId: "p1", parentReplyId: nil, userId: "u1",
                       authorName: "A", authorHandle: "a", authorAvatar: nil,
                       content: "top", mentionedUsers: [], isHidden: false,
                       hiddenBy: nil, timestamp: "", createdAt: 1, likes: 0,
                       reposts: 0, isLiked: false, isReposted: false)
        let r2 = Reply(id: "r2", postId: "p1", parentReplyId: "r1", userId: "u2",
                       authorName: "B", authorHandle: "b", authorAvatar: nil,
                       content: "child", mentionedUsers: [], isHidden: false,
                       hiddenBy: nil, timestamp: "", createdAt: 2, likes: 0,
                       reposts: 0, isLiked: false, isReposted: false)
        let r3 = Reply(id: "r3", postId: "p1", parentReplyId: "r2", userId: "u3",
                       authorName: "C", authorHandle: "c", authorAvatar: nil,
                       content: "grandchild", mentionedUsers: [], isHidden: false,
                       hiddenBy: nil, timestamp: "", createdAt: 3, likes: 0,
                       reposts: 0, isLiked: false, isReposted: false)
        let tree = Reply.tree(from: [r1, r2, r3])
        XCTAssertEqual(tree.count, 1)
        XCTAssertEqual(tree[0].children.count, 1)
        XCTAssertEqual(tree[0].children[0].children.count, 1)
        XCTAssertEqual(tree[0].children[0].children[0].reply.id, "r3")
    }

    // MARK: - Hashtag extraction

    func test_hashtagExtractionAndMentions() {
        let extracted = Hashtag.extract(from: "Loving #SwiftUI and @kean's Nuke. #iOS17 #SwiftUI again.")
        XCTAssertEqual(extracted, ["swiftui", "ios17"])  // dedup, lowercased

        let mentions = Hashtag.mentions(from: "Thanks @alex_johnson and @lela_ratke")
        XCTAssertEqual(mentions, ["alex_johnson", "lela_ratke"])
    }

    // MARK: - Compact number

    func test_compactNumberFormatting() {
        XCTAssertEqual(CompactNumber.format(0), "0")
        XCTAssertEqual(CompactNumber.format(999), "999")
        XCTAssertEqual(CompactNumber.format(1_000), "1K")
        XCTAssertEqual(CompactNumber.format(1_500), "1.5K")
        XCTAssertEqual(CompactNumber.format(1_500_000), "1.5M")
        XCTAssertEqual(CompactNumber.format(2_500_000_000), "2.5B")
    }

    // MARK: - Phone countries

    func test_phoneCountryLengthValidation() {
        let india = PhoneCountry.india
        XCTAssertTrue(india.isValidLength(10))
        XCTAssertFalse(india.isValidLength(9))
        XCTAssertEqual(india.dialCode, "+91")
        XCTAssertEqual(PhoneCountry.all.count, 25)
    }

    // MARK: - Company wizard draft

    /// Only a VERIFIED draft is resumable (before verification the account was
    /// never created), and it belongs to exactly one account.
    func test_companyWizardDraft_resumability() throws {
        var draft = CompanyWizardDraft()
        draft.companyName = "Acme"
        draft.phoneCountryCode = "US"
        XCTAssertEqual(draft.phoneCountry.dialCode, "+1")
        XCTAssertTrue(draft.belongs(to: "usr_anyone"))   // unverified: no owner

        draft.emailVerified = true
        draft.userId = "usr_a"
        XCTAssertTrue(draft.belongs(to: "usr_a"))
        XCTAssertFalse(draft.belongs(to: "usr_b"))

        // Round-trips through the UserDefaults slot.
        CompanyWizardDraftStore.save(draft)
        XCTAssertEqual(CompanyWizardDraftStore.load()?.companyName, "Acme")
        XCTAssertNotNil(CompanyWizardDraftStore.resumable(for: "usr_a"))
        XCTAssertNil(CompanyWizardDraftStore.resumable(for: "usr_b"))

        var unverified = CompanyWizardDraft()
        unverified.companyName = "Half"
        CompanyWizardDraftStore.save(unverified)
        XCTAssertNil(CompanyWizardDraftStore.resumable(for: "usr_a"),
                     "a pre-verification draft describes an account that doesn't exist")

        CompanyWizardDraftStore.clear()
        XCTAssertNil(CompanyWizardDraftStore.load())
    }
}
