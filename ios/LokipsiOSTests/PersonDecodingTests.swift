import XCTest
@testable import LokipsiOS

/// Badge fields are **additive**: a server that doesn't send them yet must
/// still decode (the one-JSON-contract rule in the root `CLAUDE.md`).
///
/// This exists because `ShareRecipient` promised exactly that in a comment
/// and didn't do it. A property default does **not** make Swift's
/// synthesised `init(from:)` treat a key as optional, so `plan` was a
/// required key: against today's backend every recipient failed to decode
/// and the New message list came back empty.
final class PersonDecodingTests: XCTestCase {

    private func decode<T: Decodable>(_ type: T.Type, _ json: String) throws -> T {
        try JSONDecoder().decode(type, from: Data(json.utf8))
    }

    // MARK: ShareRecipient — the one that was live

    func test_shareRecipientDecodesWithoutPlanOrIsVerified() throws {
        let person = try decode(ShareRecipient.self, """
        {"id":"u1","name":"Person","username":"person","avatar":null,"followsMe":true}
        """)
        XCTAssertEqual(person.id, "u1")
        XCTAssertEqual(person.plan, .free)
        XCTAssertFalse(person.isVerified)
        XCTAssertTrue(person.followsMe)
    }

    /// The shape today's backend actually sends — the one that was failing.
    func test_shareRecipientDecodesTodaysServerShape() throws {
        let page = try decode(ShareRecipientsEnvelope.self, """
        {"recipients":[
          {"id":"a","name":"A","username":"a","avatar":null,"isVerified":false,"followsMe":true},
          {"id":"b","name":"B","username":"b","avatar":null,"isVerified":true,"followsMe":false}
        ],"nextCursor":null}
        """)
        XCTAssertEqual(page.recipients.count, 2, "a missing badge field must not cost the whole page")
        XCTAssertEqual(page.recipients.map(\.plan), [.free, .free])
    }

    /// Only the id is required; one unknown field can never empty a list.
    func test_shareRecipientNeedsOnlyAnId() throws {
        let person = try decode(ShareRecipient.self, #"{"id":"u2"}"#)
        XCTAssertEqual(person.id, "u2")
        XCTAssertEqual(person.username, "")
        XCTAssertFalse(person.followsMe)
        XCTAssertNil(person.isBot)
    }

    func test_shareRecipientStillReadsTheBadgesWhenTheyArrive() throws {
        let person = try decode(ShareRecipient.self, """
        {"id":"u3","name":"C","username":"c","isVerified":true,"plan":"bureaucrat","followsMe":true}
        """)
        XCTAssertTrue(person.isVerified)
        XCTAssertEqual(person.plan, .bureaucrat)
    }

    /// A plan this build has never heard of is no plan, not a failed decode.
    func test_anUnknownPlanIsNoPlan() throws {
        let person = try decode(ShareRecipient.self, #"{"id":"u4","plan":"emperor"}"#)
        XCTAssertEqual(person.plan, .free)
    }

    // MARK: The other person models

    func test_dropPersonDecodesWithoutPlanOrIsVerified() throws {
        let person = try decode(DropPerson.self, """
        {"id":"p1","name":"Bapu","handle":"bapu","segments":[],"unseen":true}
        """)
        XCTAssertEqual(person.id, "p1")
        XCTAssertFalse(person.isVerified)
        XCTAssertEqual(person.plan, .free)
    }

    func test_userDecodesWithoutBadgeFields() throws {
        let user = try decode(User.self, #"{"id":"u","name":"N","username":"n"}"#)
        XCTAssertFalse(user.isVerified)
        XCTAssertEqual(user.subscriptionTier, .free)
    }

    func test_userStubDecodesWithoutBadgeFields() throws {
        let stub = try decode(UserStub.self, #"{"id":"u","name":"N","username":"n"}"#)
        XCTAssertFalse(stub.verified)
        XCTAssertEqual(stub.plan, .free)
    }

    /// Post's own decoder was already lenient about the badge fields; this
    /// pins that, using the shape the other decoding tests use.
    func test_postDecodesWithoutAuthorBadges() throws {
        let post = try decode(Post.self, """
        {"id":"p","userId":"u","authorName":"N","authorHandle":"n",
         "content":"hi","media":[],"hashtags":[],
         "replySettings":{"permission":"everyone","canChange":true},
         "timestamp":"now","createdAt":1,"likes":0,"reposts":0,"comments":0}
        """)
        XCTAssertFalse(post.authorIsVerified)
        XCTAssertEqual(post.authorSubscriptionTier, .free)
    }

    func test_dropMentionAndReshareDecodeWithoutBadges() throws {
        let mention = try decode(DropMention.self, """
        {"userId":"u","handle":"h","x":0.5,"y":0.5,"scale":1,"rotation":0}
        """)
        XCTAssertFalse(mention.isVerified)
        XCTAssertEqual(mention.plan, .free)
    }

    /// The guard that would have caught this class of bug at the source:
    /// no person model may rely on a property default to make a badge key
    /// optional, because Swift's synthesised decoder ignores defaults.
    func test_noPersonModelLeansOnAPropertyDefaultForABadgeField() throws {
        let root = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("LokipsiOS")
        let files = FileManager.default.enumerator(at: root, includingPropertiesForKeys: nil)?
            .compactMap { $0 as? URL }.filter { $0.pathExtension == "swift" } ?? []

        var offenders: [String] = []
        for file in files {
            let text = try String(contentsOf: file, encoding: .utf8)
            // Each top-level type, crudely: split on a line that starts one.
            for block in text.components(separatedBy: "\nstruct ").dropFirst() {
                let head = block.prefix(while: { $0 != "\n" })
                guard head.contains("Decodable") || head.contains("Codable") else { continue }
                let body = block.prefix(while: { _ in true })
                let declaresDefault = body.range(
                    of: #"(var|let)\s+(isVerified|authorIsVerified|plan|authorPlan|subscriptionTier)\s*:\s*[A-Za-z]+\s*=\s*"#,
                    options: .regularExpression)
                guard declaresDefault != nil else { continue }
                guard !body.contains("init(from decoder") else { continue }
                offenders.append("\(file.lastPathComponent): \(head.prefix(60))")
            }
        }
        XCTAssertTrue(offenders.isEmpty, """
            A badge field with a default and no hand-written decoder is a \
            required key: \(offenders.joined(separator: "; "))
            """)
    }
}
