import XCTest
@testable import LokipsiOS

/// `LokipsDropsRepository` against the API's own shapes (captured from the
/// local backend's /drops routes, 2026-10-22), on a stubbed session.
final class DropsRepositoryTests: XCTestCase {
    private let stub = DropsStub()

    func testPeopleDecodeWithRelativeMediaAgainstTheAPIOrigin() async throws {
        stub.reply("/drops/people", json: """
        {"people":[{"id":"usr_p","name":"Priya Sharma","handle":"priyasharma","avatar":null,"unseen":true,
          "segments":[{"id":"drp_1","kind":"photo","mediaUrl":"/uploads/drop_1.jpg","startSec":0,"endSec":0,
            "postedAt":1792651037698,"authorId":"usr_p","authorName":"Priya Sharma","authorHandle":"priyasharma",
            "eventId":null,"isMine":false,"isLiked":true,"canReply":true,"likeCount":null,"viewCount":null,
            "stickers":[],"repliesOff":false},
           {"id":"drp_2","kind":"video","mediaUrl":"https://cdn.example.com/v.mp4","startSec":59,"endSec":73.5,
            "postedAt":1792651037700,"authorId":"usr_p","authorName":"Priya Sharma","authorHandle":"priyasharma",
            "eventId":null,"isMine":false,"isLiked":false,"canReply":false,"likeCount":null,"viewCount":null,
            "stickers":[],"repliesOff":true}]}]}
        """)
        let people = try await stub.repository.loadPeople()
        let priya = try XCTUnwrap(people.first)
        XCTAssertEqual(priya.handle, "priyasharma")
        XCTAssertTrue(priya.unseen)
        XCTAssertNil(priya.avatarURL)
        XCTAssertEqual(priya.segments.count, 2)
        let photo = priya.segments[0], video = priya.segments[1]
        XCTAssertEqual(photo.mediaURL.absoluteString, "https://\(stub.host)/uploads/drop_1.jpg")
        XCTAssertTrue(photo.isLiked)
        XCTAssertTrue(photo.canReply)
        XCTAssertEqual(photo.postedAt.timeIntervalSince1970, 1_792_651_037.698, accuracy: 0.001)
        XCTAssertEqual(video.kind, .video)
        XCTAssertEqual(video.mediaURL.absoluteString, "https://cdn.example.com/v.mp4")
        XCTAssertEqual(video.start, 59)
        XCTAssertEqual(video.end, 73.5)
        XCTAssertFalse(video.canReply, "replies off on the server, but the viewer would offer a reply field")
    }

    func testEventsAndMineDecode() async throws {
        stub.reply("/drops/events", json: """
        {"events":[{"id":"dre_1","name":"Diwali Party","coverUrl":"/uploads/cover.jpg","location":"Delhi","hours":24,
          "createdAt":1792651037780,"expiresAt":1792737437780,"ownerId":"usr_p","unseen":false,"segments":[]}]}
        """)
        stub.reply("/drops/mine", json: """
        {"drops":[{"id":"drp_m","kind":"photo","mediaUrl":"/uploads/m.jpg","startSec":0,"endSec":0,
          "postedAt":1792651037842,"authorId":"usr_me","authorName":"Nav Tester","authorHandle":"navtester",
          "eventId":"dre_1","isMine":true,"isLiked":false,"canReply":false,"likeCount":1,"viewCount":3,
          "stickers":[],"repliesOff":false},
         {"id":"drp_x","kind":"sticker","mediaUrl":"/uploads/x","postedAt":1,"authorId":"usr_me","authorName":"Nav Tester",
          "authorHandle":"navtester","eventId":null,"isMine":true}]}
        """)
        let events = try await stub.repository.loadEvents()
        let event = try XCTUnwrap(events.first)
        XCTAssertEqual(event.name, "Diwali Party")
        XCTAssertEqual(event.coverURL?.absoluteString, "https://\(stub.host)/uploads/cover.jpg")
        XCTAssertEqual(event.hours, 24)
        XCTAssertEqual(event.ownerId, "usr_p")
        let mine = try await stub.repository.loadMine()
        XCTAssertEqual(mine.map(\.id), ["drp_m"], "a kind the app doesn't know should be skipped, not fail the load")
        XCTAssertEqual(mine.first?.likeCount, 1)
        XCTAssertEqual(mine.first?.viewCount, 3)
        XCTAssertEqual(mine.first?.eventId, "dre_1")
        XCTAssertFalse(mine.first?.canReply ?? true)
    }

    func testViewersAndReplies() async throws {
        stub.reply("/drops/drp_m/viewers", json: """
        {"viewers":[{"id":"usr_p","name":"Priya Sharma","handle":"priyasharma","avatar":"/uploads/a.jpg","liked":true,"viewedAt":1792651037874}]}
        """)
        stub.reply("/drops/drp_m/replies", json: """
        {"replies":[{"id":"drr_1","segmentId":"drp_m","authorName":"Priya Sharma","text":"Nice one, Nav!","createdAt":1792651037884}]}
        """)
        let viewers = try await stub.repository.loadViewers(segmentId: "drp_m")
        XCTAssertEqual(viewers.first?.handle, "priyasharma")
        XCTAssertEqual(viewers.first?.liked, true)
        XCTAssertEqual(viewers.first?.avatarURL?.absoluteString, "https://\(stub.host)/uploads/a.jpg")
        let replies = try await stub.repository.loadReplies(segmentId: "drp_m")
        XCTAssertEqual(replies.first?.text, "Nice one, Nav!")
    }

    func testLikeReplyAndSeenBodies() async throws {
        for path in ["/drops/drp_1/like", "/drops/drp_1/replies", "/drops/seen"] { stub.reply(path, json: #"{"ok":true}"#) }
        try await stub.repository.setLiked(segmentId: "drp_1", liked: true)
        try await stub.repository.sendReply(segmentId: "drp_1", text: "Hi")
        try await stub.repository.markSeen(ringId: "event:dre_1")
        func body(_ path: String) throws -> [String: AnyHashable] {
            let data = try XCTUnwrap(stub.requests(to: path).last?.httpBody, "nothing sent to \(path)")
            return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: AnyHashable])
        }
        XCTAssertEqual(try body("/drops/drp_1/like"), ["liked": true])
        XCTAssertEqual(try body("/drops/drp_1/replies"), ["text": "Hi"])
        XCTAssertEqual(try body("/drops/seen"), ["ring": "event:dre_1"])
    }

    /// The server reads the multipart fields as they stream in, so the event
    /// id has to come before the file, and the file must arrive byte for byte.
    func testPostSendsFieldsBeforeTheFile() async throws {
        stub.reply("/drops", json: """
        {"drops":[{"id":"drp_new","kind":"photo","mediaUrl":"/uploads/n.jpg","startSec":0,"endSec":0,"postedAt":1,
          "authorId":"usr_me","authorName":"Nav Tester","authorHandle":"navtester","eventId":"dre_1","isMine":true}]}
        """)
        let bytes = Data((0..<3000).map { UInt8($0 % 251) })
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("drop-test-\(UUID().uuidString).jpg")
        try bytes.write(to: file)
        defer { try? FileManager.default.removeItem(at: file) }

        let posted = try await stub.repository.postDrop(fileURL: file, kind: .photo, eventId: "dre_1")
        XCTAssertEqual(posted.map(\.id), ["drp_new"])

        let request = try XCTUnwrap(stub.requests(to: "/drops").last)
        let type = try XCTUnwrap(request.value(forHTTPHeaderField: "Content-Type"))
        XCTAssertTrue(type.hasPrefix("multipart/form-data; boundary="))
        let body = try XCTUnwrap(request.httpBody)
        let text = String(decoding: body, as: UTF8.self)
        let field = try XCTUnwrap(text.range(of: "name=\"eventId\"\r\n\r\ndre_1\r\n"), "no eventId field")
        let filePart = try XCTUnwrap(text.range(of: "name=\"file\"; filename=\"drop.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n"))
        XCTAssertLessThan(field.lowerBound, filePart.lowerBound, "the file went before the fields")
        XCTAssertNotNil(body.range(of: bytes), "the file's bytes didn't arrive intact")
    }

    func testAbsoluteURL() {
        let repo = LokipsDropsRepository(apiBaseURL: URL(string: "https://api.lokips.com/api/v1")!)
        XCTAssertEqual(repo.absoluteURL("/uploads/a.jpg")?.absoluteString, "https://api.lokips.com/uploads/a.jpg")
        XCTAssertEqual(repo.absoluteURL("/api/v1/media/drops/x.mp4")?.absoluteString, "https://api.lokips.com/api/v1/media/drops/x.mp4")
        XCTAssertEqual(repo.absoluteURL("https://s3.example.com/a.jpg")?.absoluteString, "https://s3.example.com/a.jpg")
        XCTAssertNil(repo.absoluteURL("uploads/a.jpg"))
        let local = LokipsDropsRepository(apiBaseURL: URL(string: "http://localhost:4000/api/v1")!)
        XCTAssertEqual(local.absoluteURL("/uploads/a.jpg")?.absoluteString, "http://localhost:4000/uploads/a.jpg")
    }
}

/// A `LokipsDropsRepository` on a stubbed session: each test gets its own
/// host, so stubs never leak between tests.
private struct DropsStub {
    let host = "drops-\(UUID().uuidString.prefix(8).lowercased()).test"

    var repository: LokipsDropsRepository {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [DropsStubProtocol.self]
        let base = URL(string: "https://\(host)/api/v1")!
        return LokipsDropsRepository(client: HTTPClient(baseURL: base, session: URLSession(configuration: config)),
                                     apiBaseURL: base)
    }

    func reply(_ path: String, status: Int = 200, json: String) {
        DropsStubProtocol.set(status, Data(json.utf8), for: host + path)
    }

    func requests(to path: String) -> [URLRequest] {
        DropsStubProtocol.requests(on: host).filter { $0.url?.path == "/api/v1\(path)" }
    }
}

private final class DropsStubProtocol: URLProtocol {
    private static let lock = NSLock()
    nonisolated(unsafe) private static var replies: [String: (Int, Data)] = [:]
    nonisolated(unsafe) private static var seen: [String: [URLRequest]] = [:]

    static func set(_ status: Int, _ body: Data, for key: String) {
        lock.withLock { replies[key] = (status, body) }
    }

    static func requests(on host: String) -> [URLRequest] {
        lock.withLock { seen[host] ?? [] }
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        let host = request.url?.host ?? ""
        let key = host + (request.url?.path ?? "").dropFirst("/api/v1".count)
        var recorded = request
        // URLProtocol sees the body as a stream (an upload from a file too).
        if recorded.httpBody == nil, let stream = request.httpBodyStream {
            stream.open()
            var data = Data()
            var buffer = [UInt8](repeating: 0, count: 64 * 1024)
            while stream.hasBytesAvailable {
                let n = stream.read(&buffer, maxLength: buffer.count)
                if n <= 0 { break }
                data.append(buffer, count: n)
            }
            stream.close()
            recorded.httpBody = data
        }
        let (status, body): (Int, Data) = Self.lock.withLock {
            Self.seen[host, default: []].append(recorded)
            return Self.replies[key] ?? (404, Data(#"{"statusCode":404,"error":"Not Found","message":"no stub"}"#.utf8))
        }
        let response = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: "HTTP/1.1",
                                       headerFields: ["Content-Type": "application/json"])!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: body)
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}
}
