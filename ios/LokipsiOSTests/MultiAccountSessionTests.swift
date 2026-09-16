import XCTest
@testable import LokipsiOS

/// The 12–14 day lockout: the login screen used to refuse an account merely
/// because it was in the on-device list, so once its token expired the owner
/// was told "already logged in on this device" and could not get back in
/// without reinstalling. A remembered row is only a session while its token
/// lives.
final class MultiAccountSessionTests: XCTestCase {

    /// A JWT whose payload carries `exp`. The signature is irrelevant — the
    /// client only reads the claim; the server still verifies the real one.
    private func jwt(expiresIn seconds: TimeInterval) -> String {
        let payload = ["sub": "usr_1", "exp": Date().addingTimeInterval(seconds).timeIntervalSince1970] as [String: Any]
        let data = try! JSONSerialization.data(withJSONObject: payload)
        let b64 = data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
        return "header.\(b64).signature"
    }

    /// `User` is decode-only (no memberwise init), so the fixture comes through
    /// the same decoder the app uses.
    private func user(_ id: String) throws -> User {
        let json = #"{"id":"\#(id)","name":"A","username":"a"}"#
        return try JSONDecoder().decode(User.self, from: Data(json.utf8))
    }

    override func setUp() {
        super.setUp()
        UserDefaults.standard.removeObject(forKey: "lokips_accounts")
    }

    override func tearDown() {
        UserDefaults.standard.removeObject(forKey: "lokips_accounts")
        super.tearDown()
    }

    func test_liveOnlyWhileTheTokenHasNotExpired() {
        XCTAssertTrue(MultiAccountStore.isSessionLive(jwt(expiresIn: 3600)))
        XCTAssertFalse(MultiAccountStore.isSessionLive(jwt(expiresIn: -1)))
        // Inside the clock-skew window the token counts as already dead: the
        // bias must always be "let them sign in".
        XCTAssertFalse(MultiAccountStore.isSessionLive(jwt(expiresIn: 30)))
        XCTAssertFalse(MultiAccountStore.isSessionLive(nil))
        XCTAssertFalse(MultiAccountStore.isSessionLive("not-a-jwt"))
    }

    func test_blocksASecondLoginOnlyWhileTheStoredSessionIsLive() throws {
        MultiAccountStore.upsert(token: jwt(expiresIn: 7 * 24 * 3600), user: try user("usr_live"))
        XCTAssertTrue(MultiAccountStore.hasLiveSession("usr_live"))

        // …and after the ~12–14 days that killed the token, it does not.
        MultiAccountStore.upsert(token: jwt(expiresIn: -1), user: try user("usr_expired"))
        XCTAssertFalse(MultiAccountStore.hasLiveSession("usr_expired"))
        XCTAssertFalse(MultiAccountStore.hasLiveSession("usr_never_seen"))
        XCTAssertFalse(MultiAccountStore.hasLiveSession(nil))
    }

    func test_expiredRowIsDroppedSoTheSwitcherStopsOfferingADeadSession() throws {
        MultiAccountStore.upsert(token: jwt(expiresIn: 3600), user: try user("usr_live"))
        MultiAccountStore.upsert(token: jwt(expiresIn: -5), user: try user("usr_expired"))
        XCTAssertEqual(MultiAccountStore.accounts.map(\.id), ["usr_live"])
        XCTAssertNil(MultiAccountStore.token(for: "usr_expired"))
    }

    func test_unreadableTokenStaysListedButIsNeverALiveSession() throws {
        MultiAccountStore.upsert(token: "opaque-token", user: try user("usr_opaque"))
        XCTAssertEqual(MultiAccountStore.accounts.map(\.id), ["usr_opaque"])
        XCTAssertFalse(MultiAccountStore.hasLiveSession("usr_opaque"))
    }
}
