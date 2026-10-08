import XCTest
@testable import LokipsiOS

final class MultiAccountSessionTests: XCTestCase {

    private func jwt(expiresIn seconds: TimeInterval, sub: String = "usr_1") -> String {
        let payload = [
            "sub": sub,
            "exp": Date().addingTimeInterval(seconds).timeIntervalSince1970,
            "jti": UUID().uuidString, // two sign-ins to one account are two tokens
        ] as [String: Any]
        let data = try! JSONSerialization.data(withJSONObject: payload)
        let b64 = data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
        return "header.\(b64).signature"
    }

    private func userJSON(_ id: String) -> String {
        #"{"id":"\#(id)","name":"A","username":"a"}"#
    }

    private func user(_ id: String) throws -> User {
        try JSONDecoder().decode(User.self, from: Data(userJSON(id).utf8))
    }

    private var savedToken: String?
    private let cacheSuite = "MultiAccountSessionTests.\(UUID().uuidString)"

    override func setUp() async throws {
        try await super.setUp()
        UserDefaults.standard.removeObject(forKey: "lokips_accounts")
        savedToken = await TokenStore.shared.read()
    }

    override func tearDown() async throws {
        UserDefaults.standard.removeObject(forKey: "lokips_accounts")
        UserDefaults.standard.removePersistentDomain(forName: cacheSuite)
        if let savedToken { await TokenStore.shared.write(savedToken) } else { await TokenStore.shared.delete() }
        try await super.tearDown()
    }

    func test_liveOnlyWhileTheTokenHasNotExpired() {
        XCTAssertTrue(MultiAccountStore.isSessionLive(jwt(expiresIn: 3600)))
        XCTAssertFalse(MultiAccountStore.isSessionLive(jwt(expiresIn: -1)))
        XCTAssertFalse(MultiAccountStore.isSessionLive(jwt(expiresIn: 30)))
        XCTAssertFalse(MultiAccountStore.isSessionLive(nil))
        XCTAssertFalse(MultiAccountStore.isSessionLive("not-a-jwt"))
    }

    func test_blocksASecondLoginOnlyWhileTheStoredSessionIsLive() throws {
        MultiAccountStore.upsert(token: jwt(expiresIn: 7 * 24 * 3600), user: try user("usr_live"))
        XCTAssertTrue(MultiAccountStore.hasLiveSession("usr_live"))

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

    func test_theLoginGuardTurnsAwayALiveSessionOnlyWhileSomeoneIsSignedIn() throws {
        let active = jwt(expiresIn: 3600, sub: "usr_active")
        MultiAccountStore.upsert(token: active, user: try user("usr_active"))
        MultiAccountStore.upsert(token: jwt(expiresIn: 3600, sub: "usr_saved"), user: try user("usr_saved"))

        XCTAssertTrue(MultiAccountStore.isAlreadyLoggedIn("usr_active", activeUserId: "usr_active", activeToken: active))
        XCTAssertTrue(MultiAccountStore.isAlreadyLoggedIn("usr_saved", activeUserId: "usr_active", activeToken: active),
                      "switch to it instead")
        XCTAssertFalse(MultiAccountStore.isAlreadyLoggedIn("usr_new", activeUserId: "usr_active", activeToken: active))
        XCTAssertFalse(MultiAccountStore.isAlreadyLoggedIn("usr_saved", activeUserId: nil, activeToken: nil),
                       "signed out, logging in is the only way back to a saved account")
    }

    // MARK: A session the server turns down

    // The server can reject a session before its JWT expires (a password
    // changed elsewhere signs the other devices out). HTTPClient deletes the
    // token on that 401 before the sign-out runs, and the sign-out looked the
    // saved account up by that token, so it stayed: the login guard then read
    // it as a live session and turned its owner away until the JWT expired.

    @MainActor
    func test_aRejectedSessionLeavesTheSavedAccountsSoItsOwnerCanLogInAgain() async throws {
        let rejected = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_1")
        let other = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_2")
        MultiAccountStore.upsert(token: other, user: try user("usr_2"))
        MultiAccountStore.upsert(token: rejected, user: try user("usr_1"))
        XCTAssertTrue(MultiAccountStore.hasLiveSession("usr_1"), "by its JWT, the session still looks live")
        let server = SessionStub()
        server.reply("/auth/me", token: rejected, status: 401, #"{"error":"Unauthorized"}"#)
        server.reply("/auth/me", token: other, #"{"user":\#(userJSON("usr_2"))}"#)
        let store = try await makeStore(through: server, token: rejected, cachedUser: user("usr_1"))

        await store.bootstrap()

        // Only the turned-down account goes; the other takes over (client
        // 2026-10-08: it signed every account out).
        XCTAssertEqual(store.user?.id, "usr_2")
        XCTAssertEqual(MultiAccountStore.accounts.map(\.id), ["usr_2"])
        let activeToken = await TokenStore.shared.read()
        XCTAssertEqual(activeToken, other)
        XCTAssertFalse(MultiAccountStore.isAlreadyLoggedIn("usr_1", activeUserId: store.user?.id, activeToken: activeToken),
                       "its owner can log in again")
    }

    @MainActor
    func test_whenEveryOtherSessionHasEndedTooItSignsOut() async throws {
        let rejected = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_1")
        MultiAccountStore.upsert(token: jwt(expiresIn: 7 * 24 * 3600, sub: "usr_3"), user: try user("usr_3"))
        MultiAccountStore.upsert(token: jwt(expiresIn: 7 * 24 * 3600, sub: "usr_2"), user: try user("usr_2"))
        MultiAccountStore.upsert(token: rejected, user: try user("usr_1"))
        let server = SessionStub()
        server.reply("/auth/me", status: 401, #"{"error":"Unauthorized"}"#)
        let store = try await makeStore(through: server, token: rejected, cachedUser: user("usr_1"))

        await store.bootstrap()

        XCTAssertEqual(store.phase, .signedOut)
        XCTAssertTrue(MultiAccountStore.accounts.isEmpty, "every one was tried, and dropped")
    }

    @MainActor
    func test_afterARejectedSessionItsOwnerLogsInAgainAndSwitchingStillWorks() async throws {
        let rejected = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_1")
        let other = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_2")
        let fresh = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_1")
        MultiAccountStore.upsert(token: other, user: try user("usr_2"))
        MultiAccountStore.upsert(token: rejected, user: try user("usr_1"))
        let server = SessionStub()
        server.reply("/auth/me", token: rejected, status: 401, #"{"error":"Unauthorized"}"#)
        server.reply("/auth/login", #"{"token":"\#(fresh)","user":\#(userJSON("usr_1"))}"#)
        server.reply("/auth/me", token: other, #"{"user":\#(userJSON("usr_2"))}"#)
        let store = try await makeStore(through: server, token: rejected, cachedUser: user("usr_1"))
        await store.bootstrap()
        XCTAssertEqual(store.user?.id, "usr_2", "the saved account took over")
        XCTAssertNil(MultiAccountStore.token(for: "usr_1"))

        await store.signIn(identifier: "a", password: "password")
        XCTAssertEqual(store.user?.id, "usr_1")
        XCTAssertEqual(MultiAccountStore.token(for: "usr_1"), fresh)

        await store.switchAccount(to: "usr_2")
        XCTAssertEqual(store.user?.id, "usr_2")
        XCTAssertEqual(MultiAccountStore.token(for: "usr_1"), fresh, "the account left stays, to switch back to")
    }

    @MainActor
    func test_theAccountInUseGoesByItsIdWhateverTokenItWasSavedWith() async throws {
        // Saved from an earlier sign-in, with another token than the one the
        // server turns down.
        MultiAccountStore.upsert(token: jwt(expiresIn: 6 * 24 * 3600, sub: "usr_1"), user: try user("usr_1"))
        let rejected = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_1")
        let server = SessionStub()
        server.reply("/auth/me", status: 401, #"{"error":"Unauthorized"}"#)
        let store = try await makeStore(through: server, token: rejected, cachedUser: user("usr_1"))

        await store.bootstrap()

        XCTAssertEqual(store.phase, .signedOut)
        XCTAssertFalse(MultiAccountStore.hasLiveSession("usr_1"))
    }

    @MainActor
    func test_aRejectedSessionGoesByItsTokenWhenNoAccountWasShowing() async throws {
        // No account cached to show at launch (a cache an update can't read, a
        // switch cut short): the token the 401 hands over is all there is.
        let rejected = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_1")
        MultiAccountStore.upsert(token: rejected, user: try user("usr_1"))
        let server = SessionStub()
        server.reply("/auth/me", status: 401, #"{"error":"Unauthorized"}"#)
        let store = try await makeStore(through: server, token: rejected, cachedUser: nil)

        await store.bootstrap()

        await eventually("dropped by the token the server turned down") {
            !MultiAccountStore.hasLiveSession("usr_1")
        }
        XCTAssertEqual(store.phase, .signedOut)
    }

    @MainActor
    func test_aRejectedSessionDropsTheAccountsFeedAtOnce() async throws {
        // A feed load in flight when the session ends would land anonymous
        // (its token gone) and its rows report views before the sign-in screen.
        let rejected = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_1")
        let server = SessionStub()
        server.reply("/auth/me", status: 401, #"{"error":"Unauthorized"}"#)
        let store = try await makeStore(through: server, token: rejected, cachedUser: user("usr_1"))
        let feed = FeedStore()
        feed.forYou.postIds = ["p1"]
        store.onAccountScopedReset = { feed.reset() } // as LokipsApp wires it

        await store.bootstrap()

        XCTAssertEqual(store.phase, .signedOut)
        XCTAssertTrue(feed.forYou.postIds.isEmpty, "reset with the sign-out, not after the app hears of it")
    }

    // MARK: Logging one account out (client 2026-10-08)

    @MainActor
    func test_loggingOutSwitchesToTheNextAccountAndKeepsTheOthers() async throws {
        let a = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_a")
        let b = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_b")
        let c = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_c")
        MultiAccountStore.upsert(token: c, user: try user("usr_c"))
        MultiAccountStore.upsert(token: b, user: try user("usr_b"))
        MultiAccountStore.upsert(token: a, user: try user("usr_a"))
        let server = SessionStub()
        server.reply("/auth/me", token: a, #"{"user":\#(userJSON("usr_a"))}"#)
        server.reply("/auth/me", token: b, #"{"user":\#(userJSON("usr_b"))}"#)
        server.reply("/auth/me", token: c, #"{"user":\#(userJSON("usr_c"))}"#)
        server.reply("/auth/logout", token: a, #"{"ok":true}"#)
        let store = try await makeStore(through: server, token: a, cachedUser: user("usr_a"))
        await store.bootstrap()
        XCTAssertEqual(store.user?.id, "usr_a")

        await store.signOut()

        XCTAssertEqual(store.user?.id, "usr_b", "the next account in the switcher's order")
        XCTAssertEqual(MultiAccountStore.accounts.map(\.id), ["usr_b", "usr_c"], "only the account logged out goes")
        let stored = await TokenStore.shared.read()
        XCTAssertEqual(stored, b)
    }

    @MainActor
    func test_aLateRejectionOfTheLoggedOutSessionLeavesTheNextAccountSignedIn() async throws {
        // A request sent with A's token before the logout answers 401 after it.
        let a = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_a")
        let b = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_b")
        MultiAccountStore.upsert(token: b, user: try user("usr_b"))
        MultiAccountStore.upsert(token: a, user: try user("usr_a"))
        let server = SessionStub()
        server.reply("/auth/me", token: a, #"{"user":\#(userJSON("usr_a"))}"#)
        server.reply("/auth/me", token: b, #"{"user":\#(userJSON("usr_b"))}"#)
        server.reply("/auth/logout", token: a, #"{"ok":true}"#)
        let store = try await makeStore(through: server, token: a, cachedUser: user("usr_a"))
        await store.bootstrap()
        await store.signOut()
        XCTAssertEqual(store.user?.id, "usr_b")

        NotificationCenter.default.post(
            name: .lokipsUnauthorized, object: server.client,
            userInfo: [HTTPClient.rejectedTokenKey: a, HTTPClient.rejectedWasCurrentKey: false]
        )
        try await Task.sleep(for: .milliseconds(200))

        XCTAssertEqual(store.user?.id, "usr_b", "still signed in as B")
        XCTAssertEqual(MultiAccountStore.accounts.map(\.id), ["usr_b"])
        let stored = await TokenStore.shared.read()
        XCTAssertEqual(stored, b)
    }

    @MainActor
    func test_theSessionInUseTurnedDownSwitchesToTheNextAccount() async throws {
        // A logged in elsewhere and reset the password there (every session of
        // A's revoked): only A goes from this device.
        let a = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_a")
        let b = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_b")
        MultiAccountStore.upsert(token: b, user: try user("usr_b"))
        MultiAccountStore.upsert(token: a, user: try user("usr_a"))
        let server = SessionStub()
        server.reply("/auth/me", token: a, #"{"user":\#(userJSON("usr_a"))}"#)
        server.reply("/auth/me", token: b, #"{"user":\#(userJSON("usr_b"))}"#)
        let store = try await makeStore(through: server, token: a, cachedUser: user("usr_a"))
        await store.bootstrap()
        XCTAssertEqual(store.user?.id, "usr_a")

        // Any request of A's now: the server says 401 for A's token.
        server.reply("/feed", token: a, status: 401, #"{"error":"Unauthorized"}"#)
        _ = try? await server.client.request(Endpoint(path: "/feed", method: .GET), as: EmptyJSON.self)
        await eventually("B takes over") { store.user?.id == "usr_b" }

        XCTAssertEqual(MultiAccountStore.accounts.map(\.id), ["usr_b"])
        let stored = await TokenStore.shared.read()
        XCTAssertEqual(stored, b)
    }

    @MainActor
    func test_switchingToAnAccountWhoseSessionEndedStaysOnTheOneInUse() async throws {
        let a = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_a")
        let b = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_b")
        MultiAccountStore.upsert(token: b, user: try user("usr_b"))
        MultiAccountStore.upsert(token: a, user: try user("usr_a"))
        let server = SessionStub()
        server.reply("/auth/me", token: a, #"{"user":\#(userJSON("usr_a"))}"#)
        server.reply("/auth/me", token: b, status: 401, #"{"error":"Unauthorized"}"#)
        let store = try await makeStore(through: server, token: a, cachedUser: user("usr_a"))
        await store.bootstrap()

        await store.switchAccount(to: "usr_b")

        XCTAssertEqual(store.user?.id, "usr_a", "back on A, never the sign-in screen")
        XCTAssertEqual(MultiAccountStore.accounts.map(\.id), ["usr_a"], "B's dead session is dropped")
        let stored = await TokenStore.shared.read()
        XCTAssertEqual(stored, a)
    }

    @MainActor
    func test_loggingOutTheOnlyAccountSignsOut() async throws {
        let a = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_a")
        MultiAccountStore.upsert(token: a, user: try user("usr_a"))
        let server = SessionStub()
        server.reply("/auth/me", token: a, #"{"user":\#(userJSON("usr_a"))}"#)
        server.reply("/auth/logout", token: a, #"{"ok":true}"#)
        let store = try await makeStore(through: server, token: a, cachedUser: user("usr_a"))
        await store.bootstrap()

        await store.signOut()

        XCTAssertEqual(store.phase, .signedOut)
        XCTAssertTrue(MultiAccountStore.accounts.isEmpty)
        var stored = await TokenStore.shared.read()
        for _ in 0..<100 where stored != nil {
            try await Task.sleep(for: .milliseconds(20))
            stored = await TokenStore.shared.read()
        }
        XCTAssertNil(stored, "the session's token is gone")
    }

    // MARK: HTTPClient: which session a 401 is about

    @MainActor
    func test_a401ForTheSessionInUseDeletesItAndSaysSo() async throws {
        let a = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_a")
        await TokenStore.shared.write(a)
        let server = SessionStub()
        server.reply("/feed", token: a, status: 401, #"{"error":"Unauthorized"}"#)
        let heard = expectation(forNotification: .lokipsUnauthorized, object: server.client) { note in
            note.userInfo?[HTTPClient.rejectedTokenKey] as? String == a
                && note.userInfo?[HTTPClient.rejectedWasCurrentKey] as? Bool == true
        }

        _ = try? await server.client.request(Endpoint(path: "/feed", method: .GET), as: EmptyJSON.self)

        await fulfillment(of: [heard], timeout: 2)
        let stored = await TokenStore.shared.read()
        XCTAssertNil(stored)
    }

    @MainActor
    func test_a401ForAnEarlierSessionLeavesTheStoredOneAlone() async throws {
        // Sent with A's token; by the time it's turned down, B is stored.
        let a = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_a")
        let b = jwt(expiresIn: 7 * 24 * 3600, sub: "usr_b")
        await TokenStore.shared.write(a)
        let server = SessionStub()
        server.reply("/feed", token: a, status: 401, #"{"error":"Unauthorized"}"#)
        server.beforeReply = { await TokenStore.shared.write(b) }
        let heard = expectation(forNotification: .lokipsUnauthorized, object: server.client) { note in
            note.userInfo?[HTTPClient.rejectedTokenKey] as? String == a
                && note.userInfo?[HTTPClient.rejectedWasCurrentKey] as? Bool == false
        }

        _ = try? await server.client.request(Endpoint(path: "/feed", method: .GET), as: EmptyJSON.self)

        await fulfillment(of: [heard], timeout: 2)
        let stored = await TokenStore.shared.read()
        XCTAssertEqual(stored, b, "the account switched to keeps its session")
    }

    /// An AuthStore that signs in through `server`, on a device whose session
    /// token is `token` and whose last account shown is `cachedUser`.
    @MainActor
    private func makeStore(through server: SessionStub, token: String, cachedUser: User?) async throws -> AuthStore {
        await TokenStore.shared.write(token)
        let cache = try XCTUnwrap(UserDefaults(suiteName: cacheSuite))
        if let cachedUser {
            cache.set(try JSONEncoder().encode(cachedUser), forKey: "lokips.cached_user")
        }
        return AuthStore(service: AuthService(client: server.client), cache: cache)
    }

    /// Waits (up to 2 s) for what the sign-out leaves to a later main-actor turn.
    @MainActor
    private func eventually(_ message: String, _ condition: () -> Bool) async {
        let deadline = Date().addingTimeInterval(2)
        while !condition(), Date() < deadline {
            try? await Task.sleep(nanoseconds: 10_000_000)
        }
        XCTAssertTrue(condition(), message)
    }
}

/// Answers an AuthStore's requests through a stubbed URLSession, by path and by
/// the session token they carry. Each stub answers on its own host, and its
/// client's 401s reach only a store signing in through it.
private final class SessionStub: Sendable {
    private let host = "\(UUID().uuidString.lowercased()).session.test"
    let client: HTTPClient

    /// Runs before each reply is sent (a switch landing while a request is out).
    var beforeReply: (@Sendable () async -> Void)? {
        get { SessionStubProtocol.hook(for: host) }
        set { SessionStubProtocol.setHook(newValue, for: host) }
    }

    init() {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [SessionStubProtocol.self]
        client = HTTPClient(baseURL: URL(string: "https://\(host)/api/v1")!,
                            session: URLSession(configuration: config))
    }

    /// Answers `path`; given a `token`, only the requests carrying it.
    func reply(_ path: String, token: String? = nil, status: Int = 200, _ json: String) {
        SessionStubProtocol.set((status, Data(json.utf8)), for: Self.key(host, path, token))
    }

    static func key(_ host: String, _ path: String, _ token: String?) -> String {
        "\(host)\(path) \(token ?? "*")"
    }
}

private final class SessionStubProtocol: URLProtocol {
    private static let lock = NSLock()
    nonisolated(unsafe) private static var replies: [String: (Int, Data)] = [:]
    nonisolated(unsafe) private static var hooks: [String: @Sendable () async -> Void] = [:]

    static func set(_ reply: (Int, Data), for key: String) {
        lock.withLock { replies[key] = reply }
    }

    static func hook(for host: String) -> (@Sendable () async -> Void)? {
        lock.withLock { hooks[host] }
    }

    static func setHook(_ hook: (@Sendable () async -> Void)?, for host: String) {
        lock.withLock { hooks[host] = hook }
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        let host = request.url?.host ?? ""
        let path = String((request.url?.path ?? "").dropFirst("/api/v1".count))
        let token = request.value(forHTTPHeaderField: "Authorization")
            .map { String($0.dropFirst("Bearer ".count)) }
        let reply = Self.lock.withLock {
            Self.replies[SessionStub.key(host, path, token)] ?? Self.replies[SessionStub.key(host, path, nil)]
        }
        let (status, body) = reply ?? (404, Data(#"{"error":"NotFound"}"#.utf8))
        let response = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: "HTTP/1.1",
                                       headerFields: ["Content-Type": "application/json"])!
        let answer = Reply(protocol: self, response: response, body: body)
        if let hook = Self.hook(for: host) {
            Task { await hook(); answer.send() }
        } else {
            answer.send()
        }
    }

    /// The answer to send, handed to the hook's task (URLProtocol isn't Sendable).
    private final class Reply: @unchecked Sendable {
        let urlProtocol: URLProtocol
        let response: HTTPURLResponse
        let body: Data
        init(protocol: URLProtocol, response: HTTPURLResponse, body: Data) {
            urlProtocol = `protocol`; self.response = response; self.body = body
        }
        func send() {
            urlProtocol.client?.urlProtocol(urlProtocol, didReceive: response, cacheStoragePolicy: .notAllowed)
            urlProtocol.client?.urlProtocol(urlProtocol, didLoad: body)
            urlProtocol.client?.urlProtocolDidFinishLoading(urlProtocol)
        }
    }

    override func stopLoading() {}
}

/// Any JSON object, for requests whose answer the tests don't read.
private struct EmptyJSON: Decodable {}
