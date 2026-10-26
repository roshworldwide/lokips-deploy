import XCTest
@testable import LokipsiOS

/// A read the server refuses must surface as an error, or the row looks read
/// on the phone and comes back unread on the next load (signing in again).
final class NotificationReadTests: XCTestCase {

    func test_markSeen_splitsIntoBatchesTheServerAccepts() async throws {
        let stub = ReadStub()
        stub.reply("/notifications/read", json: #"{"ok":true}"#)
        let ids = (0..<250).map { "ntf_\($0)" }

        try await stub.service.markSeen(ids)

        let sent = stub.requests(to: "/notifications/read").map { request -> [String] in
            let body = try? JSONDecoder().decode([String: [String]].self, from: request.httpBody ?? Data())
            return body?["ids"] ?? []
        }
        XCTAssertEqual(sent.map(\.count), [100, 100, 50])
        XCTAssertEqual(sent.flatMap { $0 }, ids)
    }

    func test_markSeen_withNothingToSend_sendsNothing() async throws {
        let stub = ReadStub()
        try await stub.service.markSeen([])
        XCTAssertTrue(stub.requests(to: "/notifications/read").isEmpty)
    }

    func test_markSeen_throwsWhenRateLimited() async {
        let stub = ReadStub()
        stub.reply("/notifications/read", status: 429, json: #"{"statusCode":429,"message":"slow down"}"#)
        do {
            try await stub.service.markSeen(["ntf_1"])
            XCTFail("a refused read must throw")
        } catch APIError.rateLimited {
        } catch {
            XCTFail("expected rateLimited, got \(error)")
        }
    }

    func test_markRead_and_markAllRead_throwOnServerError() async {
        let stub = ReadStub()
        stub.reply("/notifications/ntf_1/read", status: 500, json: #"{"statusCode":500,"message":"boom"}"#)
        stub.reply("/notifications/read-all", status: 500, json: #"{"statusCode":500,"message":"boom"}"#)
        do {
            try await stub.service.markRead("ntf_1")
            XCTFail("markRead must throw on a 500")
        } catch {}
        do {
            try await stub.service.markAllRead()
            XCTFail("markAllRead must throw on a 500")
        } catch {}
    }

    @MainActor
    func test_storeMarkRead_reportsWhetherTheServerStoredIt() async {
        let stub = ReadStub()
        stub.reply("/notifications/ok/read", json: #"{"ok":true}"#)
        stub.reply("/notifications/fails/read", status: 500, json: #"{"statusCode":500,"message":"boom"}"#)
        // No stub for "gone": the stub answers 404, which needs no retry.
        let store = NotificationStore(service: stub.service)

        let ok = await store.markRead("ok")
        let fails = await store.markRead("fails")
        let gone = await store.markRead("gone")
        XCTAssertTrue(ok)
        XCTAssertFalse(fails)
        XCTAssertTrue(gone)
    }
}

/// A `NotificationService` on a stubbed session, one host per test.
private struct ReadStub {
    let host = "notif-\(UUID().uuidString.prefix(8).lowercased()).test"

    var service: NotificationService {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [ReadStubProtocol.self]
        return NotificationService(client: HTTPClient(baseURL: URL(string: "https://\(host)/api/v1")!,
                                                      session: URLSession(configuration: config)))
    }

    func reply(_ path: String, status: Int = 200, json: String) {
        ReadStubProtocol.set(status, Data(json.utf8), for: host + path)
    }

    func requests(to path: String) -> [URLRequest] {
        ReadStubProtocol.requests(on: host).filter { $0.url?.path == "/api/v1\(path)" }
    }
}

private final class ReadStubProtocol: URLProtocol {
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
        if recorded.httpBody == nil, let stream = request.httpBodyStream {
            recorded.httpBody = Self.read(stream)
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

    private static func read(_ stream: InputStream) -> Data {
        var data = Data()
        stream.open()
        defer { stream.close() }
        let size = 4096
        let buffer = UnsafeMutablePointer<UInt8>.allocate(capacity: size)
        defer { buffer.deallocate() }
        while stream.hasBytesAvailable {
            let n = stream.read(buffer, maxLength: size)
            if n <= 0 { break }
            data.append(buffer, count: n)
        }
        return data
    }
}
