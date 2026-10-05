import XCTest
@testable import LokipsiOS

/// Blank 67 on iOS, the profile / sign-up half: the follow button's rules (B7),
/// the session's own follow record (`AuthStore.setFollowing`), the exact
/// username check (A1), where a sign-up 409 lands, and the auth-flow hold that
/// keeps the sign-up form under its email-code step (A2).
///
/// The server's new fields (`isFollowing`, `pending`, `followers`,
/// `/auth/username-available`) are stubbed here, older servers' answers too;
/// the UI tour (`ProfileAuthTour`) runs the same paths against a real Blank 67
/// backend.
@MainActor
final class ProfileAuthTests: XCTestCase {

    private var savedToken: String?
    private var savedAccounts: Data?
    private let cacheSuite = "ProfileAuthTests.\(UUID().uuidString)"

    override func setUp() async throws {
        try await super.setUp()
        savedToken = await TokenStore.shared.read()
        savedAccounts = UserDefaults.standard.data(forKey: "lokips_accounts")
        ProfileCache.removeAll()
    }

    override func tearDown() async throws {
        if let savedToken { await TokenStore.shared.write(savedToken) } else { await TokenStore.shared.delete() }
        UserDefaults.standard.set(savedAccounts, forKey: "lokips_accounts")
        UserDefaults.standard.removePersistentDomain(forName: cacheSuite)
        ProfileCache.removeAll()
        try await super.tearDown()
    }

    // MARK: - The follow button (B7)

    private func user(_ json: String) throws -> User {
        try JSONDecoder().decode(User.self, from: Data(json.utf8))
    }

    func test_theServersViewerFieldsDecideWhenPresent() throws {
        let following = try user(#"{"id":"usr_b","name":"B","username":"b","isFollowing":true,"isFollowRequested":false,"followsYou":true}"#)
        XCTAssertEqual(FollowState.resolve(following, followingList: [], requested: false), .following,
                       "followed from another device: the server knows, the session's list doesn't")
        XCTAssertEqual(following.followsYou, true)

        let notFollowing = try user(#"{"id":"usr_b","name":"B","username":"b","isFollowing":false,"isFollowRequested":false}"#)
        XCTAssertEqual(FollowState.resolve(notFollowing, followingList: ["usr_b"], requested: false), .notFollowing,
                       "the server's word beats a stale list (they removed the viewer as a follower)")

        let requested = try user(#"{"id":"usr_p","name":"P","username":"p","isPrivate":true,"isLocked":true,"isFollowing":false,"isFollowRequested":true}"#)
        XCTAssertEqual(FollowState.resolve(requested, followingList: [], requested: false), .requested,
                       "the locked private stub says the request is pending")
    }

    func test_withoutTheServersFieldsTheSessionsRecordDecides() throws {
        let plain = try user(#"{"id":"usr_b","name":"B","username":"b","followers":7}"#)
        XCTAssertNil(plain.isFollowing)
        XCTAssertNil(plain.isFollowRequested)
        XCTAssertNil(plain.followsYou)
        XCTAssertEqual(FollowState.resolve(plain, followingList: ["usr_b"], requested: false), .following)
        XCTAssertEqual(FollowState.resolve(plain, followingList: [], requested: true), .requested,
                       "a request this session sent survives a refresh on an older backend")
        XCTAssertEqual(FollowState.resolve(plain, followingList: ["usr_x"], requested: false), .notFollowing)
    }

    func test_theViewerFieldsSurviveTheCachedUsersRoundTrip() throws {
        let fetched = try user(#"{"id":"usr_b","name":"B","username":"b","isFollowing":true,"isFollowRequested":false,"followsYou":false}"#)
        let again = try JSONDecoder().decode(User.self, from: JSONEncoder().encode(fetched))
        XCTAssertEqual(again.isFollowing, true)
        XCTAssertEqual(again.isFollowRequested, false)
        XCTAssertEqual(again.followsYou, false)
    }

    func test_followResultDecodesOldAndNewAnswers() throws {
        let decode = { (json: String) in try JSONDecoder().decode(FollowResult.self, from: Data(json.utf8)) }
        XCTAssertEqual(try decode(#"{"ok":true,"isFollowing":true,"pending":false,"followers":12}"#),
                       FollowResult(isFollowing: true, pending: false, followers: 12))
        XCTAssertEqual(try decode(#"{"ok":true,"isFollowing":false,"pending":true}"#),
                       FollowResult(isFollowing: false, pending: true, followers: nil))
        XCTAssertEqual(try decode(#"{"ok":true,"isFollowing":false}"#),
                       FollowResult(isFollowing: false, pending: false, followers: nil),
                       "today's DELETE sends neither")
    }

    func test_theStateAFollowCallLeaves() {
        XCTAssertEqual(FollowState(FollowResult(isFollowing: true)), .following)
        XCTAssertEqual(FollowState(FollowResult(isFollowing: false, pending: true)), .requested)
        XCTAssertEqual(FollowState(FollowResult(isFollowing: false)), .notFollowing)
    }

    func test_theFollowerCountIsTheServersOrMovesOnlyWithARealChange() {
        // The server's count wins whatever was shown.
        XCTAssertEqual(FollowState.followers(after: FollowResult(isFollowing: true, followers: 41),
                                             from: .notFollowing, shown: 99), 41)
        // Older backend: one more on a new follow, one fewer on an unfollow …
        XCTAssertEqual(FollowState.followers(after: FollowResult(isFollowing: true), from: .notFollowing, shown: 10), 11)
        XCTAssertEqual(FollowState.followers(after: FollowResult(isFollowing: false), from: .following, shown: 11), 10)
        // … none for a request, or for withdrawing one …
        XCTAssertEqual(FollowState.followers(after: FollowResult(isFollowing: false, pending: true), from: .notFollowing, shown: 10), 10)
        XCTAssertEqual(FollowState.followers(after: FollowResult(isFollowing: false), from: .requested, shown: 10), 10)
        // … and none twice: following an account already followed isn't a new follower.
        XCTAssertEqual(FollowState.followers(after: FollowResult(isFollowing: true), from: .following, shown: 11), 11)
        XCTAssertEqual(FollowState.followers(after: FollowResult(isFollowing: false), from: .following, shown: 0), 0)
    }

    // MARK: - AuthStore.setFollowing

    private let meJSON = #"{"id":"usr_me","name":"Me","username":"me","email":"me@example.test","emailVerified":true,"isOnboarded":true,"following":2,"followingList":["usr_a","usr_b"]}"#

    func test_setFollowingKeepsTheSessionsListAndCountAndPersistsThem() async throws {
        let server = ProfileAuthStub()
        server.reply("/auth/me", #"{"user":\#(meJSON)}"#)
        let (store, cache) = try await makeSignedInStore(server)

        store.setFollowing(userId: "usr_priya", following: true)
        XCTAssertEqual(store.user?.followingList, ["usr_a", "usr_b", "usr_priya"])
        XCTAssertEqual(store.user?.following, 3)
        XCTAssertEqual(store.phase, .signedIn(try XCTUnwrap(store.user)), "the shown phase carries it")

        store.setFollowing(userId: "usr_priya", following: true)
        XCTAssertEqual(store.user?.following, 3, "confirming the same follow twice counts it once")

        let persisted = try JSONDecoder().decode(User.self, from: try XCTUnwrap(cache.data(forKey: "lokips.cached_user")))
        XCTAssertEqual(persisted.followingList, ["usr_a", "usr_b", "usr_priya"], "a relaunch agrees")

        store.setFollowing(userId: "usr_a", following: false)
        XCTAssertEqual(store.user?.followingList, ["usr_b", "usr_priya"])
        XCTAssertEqual(store.user?.following, 2)

        store.setFollowing(userId: "usr_me", following: true)
        XCTAssertFalse(store.user?.followingList.contains("usr_me") ?? true, "never follows itself")
    }

    func test_aPendingRequestIsRememberedUntilItsAnsweredOrWithdrawn() async throws {
        let server = ProfileAuthStub()
        server.reply("/auth/me", #"{"user":\#(meJSON)}"#)
        let (store, _) = try await makeSignedInStore(server)

        store.setFollowing(userId: "usr_private", following: false, requested: true)
        XCTAssertTrue(store.hasRequestedToFollow("usr_private"))
        XCTAssertFalse(store.user?.followingList.contains("usr_private") ?? true, "a request is not a follow")
        XCTAssertEqual(store.user?.following, 2)

        store.setFollowing(userId: "usr_private", following: false)
        XCTAssertFalse(store.hasRequestedToFollow("usr_private"), "withdrawn")

        store.setFollowing(userId: "usr_private", following: false, requested: true)
        store.setFollowing(userId: "usr_private", following: true)
        XCTAssertFalse(store.hasRequestedToFollow("usr_private"), "approved: now a follow")
        XCTAssertTrue(store.user?.followingList.contains("usr_private") ?? false)
    }

    func test_setFollowingMovesTheCachedProfile() async throws {
        let server = ProfileAuthStub()
        server.reply("/auth/me", #"{"user":\#(meJSON)}"#)
        let (store, _) = try await makeSignedInStore(server)
        ProfileCache.store(try user(#"{"id":"usr_priya","name":"Priya","username":"Priya","followers":5}"#))
        ProfileCache.store(try user(#"{"id":"usr_kim","name":"Kim","username":"kim","followers":5,"isFollowing":true}"#))

        // An older backend sends no count: +1, as the follow is new to the session.
        store.setFollowing(userId: "usr_priya", following: true)
        var priya = try XCTUnwrap(ProfileCache.cached("priya")?.user)
        XCTAssertEqual(priya.followers, 6)
        XCTAssertEqual(priya.isFollowing, true)

        // The server's count wins.
        store.setFollowing(userId: "usr_priya", following: false, followers: 4)
        priya = try XCTUnwrap(ProfileCache.cached("priya")?.user)
        XCTAssertEqual(priya.followers, 4)
        XCTAssertEqual(priya.isFollowing, false)

        // The cached profile already knew Kim was followed (the session's list
        // didn't): it doesn't count that follower a second time.
        store.setFollowing(userId: "usr_kim", following: true)
        XCTAssertEqual(ProfileCache.cached("kim")?.user.followers, 5)

        store.setFollowing(userId: "usr_kim", following: false, requested: true)
        let kim = try XCTUnwrap(ProfileCache.cached("kim")?.user)
        XCTAssertEqual(kim.followers, 4)
        XCTAssertEqual(kim.isFollowRequested, true)
    }

    /// Search rows warm the cache but carry no counts and nothing
    /// viewer-relative: they fill a gap, never replace a fetched profile.
    func test_searchRowsNeverReplaceAFetchedProfile() throws {
        ProfileCache.store(try user(#"{"id":"usr_priya","name":"Priya","username":"priya","followers":7,"isFollowing":true}"#))
        ProfileCache.warm([
            try user(#"{"id":"usr_priya","name":"Priya","username":"priya","followers":0}"#),
            try user(#"{"id":"usr_kim","name":"Kim","username":"kim","followers":0}"#),
        ])
        let priya = try XCTUnwrap(ProfileCache.cached("priya")?.user)
        XCTAssertEqual(priya.followers, 7)
        XCTAssertEqual(priya.isFollowing, true)
        XCTAssertNotNil(ProfileCache.cached("kim"), "a profile nobody fetched yet is still warmed")
    }

    func test_setFollowingWaitsOutAPendingSignup() async throws {
        let server = ProfileAuthStub()
        server.reply("/auth/me", #"{"user":\#(meJSON)}"#)
        server.reply("/auth/signup", status: 201, #"{"pending":true,"email":"second@example.test"}"#)
        let (store, _) = try await makeSignedInStore(server)
        store.holdAuthFlow()
        await store.signUp(name: "Second", username: "second", email: "second@example.test", password: "Password#2026")

        store.setFollowing(userId: "usr_priya", following: true)
        store.abandonPendingSignup()
        store.releaseAuthFlow()
        XCTAssertEqual(store.user?.followingList, ["usr_a", "usr_b"], "no account was signed in to follow with")
    }

    // MARK: - Fetching a profile signed in

    func test_profilesAreFetchedWithTheSessionsTokenAndCarryTheViewerFields() async throws {
        await TokenStore.shared.write("session-token-123")
        let server = ProfileAuthStub()
        server.reply("/users/priya", #"{"user":{"id":"usr_priya","name":"Priya","username":"priya","followers":3,"isFollowing":true,"isFollowRequested":false,"followsYou":true}}"#)

        let fetched = try await UserService(client: server.client).byUsername("priya")

        XCTAssertEqual(server.requests("/users/priya").first?.value(forHTTPHeaderField: "Authorization"),
                       "Bearer session-token-123")
        XCTAssertEqual(fetched.isFollowing, true)
        XCTAssertEqual(fetched.followsYou, true)
    }

    func test_followListsAreFetchedWithTheSessionsToken() async throws {
        await TokenStore.shared.write("session-token-123")
        let server = ProfileAuthStub()
        server.reply("/users/usr_p/followers", #"{"users":[]}"#)

        _ = try await FollowService(client: server.client).followers(of: "usr_p")

        XCTAssertEqual(server.requests("/users/usr_p/followers").first?.value(forHTTPHeaderField: "Authorization"),
                       "Bearer session-token-123", "a private account's approved follower may see its lists")
    }

    // MARK: - The username check (A1)

    private func availability(_ server: ProfileAuthStub, fallback: @escaping @Sendable (String) async throws -> Bool = { _ in
        XCTFail("the fallback runs only when the endpoint is missing"); return false
    }) async -> UsernameAvailability {
        await UsernameAvailability.check("newname", service: AuthService(client: server.client), isTakenFallback: fallback)
    }

    func test_usernameCheckReadsTheExactEndpoint() async throws {
        let server = ProfileAuthStub()
        server.reply("/auth/username-available", #"{"available":false,"reason":"taken"}"#)
        let taken = await availability(server)
        XCTAssertEqual(taken, .taken)
        let request = try XCTUnwrap(server.requests("/auth/username-available").first)
        XCTAssertEqual(URLComponents(url: try XCTUnwrap(request.url), resolvingAgainstBaseURL: false)?
            .queryItems?.first { $0.name == "username" }?.value, "newname")

        server.reply("/auth/username-available", #"{"available":false,"reason":"invalid"}"#)
        let invalid = await availability(server)
        XCTAssertEqual(invalid, .invalid)

        server.reply("/auth/username-available", #"{"available":true,"reason":null}"#)
        let free = await availability(server)
        XCTAssertEqual(free, .available)
    }

    func test_aFailedUsernameCheckNeverSaysAvailable() async {
        let server = ProfileAuthStub()
        server.fail("/auth/username-available", .notConnectedToInternet)
        let offline = await availability(server)
        XCTAssertEqual(offline, .unknown)

        server.reply("/auth/username-available", status: 500, #"{"error":"Internal","message":"boom"}"#)
        let broken = await availability(server)
        XCTAssertEqual(broken, .unknown)

        server.reply("/auth/username-available", status: 429, #"{"error":"TooManyRequests"}"#)
        let throttled = await availability(server)
        XCTAssertEqual(throttled, .unknown)
    }

    func test_anOlderServerWithoutTheEndpointFallsBackToTheOldCheck() async {
        let server = ProfileAuthStub() // unanswered paths 404, like a route the server doesn't have
        let taken = await availability(server) { name in name == "newname" }
        XCTAssertEqual(taken, .taken)
        let free = await availability(server) { _ in false }
        XCTAssertEqual(free, .available)
        let failed = await availability(server) { _ in throw APIError.network(URLError(.timedOut)) }
        XCTAssertEqual(failed, .unknown)
    }

    // MARK: - Where a sign-up 409 lands

    func test_aConflictGoesToTheStepOfItsField() {
        XCTAssertEqual(SignupConflict(APIError.conflict(message: "username already taken")),
                       .username(message: "username already taken"))
        XCTAssertEqual(SignupConflict(APIError.conflict(message: "username @newbie was just taken — go back and choose another")),
                       .username(message: "username @newbie was just taken — go back and choose another"),
                       "verified first by someone else: back to the username step")
        XCTAssertEqual(SignupConflict(APIError.conflict(message: "username or email already registered")),
                       .username(message: "username or email already registered"))
        XCTAssertEqual(SignupConflict(APIError.conflict(message: "email already registered")),
                       .email(message: "email already registered"))
        XCTAssertNil(SignupConflict(APIError.server(statusCode: 400, message: "invalid or expired code", requestId: nil)),
                     "a wrong code stays on the code step")
        XCTAssertNil(SignupConflict(APIError.network(URLError(.notConnectedToInternet))))
        XCTAssertNil(SignupConflict(APIError.conflict(message: "that phone number is already in use")))
        XCTAssertNil(SignupConflict(nil))
    }

    // MARK: - The sign-up hold (A2)

    func test_backFromTheCodeDropsOnlyThePendingSignupWhenSignedOut() async throws {
        await TokenStore.shared.delete()
        let server = ProfileAuthStub()
        server.reply("/auth/signup", status: 201, #"{"pending":true,"email":"new@example.test"}"#)
        let store = try makeStore(server)
        await store.bootstrap()
        XCTAssertEqual(store.phase, .signedOut)

        store.holdAuthFlow()
        await store.signUp(name: "New", username: "newbie", email: "new@example.test", password: "Password#2026")
        XCTAssertNil(store.lastError)
        XCTAssertEqual(store.pendingEmail, "new@example.test")
        XCTAssertEqual(store.phase, .signedOut, "held: the screen behind the form never changed")

        store.abandonPendingSignup()
        XCTAssertNil(store.pendingEmail)
        XCTAssertEqual(store.phase, .signedOut)
        XCTAssertTrue(store.isAuthFlowHeld, "the form is still up")

        // Sent again — a new username after a 409, a corrected password.
        await store.signUp(name: "New", username: "newbie2", email: "new@example.test", password: "Password#2026")
        XCTAssertEqual(store.pendingEmail, "new@example.test")
        store.abandonPendingSignup()
        store.releaseAuthFlow()
        XCTAssertEqual(store.phase, .signedOut)
        XCTAssertFalse(store.isAuthFlowHeld)
        XCTAssertNil(store.pendingEmail)
    }

    func test_backFromTheCodeNeverSwitchesOrSignsOutTheAccountBeingAddedTo() async throws {
        let server = ProfileAuthStub()
        server.reply("/auth/me", #"{"user":\#(meJSON)}"#)
        server.reply("/auth/signup", status: 201, #"{"pending":true,"email":"second@example.test"}"#)
        let other = SavedAccount(id: "usr_other", token: "other-token", name: "Other", username: "other", avatar: nil)
        UserDefaults.standard.set(try JSONEncoder().encode([other]), forKey: "lokips_accounts")
        let (store, _) = try await makeSignedInStore(server)
        let token = await TokenStore.shared.read()

        store.holdAuthFlow()
        await store.signUp(name: "Second", username: "second", email: "second@example.test", password: "Password#2026")
        XCTAssertNil(store.user, "a pending signup reads as nobody — what AddAccountCover must not close on")
        XCTAssertEqual(store.phase, .signedIn(try user(meJSON)), "the app behind the cover is untouched")

        store.abandonPendingSignup()
        XCTAssertEqual(store.user?.id, "usr_me", "back to the account being added to, not a switch")
        let tokenAfter = await TokenStore.shared.read()
        XCTAssertEqual(tokenAfter, token)
        XCTAssertTrue(MultiAccountStore.accounts.contains { $0.id == "usr_other" })

        // A second attempt still knows whom to come back to.
        await store.signUp(name: "Second", username: "second2", email: "second@example.test", password: "Password#2026")
        store.abandonPendingSignup()
        store.releaseAuthFlow()
        XCTAssertEqual(store.user?.id, "usr_me")
        XCTAssertEqual(store.phase, .signedIn(try user(meJSON)))
    }

    func test_aVerifiedCodeLetsTheNewSessionOutOnRelease() async throws {
        await TokenStore.shared.delete()
        let server = ProfileAuthStub()
        server.reply("/auth/signup", status: 201, #"{"pending":true,"email":"new@example.test"}"#)
        server.reply("/auth/email-verify/confirm",
                     #"{"ok":true,"token":"fresh-token","user":{"id":"usr_new","name":"New","username":"newbie","email":"new@example.test","emailVerified":true}}"#)
        let store = try makeStore(server)
        await store.bootstrap()
        store.holdAuthFlow()
        await store.signUp(name: "New", username: "newbie", email: "new@example.test", password: "Password#2026")

        try await store.confirmEmailOTP(code: "000000")
        XCTAssertEqual(store.user?.id, "usr_new", "the form sees the new account …")
        XCTAssertEqual(store.phase, .signedOut, "… the app behind it not yet")

        store.releaseAuthFlow()
        XCTAssertEqual(store.phase.signedInId, "usr_new")
        let token = await TokenStore.shared.read()
        XCTAssertEqual(token, "fresh-token")
    }

    func test_aUsernameTakenAtVerifyLeavesTheFormToFixIt() async throws {
        await TokenStore.shared.delete()
        let server = ProfileAuthStub()
        server.reply("/auth/signup", status: 201, #"{"pending":true,"email":"new@example.test"}"#)
        server.reply("/auth/email-verify/confirm", status: 409,
                     #"{"statusCode":409,"code":"Conflict","error":"Conflict","message":"username @newbie was just taken — go back and choose another"}"#)
        let store = try makeStore(server)
        await store.bootstrap()
        store.holdAuthFlow()
        await store.signUp(name: "New", username: "newbie", email: "new@example.test", password: "Password#2026")

        do {
            try await store.confirmEmailOTP(code: "000000")
            XCTFail("the confirm should have been refused")
        } catch {
            XCTAssertEqual(SignupConflict(error), .username(message: "username @newbie was just taken — go back and choose another"))
        }
        XCTAssertEqual(store.pendingEmail, "new@example.test", "still pending until the form goes back")
        store.abandonPendingSignup()
        XCTAssertNil(store.pendingEmail)
        XCTAssertEqual(store.phase, .signedOut)
        XCTAssertTrue(store.isAuthFlowHeld)
    }

    func test_abandonOutsideAHoldPutsBackThePhaseTheSignupReplaced() async throws {
        await TokenStore.shared.delete()
        let server = ProfileAuthStub()
        server.reply("/auth/signup", status: 201, #"{"pending":true,"email":"new@example.test"}"#)
        let store = try makeStore(server)
        await store.bootstrap()

        await store.signUp(name: "New", username: "newbie", email: "new@example.test", password: "Password#2026")
        XCTAssertEqual(store.phase, .pendingEmailVerification(email: "new@example.test"),
                       "unheld, the root's EmailVerificationView fallback shows it")
        store.abandonPendingSignup()
        XCTAssertEqual(store.phase, .signedOut)

        store.abandonPendingSignup()
        XCTAssertEqual(store.phase, .signedOut, "nothing pending: nothing to do")
    }

    func test_followUpdatesAreTheSameSessionForTheApp() throws {
        let me = try user(meJSON)
        var followedMore = me
        followedMore.followingList.append("usr_priya")
        XCTAssertTrue(LokipsApp.isSameSession(.signedIn(me), .signedIn(followedMore)),
                      "a follow doesn't re-run sign-in work (identify, push registration)")
        var upgraded = me
        upgraded.subscriptionTier = .portfolio
        XCTAssertFalse(LokipsApp.isSameSession(.signedIn(me), .signedIn(upgraded)))
        XCTAssertFalse(LokipsApp.isSameSession(.bootstrapping, .signedIn(me)))
        XCTAssertFalse(LokipsApp.isSameSession(.signedIn(me), .signedOut))
    }

    // MARK: - Helpers

    private func makeStore(_ server: ProfileAuthStub) throws -> AuthStore {
        let cache = try XCTUnwrap(UserDefaults(suiteName: cacheSuite))
        return AuthStore(service: AuthService(client: server.client), cache: cache)
    }

    /// An AuthStore signed in as `meJSON` (its `/auth/me` stubbed on `server`).
    private func makeSignedInStore(_ server: ProfileAuthStub) async throws -> (AuthStore, UserDefaults) {
        await TokenStore.shared.write("me-token")
        let cache = try XCTUnwrap(UserDefaults(suiteName: cacheSuite))
        cache.set(Data(meJSON.utf8), forKey: "lokips.cached_user")
        let store = AuthStore(service: AuthService(client: server.client), cache: cache)
        await store.bootstrap()
        XCTAssertEqual(store.user?.id, "usr_me")
        return (store, cache)
    }
}

private extension AuthStore.Phase {
    var signedInId: String? {
        if case .signedIn(let user) = self { return user.id }
        return nil
    }
}

/// Answers requests through a stubbed URLSession, by path, on a host of its own,
/// and keeps what was asked. Unanswered paths get the 404 a server gives for a
/// route it doesn't have.
private final class ProfileAuthStub: Sendable {
    private let host = "\(UUID().uuidString.lowercased()).profile-auth.test"
    let client: HTTPClient

    init() {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [ProfileAuthStubProtocol.self]
        client = HTTPClient(baseURL: URL(string: "https://\(host)/api/v1")!,
                            session: URLSession(configuration: config))
    }

    func reply(_ path: String, status: Int = 200, _ json: String) {
        ProfileAuthStubProtocol.set(.answer(status, Data(json.utf8)), for: host + path)
    }

    func fail(_ path: String, _ code: URLError.Code) {
        ProfileAuthStubProtocol.set(.failure(code), for: host + path)
    }

    func requests(_ path: String) -> [URLRequest] {
        ProfileAuthStubProtocol.requests(on: host + path)
    }
}

private final class ProfileAuthStubProtocol: URLProtocol {
    enum Reply { case answer(Int, Data), failure(URLError.Code) }

    private static let lock = NSLock()
    nonisolated(unsafe) private static var replies: [String: Reply] = [:]
    nonisolated(unsafe) private static var seen: [String: [URLRequest]] = [:]

    static func set(_ reply: Reply, for key: String) {
        lock.withLock { replies[key] = reply }
    }

    static func requests(on key: String) -> [URLRequest] {
        lock.withLock { seen[key] ?? [] }
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        let url = request.url!
        let key = (url.host ?? "") + String(url.path.dropFirst("/api/v1".count))
        let reply = Self.lock.withLock {
            Self.seen[key, default: []].append(request)
            return Self.replies[key]
        } ?? .answer(404, Data(#"{"error":"NotFound","message":"route not found"}"#.utf8))
        switch reply {
        case .failure(let code):
            client?.urlProtocol(self, didFailWithError: URLError(code))
        case .answer(let status, let body):
            let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1",
                                           headerFields: ["Content-Type": "application/json"])!
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: body)
            client?.urlProtocolDidFinishLoading(self)
        }
    }

    override func stopLoading() {}
}
