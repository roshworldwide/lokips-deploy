import XCTest
@testable import LokipsiOS

/// The New message screen's opening list: eligibility is the server's
/// (`GET /share-recipients`, the same rule `POST /conversations` enforces),
/// so all that is tested here is the one thing the client decides — leaving
/// out people there is already a chat with.
final class NewMessageSuggestionsTests: XCTestCase {

    private let me = "usr_me"

    func test_someoneAlreadyInAChatIsLeftOut() {
        let people = [recipient("usr_a"), recipient("usr_b")]
        let out = NewMessageSuggestions.excludingExistingChats(
            people, conversations: [conversation(with: "usr_a")], meId: me
        )
        XCTAssertEqual(out.map(\.id), ["usr_b"])
    }

    func test_withNoConversationsEveryoneStays() {
        let people = [recipient("usr_a"), recipient("usr_b")]
        let out = NewMessageSuggestions.excludingExistingChats(
            people, conversations: [], meId: me
        )
        XCTAssertEqual(out.map(\.id), ["usr_a", "usr_b"])
    }

    func test_theServersOrderIsKept() {
        // Followers first is the server's ordering; nothing here re-sorts.
        let people = [recipient("usr_c"), recipient("usr_a"), recipient("usr_b")]
        let out = NewMessageSuggestions.excludingExistingChats(
            people, conversations: [], meId: me
        )
        XCTAssertEqual(out.map(\.id), ["usr_c", "usr_a", "usr_b"])
    }

    func test_theViewerIsNotMistakenForAChatPartner() {
        // A conversation lists both people; only the other one counts.
        let partners = NewMessageSuggestions.chatPartners(
            in: [conversation(with: "usr_a")], meId: me
        )
        XCTAssertEqual(partners, ["usr_a"])
        XCTAssertFalse(partners.contains(me))
    }

    func test_everyPartnerAcrossEveryConversationIsCounted() {
        let partners = NewMessageSuggestions.chatPartners(
            in: [conversation(with: "usr_a"), conversation(with: "usr_b")], meId: me
        )
        XCTAssertEqual(partners, ["usr_a", "usr_b"])
    }

    // MARK: Helpers

    private func recipient(_ id: String) -> ShareRecipient {
        let json = """
        {"id":"\(id)","name":"Person","username":"\(id)","avatar":null,
         "isVerified":false,"followsMe":true}
        """
        return try! JSONDecoder().decode(ShareRecipient.self, from: Data(json.utf8))
    }

    private func conversation(with otherId: String) -> Conversation {
        let json = """
        {"id":"cnv_\(otherId)","createdAt":1,"lastMessageAt":2,"unreadCount":0,
         "participants":[{"id":"\(me)","name":"Me","username":"me"},
                         {"id":"\(otherId)","name":"Person","username":"\(otherId)"}]}
        """
        return try! JSONDecoder().decode(Conversation.self, from: Data(json.utf8))
    }
}
