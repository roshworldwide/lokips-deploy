import XCTest
@testable import LokipsiOS

/// Private accounts v2 (`docs/private-accounts-ios.md`, Part E 1 and 23):
/// an old server keeps today's rules exactly, and a server with
/// `private_account_v2` drives the profile, the person rows and the
/// Can't message alert from its three fields.
final class PrivateAccountTests: XCTestCase {

    private func user(_ json: String) throws -> User {
        try JSONDecoder().decode(User.self, from: Data(json.utf8))
    }

    /// What today's server sends a non-follower of a private account.
    private let lockedStub = """
    {"id":"u_p","username":"quotes","name":"Quotes","avatar":null,
     "isPrivate":true,"isLocked":true,"isFollowing":false,"isFollowRequested":false,"followsYou":false}
    """

    /// The same account from a server with `private_account_v2` on, as C2
    /// describes it: the whole profile, plus the three viewer fields.
    private let openProfile = """
    {"id":"u_p","username":"quotes","name":"Quotes","bio":"Words.","isPrivate":true,
     "isFollowing":false,"isFollowRequested":true,"followers":12,"following":3,
     "viewerCanMessage":false,"messageBlockReason":"private","viewerCanSeeFollowLists":false}
    """

    // MARK: Old server (E1, E23)

    func test_oldServer_decodesWithoutTheNewFields() throws {
        let p = try user(lockedStub)
        XCTAssertNil(p.viewerCanMessage)
        XCTAssertNil(p.messageBlockReason)
        XCTAssertNil(p.viewerCanSeeFollowLists)
    }

    func test_oldServer_keepsTodaysRules() throws {
        let p = try user(lockedStub)
        let stranger = ProfileAccess(user: p, isSelf: false, isFollowing: false)
        XCTAssertFalse(stranger.usesOpenPrivacy)
        XCTAssertTrue(stranger.hidesTabs, "the private card stays until the server sends the new fields")
        XCTAssertTrue(stranger.canMessage, "the envelope showed on every other profile")
        XCTAssertFalse(stranger.canSeeFollowLists)
        XCTAssertFalse(stranger.opensLockedListSheet, "the count still pushes the list, whose card answers")

        let follower = ProfileAccess(user: p, isSelf: false, isFollowing: true)
        XCTAssertFalse(follower.hidesTabs)
        XCTAssertTrue(follower.canSeeFollowLists)

        let owner = ProfileAccess(user: p, isSelf: true, isFollowing: false)
        XCTAssertFalse(owner.hidesTabs)
        XCTAssertFalse(owner.canMessage)
        XCTAssertTrue(owner.canSeeFollowLists)
    }

    func test_oldServer_publicAccountIsUntouched() throws {
        let p = try user(#"{"id":"u_a","username":"open","name":"Open","isPrivate":false}"#)
        let access = ProfileAccess(user: p, isSelf: false, isFollowing: false)
        XCTAssertFalse(access.hidesTabs)
        XCTAssertTrue(access.canMessage)
        XCTAssertTrue(access.canSeeFollowLists)
        XCTAssertFalse(access.opensLockedListSheet)
    }

    // MARK: New server (E2, E3, E23)

    func test_newServer_decodesTheThreeFields() throws {
        let p = try user(openProfile)
        XCTAssertEqual(p.viewerCanMessage, false)
        XCTAssertEqual(p.messageBlockReason, "private")
        XCTAssertEqual(p.viewerCanSeeFollowLists, false)
        XCTAssertEqual(p.bio, "Words.")
        XCTAssertEqual(p.followers, 12)
    }

    func test_newServer_nonFollower_seesPostsButCantMessageOrSeeLists() throws {
        let access = ProfileAccess(user: try user(openProfile), isSelf: false, isFollowing: false)
        XCTAssertTrue(access.usesOpenPrivacy)
        XCTAssertFalse(access.hidesTabs)
        XCTAssertFalse(access.canMessage)
        XCTAssertFalse(access.canSeeFollowLists)
        XCTAssertTrue(access.opensLockedListSheet)
        XCTAssertEqual(access.messageBlockReason, .privateAccount)
    }

    func test_newServer_followerFollowsTheFields() throws {
        var p = try user(openProfile)
        p.viewerCanMessage = true
        p.messageBlockReason = nil
        p.viewerCanSeeFollowLists = true
        let access = ProfileAccess(user: p, isSelf: false, isFollowing: true)
        XCTAssertFalse(access.hidesTabs)
        XCTAssertTrue(access.canMessage)
        XCTAssertTrue(access.canSeeFollowLists)
        XCTAssertFalse(access.opensLockedListSheet)
    }

    /// The server's word wins over the follow state the screen resolved.
    func test_newServer_fieldsOutrankTheLocalFollowState() throws {
        let access = ProfileAccess(user: try user(openProfile), isSelf: false, isFollowing: true)
        XCTAssertFalse(access.canMessage)
        XCTAssertFalse(access.canSeeFollowLists)
    }

    func test_newServer_unknownReasonReadsAsSettings() throws {
        var p = try user(openProfile)
        p.messageBlockReason = "something_new"
        XCTAssertEqual(ProfileAccess(user: p, isSelf: false, isFollowing: false).messageBlockReason, .settings)
        XCTAssertEqual(MessageBlockReason(wire: nil), .settings)
        XCTAssertEqual(MessageBlockReason(wire: "settings"), .settings)
    }

    /// A wrong type for one field must never cost the whole profile.
    func test_aMalformedFieldDoesNotFailTheProfile() throws {
        let p = try user(#"{"id":"u_p","username":"quotes","name":"Quotes","viewerCanMessage":"yes"}"#)
        XCTAssertNil(p.viewerCanMessage)
    }

    // MARK: Person rows (B1, B5)

    func test_recipientRows_dimOnlyWhenTheServerSaysNo() throws {
        let decode = { (json: String) in try JSONDecoder().decode(ShareRecipient.self, from: Data(json.utf8)) }
        let unknown = try decode(#"{"id":"1","name":"A","username":"a"}"#)
        XCTAssertNil(unknown.isPrivate)
        XCTAssertFalse(unknown.isMessageBlocked, "nil is unknown: not dimmed")

        let blocked = try decode(#"{"id":"2","name":"B","username":"b","isPrivate":true,"viewerCanMessage":false,"messageBlockReason":"private"}"#)
        XCTAssertEqual(blocked.isPrivate, true)
        XCTAssertTrue(blocked.isMessageBlocked)
        XCTAssertEqual(blocked.blockReason.rowLine, "Private account")

        let settings = try decode(#"{"id":"3","name":"C","username":"c","viewerCanMessage":false,"messageBlockReason":"settings"}"#)
        XCTAssertEqual(settings.blockReason.rowLine, "Not accepting messages")

        let allowed = try decode(#"{"id":"4","name":"D","username":"d","isPrivate":true,"viewerCanMessage":true}"#)
        XCTAssertFalse(allowed.isMessageBlocked)
    }

    func test_searchRows_useTheSameRule() throws {
        let row = try user(#"{"id":"5","username":"nobody","name":"N","viewerCanMessage":false,"messageBlockReason":"settings"}"#)
        XCTAssertTrue(row.isMessageBlocked)
        XCTAssertEqual(row.blockReason, .settings)
    }

    // MARK: The Can't message alert (A4, A7, C4)

    func test_dimmedRowAlertText() {
        let p = MessageBlock.person(handle: "quotes", reason: .privateAccount)
        XCTAssertEqual(p.title, "Can't message @quotes")
        XCTAssertEqual(p.message, "@quotes only accepts messages from approved followers.")
        let s = MessageBlock.person(handle: "quotes", reason: .settings)
        XCTAssertEqual(s.title, "Can't message @quotes")
        XCTAssertEqual(s.message, "@quotes isn't accepting messages from you.")
    }

    func test_serverRefusal_usesTheServersMessage() throws {
        let error = APIError.forbidden(message: "@quotes only accepts messages from approved followers.",
                                       code: "recipient_private")
        let block = try XCTUnwrap(MessageBlock.refusal(error, handle: "quotes"))
        XCTAssertEqual(block.title, "Can't message @quotes")
        XCTAssertEqual(block.message, "@quotes only accepts messages from approved followers.")
        XCTAssertEqual(block.reason, .privateAccount)
    }

    func test_serverRefusal_fallsBackToTheAppsText() throws {
        // `HTTPClient` fills a missing message with "Forbidden".
        let settings = try XCTUnwrap(MessageBlock.refusal(
            APIError.forbidden(message: "Forbidden", code: "recipient_settings"), handle: "quotes"))
        XCTAssertEqual(settings.message, "@quotes isn't accepting messages from you.")
        XCTAssertEqual(settings.reason, .settings)

        let pending = try XCTUnwrap(MessageBlock.refusal(
            APIError.forbidden(message: " ", code: "request_pending"), handle: "quotes"))
        XCTAssertEqual(pending.title, "Can't send yet")
        XCTAssertEqual(pending.message, "@quotes hasn't accepted your message request yet.")
        XCTAssertEqual(pending.reason, .requestPending)
    }

    /// Every other refusal keeps the screen's own handling.
    func test_otherErrorsAreNotRefusals() {
        XCTAssertNil(MessageBlock.refusal(APIError.forbidden(message: "x", code: "Blocked"), handle: "q"))
        XCTAssertNil(MessageBlock.refusal(APIError.forbidden(message: "x", code: "MessagesFollowersOnly"), handle: "q"))
        XCTAssertNil(MessageBlock.refusal(APIError.notFound(resource: nil), handle: "q"))
        XCTAssertFalse(MessageBlock.isRefusal(APIError.invalidResponse))
        XCTAssertTrue(MessageBlock.isRefusal(APIError.forbidden(message: "", code: "request_pending")))
    }

    // MARK: The locked list sheet (A5)

    func test_lockedListText() {
        XCTAssertEqual(PrivateListKind.followers.title, "Followers are private")
        XCTAssertEqual(PrivateListKind.followers.body(handle: "quotes"),
                       "Only @quotes and their approved followers can see who follows them.")
        XCTAssertEqual(PrivateListKind.following.title, "Following is private")
        XCTAssertEqual(PrivateListKind.following.body(handle: "quotes"),
                       "Only @quotes and their approved followers can see who they follow.")
    }

    // MARK: Settings text (A6, E19)

    func test_settingsText() throws {
        let schema = SettingsSchema.bundled
        let privateRow = try XCTUnwrap(schema.row(id: "privacy.private_account"))
        XCTAssertEqual(privateRow.subtitle,
                       "Your profile, posts and reposts stay public. Only approved followers can message you, see your drops, and see who follows you and who you follow. New follows become requests.")
        let who = try XCTUnwrap(schema.row(id: "messages.who"))
        let details = Dictionary(uniqueKeysWithValues: (who.options ?? []).map { ($0.value, $0.detail) })
        XCTAssertEqual(details["everyone"], "Anyone, or only your approved followers while your account is private.")
        XCTAssertEqual(details["following"], "While your account is private, they also need to follow you.")
        XCTAssertEqual(details["followers"], .some(nil), "the other options are unchanged")
        XCTAssertEqual(details["no_one"], .some(nil))
    }

    // MARK: Tracking (C6)

    func test_trackingEvents() {
        XCTAssertEqual(AnalyticsEvent.privateListLockedShown.rawValue, "private_list_locked_shown")
        XCTAssertEqual(AnalyticsEvent.messageBlockedPrivate.rawValue, "message_blocked_private")
        XCTAssertEqual(MessageBlock.Source.newMessage.rawValue, "new_message")
        XCTAssertEqual(MessageBlock.Source.sendTo.rawValue, "send_to")
        XCTAssertEqual(MessageBlockReason.privateAccount.rawValue, "private")
        XCTAssertEqual(MessageBlockReason.requestPending.rawValue, "request_pending")
    }
}
