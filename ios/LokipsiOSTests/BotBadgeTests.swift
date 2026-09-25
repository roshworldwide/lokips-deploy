import XCTest
import SwiftUI
@testable import LokipsiOS

@MainActor
final class BotBadgeTests: XCTestCase {
    private let decoder = JSONDecoder()

    private func decode<T: Decodable>(_ type: T.Type, _ json: String) throws -> T {
        try decoder.decode(type, from: Data(json.utf8))
    }

    private func postJSON(extra: String = "") -> String {
        """
        {
          "id": "pst_1", "userId": "usr_bot", "authorName": "Market Digest", "authorHandle": "digest",
          "content": "Markets opened higher", "media": [], "hashtags": [],
          "replySettings": { "permission": "everyone", "canChange": false },
          "timestamp": "2026-09-25T00:00:00Z", "createdAt": 1700000000000,
          "likes": 3, "reposts": 0, "comments": 1\(extra)
        }
        """
    }

    private func replyJSON(extra: String = "") -> String {
        """
        {
          "id": "rpl_1", "postId": "pst_1", "userId": "usr_bot", "authorName": "Market Digest",
          "authorHandle": "digest", "content": "Agreed", "timestamp": "", "createdAt": 1,
          "likes": 0, "reposts": 0\(extra)
        }
        """
    }

    // MARK: Label rule

    func test_labelRule_flagDecides_emptyLabelFallsBack() {
        XCTAssertEqual(BotBadgeText.label(isBot: true, label: "News bot"), "News bot")
        XCTAssertEqual(BotBadgeText.label(isBot: true, label: "  News bot "), "News bot")
        XCTAssertEqual(BotBadgeText.label(isBot: true, label: nil), "Automated")
        XCTAssertEqual(BotBadgeText.label(isBot: true, label: "   "), "Automated")
        XCTAssertNil(BotBadgeText.label(isBot: false, label: "News bot"))
        XCTAssertNil(BotBadgeText.label(isBot: nil, label: "News bot"),
                     "a label without the flag must never show a badge")
    }

    // MARK: Decoding

    func test_user_decodesBotFields_andSurvivesPersistence() throws {
        let bot = try decode(User.self, #"{"id":"u1","name":"Digest","username":"digest","isBot":true,"botLabel":"News bot"}"#)
        XCTAssertTrue(bot.isBot)
        XCTAssertEqual(bot.botBadgeLabel, "News bot")

        let unlabelled = try decode(User.self, #"{"id":"u1","name":"Digest","username":"digest","isBot":true}"#)
        XCTAssertEqual(unlabelled.botBadgeLabel, "Automated")

        let labelOnly = try decode(User.self, #"{"id":"u2","name":"Ana","username":"ana","botLabel":"Automated"}"#)
        XCTAssertFalse(labelOnly.isBot)
        XCTAssertNil(labelOnly.botBadgeLabel)

        // AuthStore saves the signed-in User with JSONEncoder and reads it back.
        let restored = try decoder.decode(User.self, from: JSONEncoder().encode(bot))
        XCTAssertEqual(restored.botBadgeLabel, "News bot")
    }

    func test_userStub_decodesWithAndWithoutBotKeys() throws {
        let json = """
        {
          "conversations": [{
            "id": "c1", "createdAt": 1, "lastMessageAt": null, "unreadCount": 0,
            "participants": [
              { "id": "me", "name": "Me", "username": "me" },
              { "id": "u_bot", "name": "Digest", "username": "digest", "isBot": true, "botLabel": "News bot" }
            ]
          }]
        }
        """
        let envelope = try decode(ConversationListEnvelope.self, json)
        let participants = try XCTUnwrap(envelope.conversations.first?.participants)
        XCTAssertNil(participants[0].isBot)
        XCTAssertNil(participants[0].botBadgeLabel)
        XCTAssertEqual(participants[1].botBadgeLabel, "News bot")

        let thread = try decode(MessageListEnvelope.self, """
        { "messages": [], "nextCursor": null,
          "participants": [{ "id": "u_bot", "name": "Digest", "username": "digest", "isBot": true }] }
        """)
        XCTAssertEqual(thread.participants.first?.botBadgeLabel, "Automated")
    }

    func test_post_decodesAuthorBotFields_andHelpersKeepThem() throws {
        let human = try decode(Post.self, postJSON())
        XCTAssertFalse(human.authorIsBot)
        XCTAssertNil(human.authorBotBadgeLabel)

        let bot = try decode(Post.self, postJSON(extra: #", "authorIsBot": true, "authorBotLabel": "News bot""#))
        XCTAssertTrue(bot.authorIsBot)
        XCTAssertEqual(bot.authorBotBadgeLabel, "News bot")
        XCTAssertEqual(bot.adjustingLikes(by: 1).authorBotBadgeLabel, "News bot")
        XCTAssertEqual(bot.togglingSaved().authorBotBadgeLabel, "News bot")

        let unlabelled = try decode(Post.self, postJSON(extra: #", "authorIsBot": true"#))
        XCTAssertEqual(unlabelled.authorBotBadgeLabel, "Automated")
    }

    func test_reply_decodesAuthorBotFields() throws {
        let human = try decode(Reply.self, replyJSON())
        XCTAssertFalse(human.authorIsBot)
        XCTAssertNil(human.authorBotBadgeLabel)

        let bot = try decode(Reply.self, replyJSON(extra: #", "authorIsBot": true, "authorBotLabel": """#))
        XCTAssertEqual(bot.authorBotBadgeLabel, "Automated")
    }

    func test_notification_decodesActorBotFields() throws {
        let note = try decode(LokipsNotification.self, """
        { "id": "n1", "type": "like", "actorId": "u_bot", "isRead": false, "createdAt": 1,
          "payload": { "userName": "Digest" }, "actorIsBot": true, "actorBotLabel": "News bot" }
        """)
        XCTAssertEqual(note.actorBotBadgeLabel, "News bot")
        XCTAssertEqual(note.summary, "Digest liked your post", "the sentence itself is unchanged")
    }

    // MARK: Derived models

    func test_replyComposerTarget_carriesLabel() throws {
        let post = try decode(Post.self, postJSON(extra: #", "authorIsBot": true"#))
        XCTAssertEqual(ReplyComposerTarget(post: post).authorBotLabel, "Automated")
        let human = try decode(Post.self, postJSON())
        XCTAssertNil(ReplyComposerTarget(post: human).authorBotLabel)

        let reply = try decode(Reply.self, replyJSON(extra: #", "authorIsBot": true, "authorBotLabel": "News bot""#))
        XCTAssertEqual(ReplyComposerTarget(reply: reply).authorBotLabel, "News bot")
    }

    func test_blockedAccount_carriesLabel_andOldCacheStillDecodes() throws {
        let stub = try decode(UserStub.self, #"{"id":"u_bot","name":"Digest","username":"digest","isBot":true}"#)
        XCTAssertEqual(BlockedAccount(stub).botBadgeLabel, "Automated")

        let cached = try decode([BlockedAccount].self, #"[{"id":"u2","name":"Ana","username":"ana","avatar":null}]"#)
        XCTAssertEqual(cached.first?.username, "ana")
        XCTAssertNil(cached.first?.botBadgeLabel)
    }

    // MARK: Rendering

    private func render(_ label: String?) -> UIImage? {
        let renderer = ImageRenderer(content: BotBadge(label: label))
        renderer.scale = 3
        return renderer.uiImage
    }

    func test_badgeRendersOnlyForBots() throws {
        let human = try decode(User.self, #"{"id":"u2","name":"Ana","username":"ana","botLabel":"Automated"}"#)
        XCTAssertLessThan(render(human.botBadgeLabel)?.size.width ?? 0, 1)
        XCTAssertLessThan(render("")?.size.width ?? 0, 1)

        let bot = try decode(User.self, #"{"id":"u1","name":"Digest","username":"digest","isBot":true}"#)
        let pill = try XCTUnwrap(render(bot.botBadgeLabel), "bot badge failed to render")
        XCTAssertGreaterThan(pill.size.width, pill.size.height * 2, "should be a wide text pill, got \(pill.size)")

        let longer = try XCTUnwrap(render("Automated account"))
        XCTAssertGreaterThan(longer.size.width, pill.size.width, "the pill should size to its label, never truncate")
    }
}
