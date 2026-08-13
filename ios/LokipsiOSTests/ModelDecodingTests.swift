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

    // MARK: - Jobs: viewer apply state

    /// `hasApplied` / `applicationStatus` ride along on every job payload and
    /// are what gate the Apply button.
    func test_decodingJob_viewerApplyState() throws {
        let json = """
        {
          "hasApplied": true,
          "applicationStatus": "shortlisted",
          "id": "job_1", "publisherId": "usr_pub", "title": "iOS Engineer",
          "company": "Lokips", "location": "Mumbai", "mode": "remote", "type": "full_time",
          "salary": "₹30L/yr", "experience": "3-4 years", "description": "Build things",
          "skills": ["Swift"], "tags": [], "isHot": false, "hotUntil": null,
          "createdAt": 1700000000000
        }
        """
        let job = try decoder.decode(Job.self, from: Data(json.utf8))
        XCTAssertTrue(job.hasApplied)
        XCTAssertEqual(job.applicationStatus, .shortlisted)
        XCTAssertEqual(job.appliedLabel, "Applied · Shortlisted")
    }

    /// Anonymous / older payloads omit the viewer fields — they must decode as
    /// "not applied" rather than failing the whole list.
    func test_decodingJob_withoutViewerState_defaultsToNotApplied() throws {
        let json = """
        {
          "id": "job_2", "publisherId": "usr_pub", "title": "Designer",
          "company": null, "location": null, "mode": null, "type": null,
          "salary": null, "experience": null, "description": "",
          "skills": [], "tags": [], "isHot": false, "hotUntil": null,
          "createdAt": 1700000000000
        }
        """
        let job = try decoder.decode(Job.self, from: Data(json.utf8))
        XCTAssertFalse(job.hasApplied)
        XCTAssertNil(job.applicationStatus)
        XCTAssertNil(job.appliedLabel)
    }

    /// A pending application reads plainly as "Applied".
    func test_appliedLabel_pendingHasNoStatusSuffix() throws {
        let json = """
        {
          "hasApplied": true, "applicationStatus": "pending",
          "id": "job_3", "publisherId": "usr_pub", "title": "QA",
          "description": "", "skills": [], "tags": [], "isHot": false,
          "createdAt": 1700000000000
        }
        """
        let job = try decoder.decode(Job.self, from: Data(json.utf8))
        XCTAssertEqual(job.appliedLabel, "Applied")
    }

    // MARK: - Jobs: the publisher's application row

    /// The inbox row carries the whole submitted form — the application detail
    /// screen renders every one of these fields.
    func test_decodingJobApplicationRow_fullForm() throws {
        let json = """
        {
          "applicantId": "usr_app", "name": "Asha", "username": "asha",
          "avatar": null, "status": "pending", "isHot": true,
          "coverNote": "Cover letter body", "appliedAt": 1700000000000,
          "email": "asha@example.com", "phone": "+91 98765 43210",
          "currentRole": "iOS Engineer at Acme", "experience": "3-4 years",
          "expectedSalary": "₹30L/yr", "noticePeriod": "30 days",
          "whyInterested": "Love the product", "applicantTagline": "Mobile dev",
          "applicantLocation": "Mumbai"
        }
        """
        let row = try decoder.decode(JobApplicationRow.self, from: Data(json.utf8))
        XCTAssertEqual(row.email, "asha@example.com")
        XCTAssertEqual(row.phone, "+91 98765 43210")
        XCTAssertEqual(row.currentRole, "iOS Engineer at Acme")
        XCTAssertEqual(row.experience, "3-4 years")
        XCTAssertEqual(row.expectedSalary, "₹30L/yr")
        XCTAssertEqual(row.noticePeriod, "30 days")
        XCTAssertEqual(row.whyInterested, "Love the product")
        XCTAssertEqual(row.applicantTagline, "Mobile dev")
        XCTAssertEqual(row.applicantLocation, "Mumbai")
        XCTAssertTrue(row.isHot)
    }

    /// The apply body must carry every collected answer, and omit the blanks
    /// (the backend schema is `.strict()` but each extra key is optional).
    func test_encodingApplyJobPayload_sendsEveryAnswer() throws {
        let payload = ApplyJobPayload(
            coverNote: "note", isHot: true, phone: "+911234567890",
            currentRole: "Engineer", experience: "5-6 years",
            expectedSalary: "₹40L/yr", noticePeriod: "Immediate",
            whyInterested: "Because"
        )
        let data = try JSONEncoder().encode(payload)
        let json = try XCTUnwrap(try JSONSerialization.jsonObject(with: data) as? [String: Any])
        XCTAssertEqual(json["coverNote"] as? String, "note")
        XCTAssertEqual(json["isHot"] as? Bool, true)
        XCTAssertEqual(json["phone"] as? String, "+911234567890")
        XCTAssertEqual(json["currentRole"] as? String, "Engineer")
        XCTAssertEqual(json["experience"] as? String, "5-6 years")
        XCTAssertEqual(json["expectedSalary"] as? String, "₹40L/yr")
        XCTAssertEqual(json["noticePeriod"] as? String, "Immediate")
        XCTAssertEqual(json["whyInterested"] as? String, "Because")

        let sparse = try XCTUnwrap(try JSONSerialization.jsonObject(
            with: try JSONEncoder().encode(ApplyJobPayload(coverNote: "x"))
        ) as? [String: Any])
        XCTAssertEqual(Set(sparse.keys), ["coverNote", "isHot"])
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
