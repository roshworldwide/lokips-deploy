import SwiftUI
import XCTest
@testable import LokipsiOS

/// Refer & User Fest: the side-menu row, reading what the live server really sends
/// (`backend/src/routes/refer.routes.ts`, `lib/refer.ts`), the paths and refusals on the wire, and the claim.
@MainActor
final class ReferMenuTests: XCTestCase {
    /// The boss's spec: named Refer & User Fest, directly above More. `moreRow` is drawn right after `items`, so
    /// last in `items` is directly above it; Developer Consult stays where it was, just before.
    func test_theRowIsDirectlyAboveMore() {
        let labels = NavDrawer(onNavigate: { _ in }, onClose: {}).menuLabelsForTest
        XCTAssertEqual(labels.last, "Refer & User Fest")
        XCTAssertEqual(labels.dropLast().last, "Developer Consult")
    }

    func test_theFlagIsOnWithNothingSet() {
        XCTAssertEqual(ReferFeatureFlags.key, "refer_v1")
        XCTAssertTrue(ReferFeatureFlags.defaultOn)
    }

    /// The artwork arrived as a white-background JPEG. As a template that would be a solid square, so what ships
    /// has to be see-through around the drawing, square (the row draws into 24 x 24) and tinted like the others.
    func test_theIconIsASquareTransparentTemplate() throws {
        let image = try XCTUnwrap(UIImage(named: "ReferUserFest"), "ReferUserFest is missing from Assets.xcassets")
        XCTAssertEqual(image.renderingMode, .alwaysTemplate)
        XCTAssertEqual(image.size.width, 24)
        XCTAssertEqual(image.size.height, 24)

        let cg = try XCTUnwrap(image.cgImage)
        let side = cg.width
        var pixels = [UInt8](repeating: 0, count: side * side)
        let context = try XCTUnwrap(CGContext(data: &pixels, width: side, height: side, bitsPerComponent: 8,
                                              bytesPerRow: side, space: CGColorSpaceCreateDeviceGray(),
                                              bitmapInfo: CGImageAlphaInfo.alphaOnly.rawValue))
        context.draw(cg, in: CGRect(x: 0, y: 0, width: side, height: side))
        XCTAssertEqual(pixels[0], 0, "the corner should be see-through")
        XCTAssertEqual(pixels[side * side - 1], 0, "the corner should be see-through")
        let inked = pixels.filter { $0 > 128 }.count
        XCTAssertGreaterThan(inked, side * side / 20, "too faint to read")
        XCTAssertLessThan(inked, side * side / 2, "that's a block, not a drawing")
    }
}

final class ReferDecodingTests: XCTestCase {
    private func decode<T: Decodable>(_ type: T.Type, _ json: String) throws -> T {
        try JSONDecoder().decode(T.self, from: Data(json.utf8))
    }

    /// Exactly what `GET /refer` answers today: Diwali null (it's seeded inactive), ISO dates in UTC, `fest` extra.
    func test_theHubAsTheServerSendsIt() throws {
        let hub = try decode(ReferHub.self, """
        {"firstName":"Gocha","joining":{"joined":3,"followed":2,"target":5,"canClaim":false,"claim":null,
         "gifts":[{"id":"gift_joining_premium_1","name":"Executive Room","detail":"1 month","mark":"letter",
                   "imageUrl":null,"chance":0.87,"chanceLabel":"87.0%","available":true}]},
         "diwali":null,"fest":{"comingSoon":true}}
        """)
        XCTAssertEqual(hub.firstName, "Gocha")
        XCTAssertEqual(hub.joining.joined, 3)
        XCTAssertNil(hub.diwali)
        XCTAssertEqual(hub.joining.gifts?.first?.mark, .letter)
    }

    func test_aHiddenDiwaliMayBeJustItsFlag() throws {
        let hub = try decode(ReferHub.self, """
        {"joining":{"joined":0,"followed":0,"target":5,"canClaim":false},"diwali":{"visible":false}}
        """)
        XCTAssertEqual(hub.diwali?.visible, false)
        XCTAssertNil(hub.firstName)
    }

    /// E20: optional fields missing, and an unknown mark, must not break a screen.
    func test_missingFieldsAndAnUnknownMarkStillRead() throws {
        let gift = try decode(ReferGift.self, #"{"id":"a","name":"Netflix","mark":"sparkle"}"#)
        XCTAssertEqual(gift.mark, .image)
        XCTAssertEqual(gift.detail, "")
        XCTAssertNil(gift.chance)
        XCTAssertTrue(gift.isAvailable)
        let person = try decode(ReferPerson.self, #"{"userId":"u","handle":"aisha"}"#)
        XCTAssertEqual(person.displayName, "aisha")
    }

    /// `refer_gifts.detail` is nullable on the server.
    func test_aNullDetailDoesNotBlankThePage() throws {
        let gift = try decode(ReferGift.self, #"{"id":"a","name":"Gift","detail":null,"mark":"letter"}"#)
        XCTAssertEqual(gift.detail, "")
    }

    /// Migration 071's catalogue: `mark: image` with no address until there's permission for the logos.
    func test_aGiftWithNoImageYetDrawsItsLetter() throws {
        let noLogo = try decode(ReferGift.self, #"{"id":"a","name":"Netflix","detail":"1 month","mark":"image","imageUrl":null}"#)
        XCTAssertFalse(noLogo.drawsImage)
        let logo = try decode(ReferGift.self, #"{"id":"a","name":"Netflix","detail":"1 month","mark":"image","imageUrl":"https://media.lokips.com/n.png"}"#)
        XCTAssertTrue(logo.drawsImage)
    }

    /// `gift_id` is `ON DELETE SET NULL`, so `serializeClaim` can send `gift: null`. The claim still stands.
    func test_aClaimWhoseGiftWasDeletedStillReads() throws {
        let claim = try decode(ReferClaim.self, #"{"id":"rcl_1","gift":null,"claimedAt":null,"deliveryNote":null,"status":"sending"}"#)
        XCTAssertEqual(claim.gift.name, "Your gift")
    }

    /// `GET /refer/diwali` while the campaign has no dates, which is how it's seeded.
    func test_theDiwaliPageWithNoDates() throws {
        let page = try decode(DiwaliGift.self, """
        {"startsAt":null,"endsAt":null,"ended":false,"upload":null,"likes":[],"target":10,"gifts":[],
         "canClaim":false,"reason":"This campaign is not open yet.","claim":null}
        """)
        XCTAssertEqual(page.endsAt, "")
        XCTAssertNil(page.upload)
        XCTAssertEqual(page.reason, "This campaign is not open yet.")
    }

    func test_theJoiningPageAsTheServerSendsIt() throws {
        let page = try decode(JoiningGift.self, """
        {"inviteCode":"K7M2QXPA","inviteUrl":"https://lokips.com/invite/K7M2QXPA","target":5,
         "joined":[{"userId":"u_1","name":"Aisha Khan","handle":"aisha","avatarUrl":null}],"followed":[],
         "gifts":[],"canClaim":false,"reason":"1 of 5 so far. 4 more friends need to join and follow you.","claim":null}
        """)
        XCTAssertEqual(page.joined.first?.displayName, "Aisha Khan")
        XCTAssertEqual(page.inviteUrl.absoluteString, "https://lokips.com/invite/K7M2QXPA")
    }

    /// The server writes UTC with milliseconds (`toISOString`), and 18:29 UTC is 11:59 pm on the 12th in India.
    func test_endDatesReadInIndiaTimeInEitherForm() {
        XCTAssertEqual(ReferDate.display("2026-11-12T18:29:59.000Z", long: true).contains("12"), true)
        XCTAssertEqual(ReferDate.display("2026-11-12T23:59:59+05:30", long: true),
                       ReferDate.display("2026-11-12T18:29:59.000Z", long: true))
        XCTAssertEqual(ReferDate.display("not a date", long: false), "")
    }

    /// E20: highest chance first, nothing out of stock, equal chances in the list's order.
    @MainActor func test_theBoxCyclesMostLikelyFirstAndSkipsSoldOut() {
        func gift(_ id: String, _ chance: Double, available: Bool = true) -> ReferGift {
            ReferGift(id: id, name: id, detail: "", mark: .letter, imageUrl: nil,
                      chance: chance, chanceLabel: nil, available: available)
        }
        let order = GiftBoxView.cycleOrder([gift("rare", 0.01), gift("a", 0.5), gift("gone", 0.9, available: false), gift("b", 0.5)])
        XCTAssertEqual(order.map(\.id), ["a", "b", "rare"])
    }
}

final class ReferLinkTests: XCTestCase {
    /// E20, and the server's real codes, which are upper case.
    func test_invitePathsGiveTheCode() {
        func code(_ s: String) -> String? { ReferInviteLink.code(from: URL(string: s)!) }
        XCTAssertEqual(code("https://lokips.com/invite/Gocha7K2"), "gocha7k2")
        XCTAssertEqual(code("https://www.lokips.com/invite/K7M2QXPA"), "k7m2qxpa")
        XCTAssertEqual(code("lokips://invite/gocha7k2"), "gocha7k2")
        XCTAssertNil(code("https://lokips.com/profile/gocha7k2"))
        XCTAssertNil(code("https://lokips.com/invite"))
        XCTAssertNil(code("https://lokips.com/invite/a/b"))
        XCTAssertNil(code("https://evil.example/invite/gocha7k2"))
        XCTAssertNil(code("https://lokips.com/invite/no"))
    }

    /// The Joining page only shows the link, so that's what friends paste into the code field.
    func test_aPastedLinkOrMessageGivesTheCode() {
        func typed(_ s: String) -> String { ReferInviteLink.code(fromTyped: s) }
        XCTAssertEqual(typed("K7M2QXPA"), "k7m2qxpa")
        XCTAssertEqual(typed("  k7m2qxpa \n"), "k7m2qxpa")
        XCTAssertEqual(typed("https://lokips.com/invite/K7M2QXPA"), "k7m2qxpa")
        XCTAssertEqual(typed("lokips.com/invite/K7M2QXPA"), "k7m2qxpa")
        XCTAssertEqual(typed("www.lokips.com/invite/K7M2QXPA"), "k7m2qxpa")
        XCTAssertEqual(typed("Join me on Lokips. https://lokips.com/invite/K7M2QXPA"), "k7m2qxpa")
        XCTAssertEqual(typed(""), "")
        XCTAssertEqual(typed("   "), "")
        XCTAssertEqual(typed("https://evil.example/invite/K7M2QXPA"), "https://evil.example/invite/k7m2qxpa",
                       "not one of ours: left as typed, so the server's check refuses it")
    }

    func test_referLinksOpenTheHubThenThePage() {
        func routes(_ s: String) -> [ReferRoute]? { ReferRoute.routes(from: URL(string: s)!) }
        XCTAssertEqual(routes("lokips://refer"), [.hub])
        XCTAssertEqual(routes("lokips://refer/joining"), [.hub, .joining])
        XCTAssertEqual(routes("lokips://refer/diwali"), [.hub, .diwali])
        XCTAssertNil(routes("lokips://invite/abcd1234"))
        XCTAssertNil(routes("https://lokips.com/refer"))
    }

    func test_signUpSendsTheCodeOnlyWhenThereIsOne() throws {
        func json(_ code: String?) throws -> [String: Any] {
            let payload = SignUpPayload(name: "A", username: "a", email: "a@b.c", password: "p", inviteCode: code)
            return try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(payload)) as? [String: Any])
        }
        XCTAssertEqual(try json("gocha7k2")["inviteCode"] as? String, "gocha7k2")
        XCTAssertNil(try json(nil)["inviteCode"], "the key should be left out")
    }

    /// D1: the pack's names, exactly, or the dashboards won't match Android.
    func test_everyTrackedEventIsKnown() {
        for name in ["refer_hub_viewed", "refer_page_viewed", "refer_link_shared", "refer_gifts_viewed",
                     "refer_claim_started", "refer_gift_revealed", "refer_claim_failed",
                     "refer_invite_signup", "refer_invited_follow"] {
            XCTAssertNotNil(AnalyticsEvent(rawValue: name), name)
        }
    }
}

/// What actually goes on the wire, and how each answer is read, through the app's real `HTTPClient`.
final class ReferAPITests: XCTestCase {
    final class Stub: URLProtocol {
        nonisolated(unsafe) static var status = 200
        nonisolated(unsafe) static var body = "{}"
        nonisolated(unsafe) static var seen: [(request: URLRequest, body: Data)] = []

        override class func canInit(with request: URLRequest) -> Bool { true }
        override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
        override func stopLoading() {}
        override func startLoading() {
            var data = request.httpBody ?? Data()
            if let stream = request.httpBodyStream {
                stream.open()
                var chunk = [UInt8](repeating: 0, count: 4096)
                while stream.hasBytesAvailable {
                    let n = stream.read(&chunk, maxLength: chunk.count)
                    if n <= 0 { break }
                    data.append(chunk, count: n)
                }
                stream.close()
            }
            Stub.seen.append((request, data))
            let response = HTTPURLResponse(url: request.url!, statusCode: Stub.status, httpVersion: nil,
                                           headerFields: ["Content-Type": "application/json"])!
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: Data(Stub.body.utf8))
            client?.urlProtocolDidFinishLoading(self)
        }
    }

    private func api(status: Int = 200, body: String = "{}") -> HTTPReferAPI {
        Stub.status = status
        Stub.body = body
        Stub.seen = []
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [Stub.self]
        return HTTPReferAPI(client: HTTPClient(baseURL: URL(string: "https://api.lokips.com/api/v1")!,
                                               session: URLSession(configuration: config)))
    }

    private let claimJSON = """
    {"id":"rcl_1","gift":{"id":"g","name":"Executive Room","detail":"1 month","mark":"letter","imageUrl":null,
     "chance":0,"chanceLabel":null,"available":true},"claimedAt":"2026-11-07T10:00:00.000Z",
     "deliveryNote":"Applied to your account within 24 hours. We will email you when it is live.","status":"sending"}
    """

    func test_theClaimCarriesItsKeyToTheRealPath() async throws {
        let client = api(body: claimJSON)
        let key = UUID()
        let claim = try await client.claim(.joining, idempotencyKey: key)
        XCTAssertEqual(claim.gift.name, "Executive Room")
        let sent = try XCTUnwrap(Stub.seen.first)
        XCTAssertEqual(sent.request.url?.absoluteString, "https://api.lokips.com/api/v1/refer/joining/claim")
        XCTAssertEqual(sent.request.httpMethod, "POST")
        XCTAssertEqual(sent.request.value(forHTTPHeaderField: "Idempotency-Key"), key.uuidString)
    }

    /// The same phone must give the same answer, and the id itself must not leave it.
    func test_theDeviceHashIsStableAndHidesTheId() {
        let a = ReferDeviceCheck.hash("A-UUID")
        XCTAssertEqual(a, ReferDeviceCheck.hash("A-UUID"))
        XCTAssertNotEqual(a, ReferDeviceCheck.hash("B-UUID"))
        XCTAssertEqual(a.count, 64, "the server takes at most 128")
        XCTAssertFalse(a.contains("A-UUID"))
    }

    /// The route's `DeviceBody` is `.strict()`: these two names, or a 400 every time.
    func test_theDeviceCallSendsOnlyWhatTheServerAccepts() async throws {
        let client = api(status: 204, body: "")
        try await client.registerDevice(deviceHash: "abc")
        let sent = try XCTUnwrap(Stub.seen.first)
        XCTAssertEqual(sent.request.url?.path, "/api/v1/refer/device")
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: sent.body) as? [String: Any])
        XCTAssertEqual(json as? [String: String], ["platform": "ios", "iosDeviceHash": "abc"])
    }

    func test_aFailedDeviceCallThrowsSoItIsTriedAgain() async {
        let client = api(status: 500, body: "")
        do { try await client.registerDevice(deviceHash: "abc"); XCTFail("should throw") } catch {}
    }

    /// Every refusal from `POST /refer/:campaign/claim` is a 409 with the words to show.
    func test_aConflictIsARefusalWithTheServersWords() async {
        let client = api(status: 409, body: #"{"statusCode":409,"code":"Conflict","error":"Conflict","message":"You've already claimed this gift."}"#)
        do {
            _ = try await client.claim(.joining, idempotencyKey: UUID())
            XCTFail("should throw")
        } catch let error as ReferAPIError {
            XCTAssertEqual(error.message, "You've already claimed this gift.")
        } catch { XCTFail("a refusal, not \(error)") }
    }

    /// A12 step 6: anything that might mean the server already drew is "try again", never a refusal.
    func test_serverFailuresAreTryAgain() async {
        for status in [500, 502, 503, 429, 408] {
            let client = api(status: status, body: #"{"message":"nope"}"#)
            do {
                _ = try await client.claim(.joining, idempotencyKey: UUID())
                XCTFail("\(status) should throw")
            } catch is ReferAPIError {
                XCTFail("\(status) must not read as a refusal")
            } catch {}
        }
    }

    func test_anUnreadableClaimIsTryAgain() async {
        let client = api(body: #"{"unexpected":true}"#)
        do {
            _ = try await client.claim(.joining, idempotencyKey: UUID())
            XCTFail("should throw")
        } catch is ReferAPIError {
            XCTFail("must not read as a refusal: the gift may have been drawn")
        } catch {}
    }

    /// The live server answers `404 {code:"NotFound"}`, not the pack's `invite_not_found`, and sign-up looks for that.
    func test_anUnknownInviteIsNotFoundForSignUp() async {
        let client = api(status: 404, body: #"{"statusCode":404,"code":"NotFound","error":"Not Found","message":"invite code not found"}"#)
        do {
            _ = try await client.invite(code: "abcd1234")
            XCTFail("should throw")
        } catch let error as ReferAPIError {
            XCTAssertEqual(error.code, "invite_not_found")
            XCTAssertEqual(error.message, "This invite code isn't valid.")
        } catch { XCTFail("\(error)") }
        XCTAssertEqual(Stub.seen.first?.request.url?.path, "/api/v1/invites/abcd1234")
    }

    func test_inviteLookupGoesOutWithoutASession() async throws {
        let client = api(body: #"{"inviter":{"userId":"u","firstName":"Gocha","name":"Gocha S","handle":"gocha","avatarUrl":null}}"#)
        let found = try await client.invite(code: "abcd1234")
        XCTAssertEqual(found.inviter.handle, "gocha")
        XCTAssertNil(Stub.seen.first?.request.value(forHTTPHeaderField: "Authorization"))
    }

    func test_aMalformedCodeNeverReachesTheServer() async {
        let client = api()
        do { _ = try await client.invite(code: "../../admin"); XCTFail("should throw") } catch {}
        XCTAssertTrue(Stub.seen.isEmpty)
    }
}

/// The claim (A12, C6): a lost answer can't cost a second gift.
@MainActor
final class ReferStoreTests: XCTestCase {
    final class FakeAPI: ReferAPI, @unchecked Sendable {
        var answers: [Result<ReferClaim, Error>] = []
        var keys: [UUID] = []
        func hub() async throws -> ReferHub { throw URLError(.notConnectedToInternet) }
        func joining() async throws -> JoiningGift { throw URLError(.notConnectedToInternet) }
        func diwali() async throws -> DiwaliGift { throw URLError(.notConnectedToInternet) }
        func claim(_ campaign: ReferCampaign, idempotencyKey: UUID) async throws -> ReferClaim {
            keys.append(idempotencyKey)
            return try answers.removeFirst().get()
        }
        func invite(code: String) async throws -> ReferInviter { throw URLError(.notConnectedToInternet) }
        func registerDevice(deviceHash: String) async throws {}
    }

    private let claim = ReferClaim(
        id: "c", gift: ReferGift(id: "g", name: "Executive Room", detail: "1 month", mark: .letter, imageUrl: nil,
                                 chance: nil, chanceLabel: nil, available: nil),
        claimedAt: nil, deliveryNote: nil, status: "sending")

    private func store(_ api: FakeAPI) -> ReferStore {
        ReferStore(api: api, links: ReferLinks(openProfile: { _ in }, openWebNetworkUpload: {}, openURL: { _ in },
                                               showToast: { _ in }, track: { _, _ in }))
    }

    private func settle(_ store: ReferStore) async {
        for _ in 0..<200 where store.ceremony(.joining) == .opening {
            try? await Task.sleep(for: .milliseconds(5))
        }
    }

    func test_aRetryAfterALostAnswerReusesTheKey() async {
        let api = FakeAPI()
        api.answers = [.failure(URLError(.timedOut)), .success(claim)]
        let store = store(api)
        store.openBox(.joining)
        await settle(store)
        XCTAssertEqual(store.ceremony(.joining), .failed)
        store.openBox(.joining)
        await settle(store)
        XCTAssertEqual(store.ceremony(.joining), .revealed(claim))
        XCTAssertEqual(api.keys.count, 2)
        XCTAssertEqual(api.keys[0], api.keys[1], "a new key could draw a second gift")
    }

    func test_aRefusalIsFinalAndForgetsTheKey() async {
        let api = FakeAPI()
        api.answers = [.failure(ReferAPIError(code: "conflict", message: "You've already claimed this gift."))]
        let store = store(api)
        store.openBox(.joining)
        await settle(store)
        XCTAssertEqual(store.ceremony(.joining), .refused("You've already claimed this gift."))
    }

    func test_thePopUpWaitsWhileItIsOpening() {
        let api = FakeAPI()
        api.answers = [.success(claim)]
        let store = store(api)
        store.openBox(.joining)
        XCTAssertEqual(store.ceremony(.joining), .opening)
        XCTAssertFalse(store.closeCeremony(.joining), "closing now could lose the gift")
    }

    func test_tappingTwiceClaimsOnce() async {
        let api = FakeAPI()
        api.answers = [.success(claim), .success(claim)]
        let store = store(api)
        store.openBox(.joining)
        store.openBox(.joining)
        await settle(store)
        XCTAssertEqual(api.keys.count, 1)
    }
}
