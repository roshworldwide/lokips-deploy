import XCTest

/// Harness tour for Blank 67's profile and sign-up fixes: the follow button
/// after a refresh (B7), a profile photo shown large (B9), the username not
/// held until an email is verified (A1) and Back on the email-code step (A2).
///
/// Needs the real backend on localhost:4000, or `TEST_RUNNER_API_ORIGIN`
/// (NODE_ENV=development so the code 000000 is accepted, a throwaway local
/// database) seeded by `tools/seed_navbar_tour.sh` then
/// `tools/seed_profile_auth_tour.sh`; skips when it isn't reachable, so it is
/// CI-safe. Build the app with the matching `API_BASE_URL=<origin>/api/v1`.
/// Screenshots go to $SHOT_DIR (export `TEST_RUNNER_SHOT_DIR=`).
///
/// Every test leaves the seed as it found it — navtester follows priyasharma,
/// nobody has a request out to meeraprivate — and each sign-up makes accounts
/// of its own, so the tests run in any order and again.
///
/// On a re-created database, clear the app's saved sessions first (with the
/// app not running): `xcrun simctl spawn <udid> defaults delete <data
/// container>/Library/Preferences/com.lokips.ios lokips_accounts`. Sessions
/// saved against a dropped database outlive it, a log out falls back to the
/// oldest saved one (`AuthStore.signOut`), that one 401s, and
/// test_addAccountSignupKeepsTheCoverAndTheSession lands signed out instead
/// of back on navtester.
@MainActor
final class ProfileAuthTour: XCTestCase {
    private let password = "NavTest#2026x"
    private var app = XCUIApplication()
    private var notes: [String] = []
    private let stamp = String(Int(Date().timeIntervalSince1970) % 100_000_000)

    private var env: [String: String] { ProcessInfo.processInfo.environment }
    private var apiOrigin: String { env["API_ORIGIN"] ?? "http://localhost:4000" }
    private var shotDir: String? { env["SHOT_DIR"] }

    override func setUp() {
        continueAfterFailure = false
    }

    // MARK: - A2: Back on the email-code step keeps everything

    func test_signupBackFromTheCodeKeepsEveryField() async throws {
        try await requireBackend()
        launchSignedOut()
        let name = "Back Tester"
        let email = "back\(stamp)@example.test"
        let username = "bk\(stamp)"

        startSignup()
        fillStepOne(name: name, email: email)
        chooseUsername(username)
        enterPassword()
        tapHittable("Create account")
        waitForCodeStep("a2-1-code-step")

        // Back: the password step, the password still there.
        tapBack()
        XCTAssertTrue(app.staticTexts["You'll need a password"].waitForExistence(timeout: 10), "Back didn't land on the password step")
        let dots = (app.secureTextFields["Password"].firstMatch.value as? String) ?? ""
        XCTAssertEqual(dots.count, password.count, "the password was cleared")
        app.buttons["revealPassword"].firstMatch.tap()
        XCTAssertEqual(app.textFields["Password"].firstMatch.value as? String, password)
        shot("a2-2-back-to-password")

        // Back again: the username step, as it was.
        tapBack()
        XCTAssertTrue(app.staticTexts["Choose your username"].waitForExistence(timeout: 10))
        XCTAssertEqual(app.textFields["@ username"].firstMatch.value as? String, username)
        XCTAssertTrue(app.staticTexts["✓ @\(username) is available"].exists, "the username lost its check")
        shot("a2-3-back-to-username")

        // And the first step.
        tapBack()
        XCTAssertTrue(app.staticTexts["Create your account"].waitForExistence(timeout: 10))
        XCTAssertEqual(app.textFields["Name"].firstMatch.value as? String, name)
        XCTAssertEqual(app.textFields["Email"].firstMatch.value as? String, email)
        for picked in ["January", "1", "2020"] {
            XCTAssertTrue(buttonStarting(with: picked).exists, "date of birth lost \(picked)")
        }
        shot("a2-4-back-to-step-one")

        // Forward again and finish: a fresh code, then onboarding.
        tapHittable("Next")
        XCTAssertTrue(app.staticTexts["✓ @\(username) is available"].waitForExistence(timeout: 15))
        tapHittable("Next")
        XCTAssertTrue(app.staticTexts["You'll need a password"].waitForExistence(timeout: 10))
        tapHittable("Create account")
        waitForCodeStep("a2-5-code-again")
        onboardAfterwards(username)
        enterCode()
        XCTAssertTrue(app.staticTexts["What are you interested in?"].waitForExistence(timeout: 30), "a verified code didn't reach onboarding")
        dismissSystemAlerts()
        shot("a2-6-onboarding")
    }

    /// The username step says when a name is taken; on the code step a swipe
    /// down (the sheet's own "back") goes one step back instead of closing
    /// sign-up, and so does a swipe in from the left edge on any later step.
    func test_signupSwipesGoBackOneStepAndATakenNameSaysSo() async throws {
        try await requireBackend()
        launchSignedOut()
        let name = "Swipe Tester"
        let email = "swipe\(stamp)@example.test"
        let username = "sw\(stamp)"

        // Before the code a swipe down still closes the sheet — and it opens
        // again: the proxied delegate (onSheetDismissAttempt) still reaches
        // SwiftUI's, which clears the sheet's binding.
        startSignup()
        swipeSheetDown()
        if !app.textFields["Name"].firstMatch.waitForNonExistence(timeout: 10) { shot("a2s-0-step1-after-swipe") }
        XCTAssertFalse(app.textFields["Name"].firstMatch.exists, "a swipe down on step 1 didn't close sign-up")
        startSignup()

        fillStepOne(name: name, email: email)

        // Taken: one of seed_navbar_tour.sh's accounts.
        let field = app.textFields["@ username"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10), "no username step")
        field.tap(); field.typeText("priyasharma")
        XCTAssertTrue(app.staticTexts["✗ @priyasharma is already taken. Try another."].waitForExistence(timeout: 20),
                      "a taken username wasn't called taken")
        XCTAssertFalse(app.buttons["Next"].firstMatch.isEnabled, "Next must wait for a free username")
        shot("a1a-1-taken")
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: "priyasharma".count))
        field.typeText(username)
        XCTAssertTrue(app.staticTexts["✓ @\(username) is available"].waitForExistence(timeout: 20))
        shot("a1a-2-available")
        tapHittable("Next")
        enterPassword()
        tapHittable("Create account")
        waitForCodeStep("a2s-1-code-step")

        // Swipe the sheet down: it stays up, one step back, everything kept.
        swipeSheetDown()
        if !app.staticTexts["You'll need a password"].waitForExistence(timeout: 10) { shot("a2s-0-after-swipe") }
        XCTAssertTrue(app.staticTexts["You'll need a password"].exists,
                      "a swipe down on the code step didn't go back to the password step")
        let dots = (app.secureTextFields["Password"].firstMatch.value as? String) ?? ""
        XCTAssertEqual(dots.count, password.count, "the password was cleared")
        shot("a2s-2-swiped-down-to-password")

        // In from the left edge: the username step, as it was.
        edgeSwipeBack()
        XCTAssertTrue(app.staticTexts["Choose your username"].waitForExistence(timeout: 10),
                      "an edge swipe didn't go one step back")
        XCTAssertEqual(app.textFields["@ username"].firstMatch.value as? String, username)
        shot("a2s-3-edge-swiped-to-username")

        // On again, and the code still verifies.
        tapHittable("Next")
        XCTAssertTrue(app.staticTexts["You'll need a password"].waitForExistence(timeout: 10))
        tapHittable("Create account")
        waitForCodeStep("a2s-4-code-again")
        onboardAfterwards(username)
        enterCode()
        XCTAssertTrue(app.staticTexts["What are you interested in?"].waitForExistence(timeout: 30),
                      "a verified code didn't reach onboarding")
        dismissSystemAlerts()
        shot("a2s-5-onboarding")
    }

    /// Sign-up from the drawer's "Create a new account", signed in: the code
    /// step stays inside the add-account cover (the parked pending signup reads
    /// as no user, which must not close it), Back keeps the form, and closing
    /// it unverified leaves navtester signed in — no sign-out, no switch. A
    /// second go verifies and lands on the new account's onboarding.
    func test_addAccountSignupKeepsTheCoverAndTheSession() async throws {
        try await requireBackend()
        try await launchSignedIn()

        openCreateNewAccount()
        let username = "aa\(stamp)"
        fillStepOne(name: "Added Tester", email: "added\(stamp)@example.test")
        chooseUsername(username)
        enterPassword()
        tapHittable("Create account")
        waitForCodeStep("aa-1-code-in-cover")

        tapBack()
        XCTAssertTrue(app.staticTexts["You'll need a password"].waitForExistence(timeout: 10),
                      "Back from the code didn't stay in the cover on the password step")
        shot("aa-2-back-in-cover")

        // Close it unverified: navtester is still the account (the cover
        // closes onto the drawer it was opened from).
        tapBack(); tapBack(); tapBack()
        XCTAssertTrue(app.textFields["Name"].firstMatch.waitForNonExistence(timeout: 15), "the form didn't close")
        let logout = app.buttons["Log out @navtester"].firstMatch
        if !logout.waitForExistence(timeout: 5) { home.tap() }
        XCTAssertTrue(logout.waitForExistence(timeout: 10),
                      "abandoning the sign-up signed navtester out or switched accounts")
        shot("aa-3-still-navtester")

        // Again, to the end: the new account's onboarding.
        openCreateNewAccount()
        let second = "ab\(stamp)"
        fillStepOne(name: "Added Tester", email: "added2\(stamp)@example.test")
        chooseUsername(second)
        enterPassword()
        tapHittable("Create account")
        waitForCodeStep("aa-4-code-again")
        onboardAfterwards(second)
        enterCode()
        XCTAssertTrue(app.staticTexts["What are you interested in?"].waitForExistence(timeout: 30),
                      "a verified code in the cover didn't reach the new account's onboarding")
        dismissSystemAlerts()
        shot("aa-5-onboarding")

        // Leave navtester the only account, as the seed has it (other tours
        // expect a stray account's Log out to reach the landing page): onboard
        // the new one so it has a Log out, relaunch, and log it out —
        // navtester's saved session takes over.
        await Self.onboardViaAPI(origin: apiOrigin, username: second, password: password)
        app.terminate()
        app.launch()
        XCTAssertTrue(home.waitForExistence(timeout: 30), "the new account didn't come up after onboarding")
        dismissSystemAlerts()
        home.tap()
        let logoutNew = app.buttons["Log out @\(second)"].firstMatch
        XCTAssertTrue(logoutNew.waitForExistence(timeout: 10), "relaunched as someone other than @\(second)")
        logoutNew.tap()
        XCTAssertTrue(home.waitForExistence(timeout: 20))
        sleep(2)
        dismissSystemAlerts()
        home.tap()
        XCTAssertTrue(app.buttons["Log out @navtester"].firstMatch.waitForExistence(timeout: 10),
                      "logging the added account out didn't return to navtester")
        closeDrawer()
    }

    // MARK: - A1: the username is free until someone verifies with it

    func test_signupUsernameTakenWhileAwaitingTheCode() async throws {
        try await requireBackend()
        launchSignedOut()
        let name = "Race Tester"
        let email = "race\(stamp)@example.test"
        let username = "rc\(stamp)"

        startSignup()
        fillStepOne(name: name, email: email)
        chooseUsername(username)
        enterPassword()
        tapHittable("Create account")
        waitForCodeStep("a1-1-code-step")

        // Someone else signs up with the same name and verifies first.
        let (signup, _) = try await api("POST", "/auth/signup", ["name": "Race Winner", "username": username,
                                                                   "email": "winner\(stamp)@example.test", "password": password])
        XCTAssertEqual(signup, 201, "a pending signup must not hold its username")
        let (confirm, _) = try await api("POST", "/auth/email-verify/confirm", ["email": "winner\(stamp)@example.test", "code": "000000"])
        XCTAssertEqual(confirm, 200)

        enterCode()
        let taken = app.staticTexts["username @\(username) was just taken — go back and choose another"]
        XCTAssertTrue(taken.waitForExistence(timeout: 20), "the 409 didn't land on the username step with the server's words")
        XCTAssertTrue(app.staticTexts["Choose your username"].exists)
        XCTAssertEqual(app.textFields["@ username"].firstMatch.value as? String, username)
        XCTAssertFalse(app.buttons["Next"].firstMatch.isEnabled, "Next must wait for another username")
        shot("a1-2-username-taken")

        // Everything else is still there.
        tapBack()
        XCTAssertEqual(app.textFields["Name"].firstMatch.value as? String, name)
        XCTAssertEqual(app.textFields["Email"].firstMatch.value as? String, email)
        tapHittable("Next")

        // A new name, then on with the same password.
        let field = app.textFields["@ username"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: 0.5)).tap()
        field.typeText("x")
        XCTAssertTrue(app.staticTexts["✓ @\(username)x is available"].waitForExistence(timeout: 20))
        XCTAssertFalse(taken.exists, "the server's message stays after the username changed")
        shot("a1-3-new-username")
        tapHittable("Next")
        XCTAssertTrue(app.staticTexts["You'll need a password"].waitForExistence(timeout: 10))
        let dots = (app.secureTextFields["Password"].firstMatch.value as? String) ?? ""
        XCTAssertEqual(dots.count, password.count, "the password was cleared")
        tapHittable("Create account")
        waitForCodeStep("a1-4-code-again")
        onboardAfterwards("\(username)x")
        enterCode()
        XCTAssertTrue(app.staticTexts["What are you interested in?"].waitForExistence(timeout: 30), "the second try didn't verify")
        dismissSystemAlerts()
        shot("a1-5-verified")
    }

    // MARK: - A1 for companies: the Company User ID is the username

    func test_companySignupUserIdTakenWhileAwaitingTheCode() async throws {
        try await requireBackend()
        launchSignedOut()
        let userId = "co\(stamp)"
        let adminEmail = "admin\(stamp)@acmetest.com"

        tapHittable("Company")
        let companyName = app.textFields["Enter your company name"].firstMatch
        XCTAssertTrue(companyName.waitForExistence(timeout: 15), "the company form didn't open")
        companyName.tap(); companyName.typeText("Acme \(stamp)\n")
        let idField = app.textFields["companyuserid"].firstMatch
        idField.tap(); idField.typeText(userId + "\n")
        XCTAssertTrue(app.staticTexts["✓ @\(userId) is available"].waitForExistence(timeout: 20))
        pick(menu: "Select industry", "Technology")
        pick(menu: "Select company size", "1-10 employees")
        tapHittable("Next")

        let contact = app.textFields["contact@company.com"].firstMatch
        XCTAssertTrue(contact.waitForExistence(timeout: 10))
        contact.tap(); contact.typeText("contact\(stamp)@acmetest.com\n")
        let city = app.textFields["Mumbai"].firstMatch
        city.tap(); city.typeText("Pune\n")
        tapHittable("Next")

        let about = app.descendants(matching: .any)
            .matching(NSPredicate(format: "label BEGINSWITH 'Tell us about your company' OR placeholderValue BEGINSWITH 'Tell us about your company'"))
            .firstMatch
        XCTAssertTrue(about.waitForExistence(timeout: 10))
        about.tap(); about.typeText("We make test companies.")
        // The description is multi-line, so its keyboard stays up over Next;
        // the tagline's Return puts it away.
        let tagline = app.textFields["A short, catchy tagline (e.g., 'Innovating the future')"].firstMatch
        tagline.tap(); tagline.typeText("Tested on a simulator\n")
        tapHittable("Next")

        let admin = app.textFields["admin@yourcompany.com"].firstMatch
        XCTAssertTrue(admin.waitForExistence(timeout: 10))
        admin.tap(); admin.typeText(adminEmail + "\n")
        // In the clear: an email then two secure fields reads to iOS as a
        // sign-up form, and AutoFill drops a generated strong password into
        // both the moment one is focused — typing never reaches them.
        for placeholder in ["Enter password", "Confirm password"] {
            reveal(app.secureTextFields[placeholder].firstMatch)
            let field = app.textFields[placeholder].firstMatch
            XCTAssertTrue(field.waitForExistence(timeout: 5), "\(placeholder) didn't show in the clear")
            field.tap(); field.typeText(password + "\n")
            XCTAssertEqual(field.value as? String, password)
        }
        tapHittable("Continue to Verification")
        let codeStep = app.staticTexts["Verify Your Email"]
        if !codeStep.waitForExistence(timeout: 20) { shot("a1c-0-no-code-step") }
        XCTAssertTrue(codeStep.exists, "no code step")
        shot("a1c-1-code-step")

        // Back from the code: step 4, everything kept.
        tapBack()
        XCTAssertTrue(app.staticTexts["Account Credentials"].waitForExistence(timeout: 10), "Back didn't land on step 4")
        XCTAssertTrue(textField(withValue: adminEmail).exists, "the admin email was cleared")
        XCTAssertEqual(app.textFields.matching(NSPredicate(format: "value == %@", password)).count, 2,
                       "the passwords were cleared")
        shot("a1c-2-back-to-credentials")
        tapHittable("Continue to Verification")
        XCTAssertTrue(app.staticTexts["Verify Your Email"].waitForExistence(timeout: 20))

        // Someone verifies an account with that Company User ID first.
        let (signup, _) = try await api("POST", "/auth/signup", ["name": "Other Co", "username": userId,
                                                                   "email": "other\(stamp)@acmetest.com", "password": password])
        XCTAssertEqual(signup, 201)
        let (confirm, _) = try await api("POST", "/auth/email-verify/confirm", ["email": "other\(stamp)@acmetest.com", "code": "000000"])
        XCTAssertEqual(confirm, 200)

        let code = app.textFields["Enter 6-digit code"].firstMatch
        code.tap(); code.typeText("000000")
        tapHittable("Verify & Create Account")
        let taken = app.staticTexts["username @\(userId) was just taken — go back and choose another"]
        XCTAssertTrue(taken.waitForExistence(timeout: 20), "the 409 didn't land on step 1 with the server's words")
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Step 1 of'")).firstMatch.exists)
        XCTAssertTrue(textField(withValue: "Acme \(stamp)").exists, "the company name was cleared")
        shot("a1c-3-user-id-taken")

        tapBack() // Close: the pending signup goes with the form.
        XCTAssertTrue(app.buttons["Sign in"].firstMatch.waitForExistence(timeout: 15))
    }

    // MARK: - B7: Following stays Following

    func test_followSurvivesRefreshAndRevisit() async throws {
        try await requireBackend()
        let nav = try await token("navtester")
        let priya = try await profileJSON("priyasharma")
        let priyaId = try XCTUnwrap(priya["id"] as? String)
        try await api("DELETE", "/follows/\(priyaId)", token: nav)
        let start = try await followers("priyasharma")

        try await launchSignedIn()
        openProfile(search: "priya", handle: "priyasharma", name: "Priya Sharma")
        XCTAssertTrue(followButton("Follow").waitForExistence(timeout: 15), "not following yet: the button should say Follow")
        XCTAssertEqual(shownFollowers(), start)

        followButton("Follow").tap()
        XCTAssertTrue(followButton("Following").waitForExistence(timeout: 15))
        XCTAssertEqual(shownFollowers(), start + 1)
        shot("b7-1-followed")

        // Pull to refresh, with a change on the server to prove it refetched.
        let priyaToken = try await token("priyasharma")
        let bio1 = "Refreshed \(stamp) a"
        try await api("PATCH", "/users/me", ["bio": bio1], token: priyaToken)
        XCTAssertTrue(pullToRefresh(expecting: app.staticTexts[bio1], "b7-x-not-refreshed-1"), "the pull didn't refetch the profile")
        XCTAssertTrue(followButton("Following").exists, "a refresh turned Following back into Follow")
        XCTAssertFalse(followButton("Follow").exists)
        XCTAssertEqual(shownFollowers(), start + 1, "the refresh counted the follower again")
        let serverCount = try await followers("priyasharma")
        XCTAssertEqual(serverCount, start + 1)
        shot("b7-2-refreshed")

        // Leave and come back.
        tapBack()
        openFromResults(handle: "priyasharma", name: "Priya Sharma")
        XCTAssertTrue(followButton("Following").waitForExistence(timeout: 15), "revisiting lost Following")
        XCTAssertEqual(shownFollowers(), start + 1)
        shot("b7-3-revisited")

        // Unfollow, refresh: Follow, and the count back where it started.
        followButton("Following").tap()
        XCTAssertTrue(followButton("Follow").waitForExistence(timeout: 15))
        XCTAssertEqual(shownFollowers(), start)
        let bio2 = "Refreshed \(stamp) b"
        try await api("PATCH", "/users/me", ["bio": bio2], token: priyaToken)
        XCTAssertTrue(pullToRefresh(expecting: app.staticTexts[bio2], "b7-x-not-refreshed-2"), "the pull didn't refetch the profile")
        XCTAssertTrue(followButton("Follow").exists)
        XCTAssertEqual(shownFollowers(), start)
        shot("b7-4-unfollowed-refreshed")

        try await api("PATCH", "/users/me", ["bio": ""], token: priyaToken)
        try await api("POST", "/follows/\(priyaId)", token: nav) // the seed's state
    }

    func test_requestToAPrivateAccountSurvivesRefresh() async throws {
        try await requireBackend()
        let meera = try await token("meeraprivate")
        let navProfile = try await profileJSON("navtester")
        let navId = try XCTUnwrap(navProfile["id"] as? String)
        try await api("POST", "/follows/\(navId)/decline", token: meera) // no request left from an earlier run

        try await launchSignedIn()
        openProfile(search: "meera", handle: "meeraprivate", name: "Meera Private")
        XCTAssertTrue(app.staticTexts["This account is private"].waitForExistence(timeout: 15))
        XCTAssertFalse(app.buttons["profile-avatar"].exists, "no photo: the letter avatar stays a picture")
        let start = shownFollowers()
        followButton("Follow").tap()
        XCTAssertTrue(followButton("Requested").waitForExistence(timeout: 15), "a private account should say Requested")
        XCTAssertEqual(shownFollowers(), start, "a request isn't a follower")
        shot("b7p-1-requested")

        // Refresh (her new name proves the profile was fetched again).
        try await api("PATCH", "/users/me", ["name": "Meera P \(stamp)"], token: meera)
        pullToRefresh()
        XCTAssertTrue(app.navigationBars["Meera P \(stamp)"].waitForExistence(timeout: 20), "the pull didn't refetch the profile")
        XCTAssertTrue(followButton("Requested").exists, "a refresh lost the pending request")
        XCTAssertEqual(shownFollowers(), start)
        shot("b7p-2-refreshed")

        tapBack()
        openFromResults(handle: "meeraprivate", name: "Meera P \(stamp)")
        XCTAssertTrue(followButton("Requested").waitForExistence(timeout: 15), "revisiting lost Requested")

        // Withdraw.
        followButton("Requested").tap()
        XCTAssertTrue(followButton("Follow").waitForExistence(timeout: 15))
        shot("b7p-3-withdrawn")

        try await api("PATCH", "/users/me", ["name": "Meera Private"], token: meera)
        try await api("POST", "/follows/\(navId)/decline", token: meera)
    }

    /// Followed from a post's ⋯ menu on another screen (search's Posts), the
    /// author's profile opens on "Following" with the server's count, and a
    /// refresh keeps both.
    func test_followFromAPostMenuShowsOnTheProfile() async throws {
        try await requireBackend()
        let nav = try await token("navtester")
        let kavya = try await profileJSON("kavyaphoto")
        let kavyaId = try XCTUnwrap(kavya["id"] as? String)
        try await api("DELETE", "/follows/\(kavyaId)", token: nav)
        let start = try await followers("kavyaphoto")

        try await launchSignedIn()
        app.buttons["feed-header-search"].firstMatch.tap()
        let search = app.textFields["Search for people, topics, or AI tools..."].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 10), "Search didn't open")
        search.tap()
        search.typeText("kavya\n")
        let post = app.staticTexts["Kavya here, testing how a profile photo opens up"].firstMatch
        if !post.waitForExistence(timeout: 20) { shot("b7m-0-no-post") }
        XCTAssertTrue(post.exists, "Kavya's post isn't in the Posts results")
        let menu = app.buttons.matching(identifier: "post-menu").allElementsBoundByIndex
            .first { $0.exists && $0.isHittable }
        XCTAssertNotNil(menu, "no ⋯ on the post")
        menu?.tap()
        let follow = app.buttons["Follow @kavyaphoto"].firstMatch
        XCTAssertTrue(follow.waitForExistence(timeout: 10), "the post menu has no Follow @kavyaphoto")
        follow.tap()
        sleep(2)
        let serverCount = try await followers("kavyaphoto")
        XCTAssertEqual(serverCount, start + 1, "the menu's follow didn't reach the server")
        shot("b7m-1-followed-from-menu")

        let people = app.buttons["People"].firstMatch
        XCTAssertTrue(people.waitForExistence(timeout: 10))
        people.tap()
        openFromResults(handle: "kavyaphoto", name: "Kavya Photo")
        XCTAssertTrue(followButton("Following").waitForExistence(timeout: 15),
                      "a follow from a post menu didn't show on the profile")
        XCTAssertEqual(shownFollowers(), start + 1)
        shot("b7m-2-profile-following")

        pullToRefresh()
        XCTAssertTrue(followButton("Following").exists, "a refresh lost the menu's follow")
        XCTAssertEqual(shownFollowers(), start + 1, "the refresh counted the follower again")
        shot("b7m-3-refreshed")

        try await api("DELETE", "/follows/\(kavyaId)", token: nav) // the seed's state
    }

    // MARK: - B9: a profile photo, large

    func test_avatarOpensLargeAndCloses() async throws {
        try await requireBackend()
        try await launchSignedIn()
        openProfile(search: "kavya", handle: "kavyaphoto", name: "Kavya Photo")
        let avatar = app.buttons["profile-avatar"].firstMatch
        XCTAssertTrue(avatar.waitForExistence(timeout: 15), "a profile with a photo should offer it")
        shot("b9-1-profile")

        avatar.tap()
        let photo = app.descendants(matching: .any)["avatar-viewer-photo"]
        XCTAssertTrue(photo.waitForExistence(timeout: 10), "the photo didn't open large")
        sleep(1)
        let screen = app.windows.firstMatch.frame
        XCTAssertGreaterThan(photo.frame.width, screen.width * 0.6, "not large")
        XCTAssertEqual(photo.frame.width, photo.frame.height, accuracy: 1, "not round")
        shot("b9-2-large")
        app.buttons["avatar-viewer-close"].firstMatch.tap()
        XCTAssertTrue(photo.waitForNonExistence(timeout: 5), "× didn't close it")

        // A tap outside the photo closes it too.
        avatar.tap()
        XCTAssertTrue(photo.waitForExistence(timeout: 10))
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.92)).tap()
        XCTAssertTrue(photo.waitForNonExistence(timeout: 5), "a tap outside didn't close it")
        XCTAssertTrue(app.navigationBars["Kavya Photo"].exists, "closing it left the profile")
        shot("b9-3-closed")
    }

    // MARK: - Sign-up steps

    private func startSignup() {
        tapHittable("Create account")
        XCTAssertTrue(app.textFields["Name"].firstMatch.waitForExistence(timeout: 15), "sign-up didn't open")
    }

    private func fillStepOne(name: String, email: String) {
        let nameField = app.textFields["Name"].firstMatch
        nameField.tap(); nameField.typeText(name)
        let emailField = app.textFields["Email"].firstMatch
        emailField.tap(); emailField.typeText(email + "\n")
        pick(menu: "Month", "January")
        pick(menu: "Day", "1")
        pick(menu: "Year", "2020")
        shot("signup-step-one")
        tapHittable("Next")
    }

    private func chooseUsername(_ username: String) {
        let field = app.textFields["@ username"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10), "no username step")
        field.tap(); field.typeText(username)
        XCTAssertTrue(app.staticTexts["✓ @\(username) is available"].waitForExistence(timeout: 20), "@\(username) not shown as available")
        tapHittable("Next")
    }

    private func enterPassword() {
        let field = app.secureTextFields["Password"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10), "no password step")
        typeSecurely(field, password)
    }

    /// Types into a secure field until its dots say all of `text` arrived —
    /// characters typed while the keyboard is still coming up are dropped.
    private func typeSecurely(_ field: XCUIElement, _ text: String,
                              file: StaticString = #filePath, line: UInt = #line) {
        field.tap()
        _ = app.keyboards.firstMatch.waitForExistence(timeout: 5)
        for _ in 0..<3 {
            let typed = ((field.value as? String) ?? "").count
            if typed == text.count { return }
            if typed > 0 { field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: typed)) }
            field.typeText(text)
        }
        XCTAssertEqual(((field.value as? String) ?? "").count, text.count,
                       "couldn't type into \(field.placeholderValue ?? "the secure field")", file: file, line: line)
    }

    private func waitForCodeStep(_ shotName: String) {
        XCTAssertTrue(app.staticTexts["Verify your email"].waitForExistence(timeout: 30), "no code step")
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'We sent a 6-digit code'")).firstMatch.exists)
        shot(shotName)
    }

    private func enterCode() {
        if !app.keyboards.firstMatch.waitForExistence(timeout: 5) {
            app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'We sent a 6-digit code'")).firstMatch
                .coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 3)).tap()
        }
        app.typeText("000000")
    }

    /// The account a sign-up test is about to make gets onboarded through the
    /// API when the test ends, pass or fail — the app would otherwise reopen on
    /// its onboarding, where there's no Log out for the next test.
    private func onboardAfterwards(_ username: String) {
        let origin = apiOrigin
        let password = password
        addTeardownBlock {
            await Self.onboardViaAPI(origin: origin, username: username, password: password)
        }
    }

    /// Finishes `username`'s onboarding on the server (safe to repeat).
    nonisolated private static func onboardViaAPI(origin: String, username: String, password: String) async {
        func call(_ path: String, _ body: [String: Any], token: String? = nil) async -> [String: Any] {
            var req = URLRequest(url: URL(string: "\(origin)/api/v1\(path)")!)
            req.httpMethod = "POST"
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            if let token { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
            req.httpBody = try? JSONSerialization.data(withJSONObject: body)
            guard let (data, _) = try? await URLSession.shared.data(for: req) else { return [:] }
            return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        }
        let login = await call("/auth/login", ["identifier": username, "password": password])
        guard let token = login["token"] as? String else { return }
        _ = await call("/auth/onboarding", ["interests": ["technology"], "follow": []], token: token)
    }

    // MARK: - Profiles

    private func openProfile(search term: String, handle: String, name: String) {
        app.buttons["feed-header-search"].firstMatch.tap()
        let search = app.textFields["Search for people, topics, or AI tools..."].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 10), "Search didn't open")
        search.tap()
        search.typeText(term + "\n")
        let people = app.buttons["People"].firstMatch
        if people.waitForExistence(timeout: 10) { people.tap() }
        openFromResults(handle: handle, name: name)
    }

    private func openFromResults(handle: String, name: String) {
        let rows = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "@\(handle)"))
        _ = rows.firstMatch.waitForExistence(timeout: 20)
        let row = rows.allElementsBoundByIndex.first { $0.exists && $0.isHittable }
        XCTAssertNotNil(row, "@\(handle) isn't in the People results")
        row?.tap()
        XCTAssertTrue(app.navigationBars[name].waitForExistence(timeout: 20), "\(name)'s profile didn't open")
        sleep(1)
    }

    /// The profile's follow button — never the Followers / Following counts.
    private func followButton(_ label: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@", label)).firstMatch
    }

    private func shownFollowers() -> Int {
        let count = app.buttons.matching(NSPredicate(format: "label ENDSWITH 'Followers' AND label != 'Followers'")).firstMatch
        XCTAssertTrue(count.waitForExistence(timeout: 10), "no Followers count")
        return Int(count.label.prefix { $0.isNumber }) ?? -1
    }

    private func pullToRefresh() {
        let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3))
        let to = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.85))
        from.press(forDuration: 0.1, thenDragTo: to, withVelocity: .slow, thenHoldForDuration: 0.6)
        sleep(2)
    }

    /// Pulls the profile down and waits for `proof` — something only the
    /// refetched profile has — screenshotting the page when it never comes.
    private func pullToRefresh(expecting proof: XCUIElement, _ shotName: String) -> Bool {
        pullToRefresh()
        if proof.waitForExistence(timeout: 20) { return true }
        shot(shotName)
        return false
    }

    // MARK: - Session

    private func requireBackend() async throws {
        var req = URLRequest(url: URL(string: "\(apiOrigin)/health")!)
        req.timeoutInterval = 3
        guard let (_, resp) = try? await URLSession.shared.data(for: req),
              (resp as? HTTPURLResponse)?.statusCode == 200 else {
            throw XCTSkip("needs the local backend on \(apiOrigin), seeded by seed_navbar_tour.sh + seed_profile_auth_tour.sh")
        }
    }

    private var signInButton: XCUIElement { app.buttons["Sign in"].firstMatch }
    private var home: XCUIElement { app.buttons["lower-nav-home"].firstMatch }

    /// Launches and logs out of every saved account, down to the landing page.
    private func launchSignedOut() {
        app.launch()
        for _ in 0..<45 where !signInButton.exists && !home.exists { sleep(1) }
        for _ in 0..<6 where !signInButton.exists {
            guard home.waitForExistence(timeout: 10) else { break }
            dismissSystemAlerts()
            home.tap()
            let logout = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Log out @'")).firstMatch
            if logout.waitForExistence(timeout: 5) {
                note("logging out (\(logout.label))")
                logout.tap()
            }
            // Another saved account takes over, or the landing page shows.
            _ = signInButton.waitForExistence(timeout: 15)
        }
        XCTAssertTrue(signInButton.exists, "couldn't get to the signed-out landing page")
    }

    /// Signed in as navtester, on the Social page.
    private func launchSignedIn() async throws {
        app.launch()
        for _ in 0..<45 where !signInButton.exists && !home.exists { sleep(1) }
        if home.exists {
            dismissSystemAlerts()
            home.tap()
            let mine = app.buttons["Log out @navtester"].firstMatch
            if mine.waitForExistence(timeout: 5) {
                closeDrawer()
                return
            }
            closeDrawer()
            app.terminate()
            launchSignedOut()
        }
        XCTAssertTrue(signInButton.waitForExistence(timeout: 10))
        signInButton.tap()
        let field = app.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.tap(); field.typeText("navtester")
        app.buttons["Next"].firstMatch.tap()
        let secure = app.secureTextFields.firstMatch
        XCTAssertTrue(secure.waitForExistence(timeout: 15), "password step didn't appear")
        secure.tap(); secure.typeText(password)
        app.buttons["Log in"].firstMatch.tap()
        XCTAssertTrue(home.waitForExistence(timeout: 30), "didn't land on the Social page after logging in")
        dismissSystemAlerts()
    }

    /// Drawer → Account options → Create a new account (the add-account cover).
    /// Works from a closed drawer or one already open with its menu out.
    private func openCreateNewAccount() {
        dismissSystemAlerts()
        let create = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Create a new account'")).firstMatch
        let options = app.buttons["Account options"].firstMatch
        if !options.exists { home.tap() }
        XCTAssertTrue(options.waitForExistence(timeout: 10), "the drawer has no Account options")
        if !(create.exists && create.isHittable) { options.tap() }
        XCTAssertTrue(create.waitForExistence(timeout: 5), "no Create a new account")
        create.tap()
        XCTAssertTrue(app.textFields["Name"].firstMatch.waitForExistence(timeout: 15), "sign-up didn't open")
    }

    private func closeDrawer() {
        let settings = app.buttons["Settings & Privacy"].firstMatch
        for _ in 0..<2 where settings.exists && settings.isHittable {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.96, dy: 0.5)).tap()
            sleep(1)
        }
    }

    private func dismissSystemAlerts() {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for label in ["Allow", "Don’t Allow", "OK"] {
            let button = springboard.alerts.buttons[label]
            if button.waitForExistence(timeout: 1) { button.tap(); sleep(1); return }
        }
    }

    // MARK: - UI helpers

    /// The on-screen button with this label — scrolling up a little first when
    /// it's under the keyboard (a multi-line field or a number pad keeps it up).
    private func tapHittable(_ label: String, file: StaticString = #filePath, line: UInt = #line) {
        let query = app.buttons.matching(NSPredicate(format: "label == %@", label))
        _ = query.firstMatch.waitForExistence(timeout: 15)
        for attempt in 0..<3 {
            if let button = query.allElementsBoundByIndex.first(where: { $0.exists && $0.isHittable }) {
                button.tap()
                return
            }
            if attempt < 2 {
                app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45))
                    .press(forDuration: 0.05, thenDragTo: app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.2)))
                sleep(1)
            }
        }
        XCTFail("no tappable \"\(label)\"", file: file, line: line)
    }

    private func tapBack() {
        let back = app.navigationBars.buttons.matching(NSPredicate(format: "label == 'Back' OR label == 'Close'"))
            .allElementsBoundByIndex.first { $0.exists && $0.isHittable }
        if let back { back.tap() } else { app.navigationBars.buttons.firstMatch.tap() }
        sleep(1)
    }

    /// A long, quick drag down from near the top of a sheet — what a person
    /// does to put one away (`swipeDown()` on an element drags too short).
    private func swipeSheetDown() {
        let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.2))
        let to = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.9))
        from.press(forDuration: 0.05, thenDragTo: to, withVelocity: .fast, thenHoldForDuration: 0)
        sleep(1)
    }

    /// A drag in from the screen's left edge, the way a pushed screen is swiped back.
    private func edgeSwipeBack() {
        let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.01, dy: 0.55))
        let to = app.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.55))
        from.press(forDuration: 0.05, thenDragTo: to)
        sleep(1)
    }

    private func buttonStarting(with text: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@ OR label BEGINSWITH %@", text, "\(text),")).firstMatch
    }

    private func pick(menu: String, _ option: String) {
        let opener = buttonStarting(with: menu)
        XCTAssertTrue(opener.waitForExistence(timeout: 10), "no \(menu) menu")
        opener.tap()
        let item = app.buttons.matching(NSPredicate(format: "label == %@", option))
            .allElementsBoundByIndex.last { $0.exists && $0.isHittable }
        XCTAssertNotNil(item, "\(menu) has no \(option)")
        item?.tap()
        sleep(1)
    }

    /// Taps the eye beside a secure field (the company wizard's have no
    /// identifier): the button level with it, just past its right edge.
    private func reveal(_ secureField: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(secureField.waitForExistence(timeout: 10), "no \(secureField.placeholderValue ?? "secure field")",
                      file: file, line: line)
        let field = secureField.frame
        let eye = app.buttons.allElementsBoundByIndex.first {
            $0.exists && abs($0.frame.midY - field.midY) < 16 && $0.frame.minX >= field.maxX - 4
        }
        XCTAssertNotNil(eye, "no eye beside \(secureField.placeholderValue ?? "the secure field")", file: file, line: line)
        eye?.tap()
    }

    private func textField(withValue value: String) -> XCUIElement {
        app.textFields.matching(NSPredicate(format: "value == %@", value)).firstMatch
    }

    // MARK: - API

    @discardableResult
    private func api(_ method: String, _ path: String, _ body: [String: Any]? = nil,
                     token: String? = nil) async throws -> (Int, [String: Any]) {
        var req = URLRequest(url: URL(string: "\(apiOrigin)/api/v1\(path)")!)
        req.httpMethod = method
        if let body {
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        if let token { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        let (data, resp) = try await URLSession.shared.data(for: req)
        let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        return ((resp as? HTTPURLResponse)?.statusCode ?? 0, json)
    }

    private func token(_ handle: String) async throws -> String {
        let (status, json) = try await api("POST", "/auth/login", ["identifier": handle, "password": password])
        XCTAssertEqual(status, 200, "couldn't log in as @\(handle) — run the seeds")
        return try XCTUnwrap(json["token"] as? String)
    }

    private func profileJSON(_ handle: String) async throws -> [String: Any] {
        let (_, json) = try await api("GET", "/users/\(handle)")
        return try XCTUnwrap(json["user"] as? [String: Any])
    }

    /// The server's follower count, read the way a stranger would.
    private func followers(_ handle: String) async throws -> Int {
        let user = try await profileJSON(handle)
        return try XCTUnwrap(user["followers"] as? Int)
    }

    // MARK: - Output

    private func shot(_ name: String) {
        let png = XCUIScreen.main.screenshot().pngRepresentation
        let attachment = XCTAttachment(data: png, uniformTypeIdentifier: "public.png")
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        guard let dir = shotDir else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        try? png.write(to: URL(fileURLWithPath: "\(dir)/\(name).png"))
    }

    private func note(_ line: String) {
        notes.append(line)
        print("PROFILEAUTH: \(line)")
        guard let dir = shotDir else { return }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        try? notes.joined(separator: "\n").write(toFile: "\(dir)/profile-auth-notes.txt", atomically: true, encoding: .utf8)
    }
}
