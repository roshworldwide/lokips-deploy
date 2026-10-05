import XCTest
@testable import LokipsiOS

/// Blank 67 / share spec v2 on iOS: the inbox and reply-chip labels (P-f, B1),
/// legacy video detection, the share card and Send preview sizing (P-g), the
/// Send screen's error wording (S17 / P-b), and decoding today's and the new
/// backend's payloads — the new fields are optional, so this build works
/// against either.
final class ShareInboxTests: XCTestCase {
    private let decoder = JSONDecoder()

    // MARK: - Labels (P-f)

    func test_label_shareWithoutNote_saysClipOrPost() {
        XCTAssertEqual(label(sharedPostId: "pst_1", video: true), "📹 Shared a clip")
        XCTAssertEqual(label(sharedPostId: "pst_1", video: false), "Shared a post")
    }

    func test_label_noteWinsOverTheShare() {
        XCTAssertEqual(label(body: "watch this", sharedPostId: "pst_1", video: true), "watch this")
    }

    func test_label_photoDocumentDeleted() {
        XCTAssertEqual(label(mediaUrl: "https://cdn/x.jpg"), "📷 Photo")
        // A document's file also rides in mediaUrl: it must not read as a photo.
        XCTAssertEqual(label(mediaUrl: "https://cdn/r.pdf", documentName: "report.pdf"), "📎 report.pdf")
        XCTAssertEqual(label(body: "old words", mediaUrl: "https://cdn/x.jpg", deleted: true),
                       "This message was deleted")
        XCTAssertEqual(label(), "")
    }

    func test_label_whitespaceNoteDoesNotHideTheShare() {
        XCTAssertEqual(label(body: "  \n", sharedPostId: "pst_1", video: true), "📹 Shared a clip")
    }

    func test_replyChip_usesTheSameRule_includingLegacyClips() throws {
        let json = """
        {"id":"msg_1","conversationId":"cnv_1","senderId":"usr_a","body":"","createdAt":1,
         "sharedPostId":"pst_1",
         "sharedPost":{"id":"pst_1","media":["https://cdn.example/v/Clip.MP4?sig=abc"],"mediaType":null,
                       "content":"","author":{"id":"usr_b","username":"priya","name":"Priya","avatar":null}}}
        """
        let message = try decoder.decode(Message.self, from: Data(json.utf8))
        XCTAssertTrue(message.sharedPost?.isVideo == true, "a type-less .mp4 is a clip")
        XCTAssertEqual(message.preview, "📹 Shared a clip")
    }

    // MARK: - Inbox rows: old and new `lastMessage` payloads

    func test_inbox_oldServer_bodyOnly_keepsThePhotoGuess() throws {
        let preview = try decodePreview(#"{"body":"","senderId":"usr_me","createdAt":1}"#)
        XCTAssertEqual(preview.inboxLine(viewerId: "usr_me"), "You: 📷 Photo")
        XCTAssertEqual(preview.inboxLine(viewerId: "usr_other"), "📷 Photo")
    }

    func test_inbox_todaysServer_labelsAClipShare() throws {
        let preview = try decodePreview("""
        {"body":"","senderId":"usr_me","createdAt":1,"mediaUrl":null,
         "sharedPostId":"pst_1","sharedPostMediaType":"video"}
        """)
        XCTAssertEqual(preview.inboxLine(viewerId: "usr_me"), "You: 📹 Shared a clip")
        XCTAssertEqual(preview.inboxLine(viewerId: "usr_friend"), "📹 Shared a clip")
    }

    func test_inbox_photoPostShare_isSharedAPost() throws {
        let preview = try decodePreview("""
        {"body":"","senderId":"usr_me","createdAt":1,"sharedPostId":"pst_1","sharedPostMediaType":"image"}
        """)
        XCTAssertEqual(preview.inboxLine(viewerId: "usr_me"), "You: Shared a post")
    }

    func test_inbox_newServer_deletedAndDocument() throws {
        let deleted = try decodePreview("""
        {"body":"","senderId":"usr_me","createdAt":1,"mediaUrl":null,"sharedPostId":null,
         "sharedPostMediaType":null,"deletedForEveryone":true,"documentName":null}
        """)
        XCTAssertEqual(deleted.inboxLine(viewerId: "usr_me"), "You: This message was deleted")
        let document = try decodePreview("""
        {"body":"","senderId":"usr_x","createdAt":1,"mediaUrl":"https://cdn/a.pdf",
         "deletedForEveryone":false,"documentName":"a.pdf"}
        """)
        XCTAssertEqual(document.inboxLine(viewerId: "usr_me"), "📎 a.pdf")
    }

    func test_inbox_noteWins() throws {
        let preview = try decodePreview("""
        {"body":"you'll love this","senderId":"usr_x","createdAt":1,"sharedPostId":"pst_1","sharedPostMediaType":"video"}
        """)
        XCTAssertEqual(preview.inboxLine(viewerId: "usr_me"), "you'll love this")
    }

    // MARK: - Legacy video detection

    func test_mediaTypeRule() {
        XCTAssertTrue(MediaTypeRule.isVideo(mediaType: "video", firstMediaURL: nil))
        XCTAssertFalse(MediaTypeRule.isVideo(mediaType: "image", firstMediaURL: "https://x/a.mp4"),
                       "a set type decides, whatever the URL says")
        XCTAssertTrue(MediaTypeRule.isVideo(mediaType: nil, firstMediaURL: "https://x/a.mov?sig=1#t=2"))
        XCTAssertTrue(MediaTypeRule.isVideo(mediaType: nil, firstMediaURL: "https://x/A.WEBM"))
        XCTAssertTrue(MediaTypeRule.isVideo(mediaType: "", firstMediaURL: "https://x/a.m4v"))
        XCTAssertTrue(MediaTypeRule.isVideo(mediaType: nil, firstMediaURL: "https://x/a.avi"))
        XCTAssertFalse(MediaTypeRule.isVideo(mediaType: nil, firstMediaURL: "https://x/a.jpg"))
        XCTAssertFalse(MediaTypeRule.isVideo(mediaType: nil, firstMediaURL: "https://x/clip.mp4/poster.png"))
        XCTAssertFalse(MediaTypeRule.isVideo(mediaType: nil, firstMediaURL: "https://x/mp4"))
        XCTAssertFalse(MediaTypeRule.isVideo(mediaType: nil, firstMediaURL: nil))
        XCTAssertEqual(MediaTypeRule.pathExtension(of: "https://x.com/"), "")
        XCTAssertEqual(MediaTypeRule.pathExtension(of: "https://x.com/a b.MOV?x=y.jpg"), "mov")
    }

    func test_postIsVideoPost_coversLegacyClips() throws {
        let json = """
        {"id":"pst_1","userId":"usr_a","authorName":"A","authorHandle":"a","content":"",
         "media":["https://cdn/x/clip7.mp4"],"hashtags":[],"isThreadHead":false,
         "replySettings":{"permission":"everyone","canChange":true},"timestamp":"now","createdAt":1,
         "likes":0,"reposts":0,"comments":0}
        """
        let post = try decoder.decode(Post.self, from: Data(json.utf8))
        XCTAssertNil(post.mediaType)
        XCTAssertTrue(post.isVideoPost)
        XCTAssertTrue(post.mediaMeta.isEmpty, "a server without mediaMeta decodes to []")
        XCTAssertTrue(SendPostRequest(post: post).isVideo)
    }

    // MARK: - Sizing (P-g)

    func test_aspect_clampsToNineSixteenThroughSixteenNine() throws {
        XCTAssertEqual(try XCTUnwrap(ShareMediaSizing.aspect(width: 1080, height: 1920)), 9.0 / 16.0, accuracy: 0.0001)
        XCTAssertEqual(try XCTUnwrap(ShareMediaSizing.aspect(width: 1000, height: 4000)), 9.0 / 16.0, accuracy: 0.0001)
        XCTAssertEqual(try XCTUnwrap(ShareMediaSizing.aspect(width: 4000, height: 1000)), 16.0 / 9.0, accuracy: 0.0001)
        XCTAssertEqual(try XCTUnwrap(ShareMediaSizing.aspect(width: 1200, height: 900)), 4.0 / 3.0, accuracy: 0.0001)
        XCTAssertNil(ShareMediaSizing.aspect(width: 0, height: 100))
        XCTAssertNil(ShareMediaSizing.aspect(width: nil, height: 100))
        XCTAssertNil(ShareMediaSizing.aspect(width: .nan, height: 100))
    }

    func test_cardSize_is240WideAndFollowsTheMedia() {
        XCTAssertEqual(ShareMediaSizing.cardSize(aspect: 9.0 / 16.0), CGSize(width: 240, height: 427))
        XCTAssertEqual(ShareMediaSizing.cardSize(aspect: 16.0 / 9.0), CGSize(width: 240, height: 135))
        XCTAssertEqual(ShareMediaSizing.cardSize(aspect: 1), CGSize(width: 240, height: 240))
        XCTAssertEqual(ShareMediaSizing.cardSize(aspect: 0.2), CGSize(width: 240, height: 427), "clamped to 9:16")
        XCTAssertEqual(ShareMediaSizing.cardSize(aspect: nil), CGSize(width: 240, height: 240), "neutral until known")
    }

    func test_previewSize_fullWidthCappedAndNarrowed() {
        // A 9:16 clip: capped at 320 tall, narrowed to its shape — the box's
        // edges are the media's edges.
        XCTAssertEqual(ShareMediaSizing.previewSize(aspect: 9.0 / 16.0, availableWidth: 361),
                       CGSize(width: 180, height: 320))
        XCTAssertEqual(ShareMediaSizing.previewSize(aspect: 16.0 / 9.0, availableWidth: 361),
                       CGSize(width: 361, height: 203))
        XCTAssertEqual(ShareMediaSizing.previewSize(aspect: 4.0 / 3.0, availableWidth: 361),
                       CGSize(width: 361, height: 271))
        XCTAssertEqual(ShareMediaSizing.previewSize(aspect: 1, availableWidth: 361),
                       CGSize(width: 320, height: 320))
        XCTAssertEqual(ShareMediaSizing.previewSize(aspect: 3.0 / 4.0, availableWidth: 361),
                       CGSize(width: 240, height: 320))
        XCTAssertEqual(ShareMediaSizing.previewSize(aspect: 1, availableWidth: 0), .zero)
    }

    func test_mediaMeta_decodesLeniently() throws {
        let json = """
        {"id":"pst_1","media":["a.jpg","b.jpg","c.jpg","d.jpg"],"mediaType":"image","content":"",
         "mediaMeta":[{"width":1200,"height":900},null,{"width":"wide"},{"width":720,"height":1280,"duration":3.5}]}
        """
        let post = try decoder.decode(Message.SharedPost.self, from: Data(json.utf8))
        XCTAssertEqual(post.mediaMeta.count, 4)
        XCTAssertEqual(post.mediaMeta[0], MediaDimensions(width: 1200, height: 900))
        XCTAssertNil(post.mediaMeta[1])
        XCTAssertNil(post.mediaMeta[2], "a malformed entry costs only its own size")
        XCTAssertEqual(post.mediaMeta[3]?.duration, 3.5)
        XCTAssertEqual(try XCTUnwrap(post.knownAspect), 4.0 / 3.0, accuracy: 0.0001)

        let garbage = """
        {"id":"pst_1","media":["a.jpg"],"mediaMeta":"nope"}
        """
        let tolerant = try decoder.decode(Message.SharedPost.self, from: Data(garbage.utf8))
        XCTAssertTrue(tolerant.mediaMeta.isEmpty)
        XCTAssertNil(tolerant.knownAspect)
    }

    // MARK: - Error wording (S17 / P-b)

    func test_anyForbidden_isTheSpecSentence() {
        let cases: [APIError] = [
            .forbidden(message: "This account is not accepting messages.", code: "NotAcceptingMessages"),
            .forbidden(message: "Follow @arjun to send a message", code: "MessagesFollowersOnly"),
            .forbidden(message: "@priya doesn't allow messages from everyone", code: "MessagesFollowingOnly"),
            .forbidden(message: "You can no longer message this account", code: "Blocked"),
            .forbidden(message: "user is not accepting messages", code: "Forbidden"),
        ]
        for error in cases {
            XCTAssertEqual(ShareSendFailure.message(for: error), "This account is not accepting messages.")
        }
    }

    func test_offline_isTheAppsOfflineText() {
        XCTAssertEqual(ShareSendFailure.message(for: APIError.network(URLError(.notConnectedToInternet))),
                       APIError.offlineMessage)
        XCTAssertEqual(ShareSendFailure.message(for: URLError(.networkConnectionLost)), APIError.offlineMessage)
    }

    func test_anythingElse_isTheServersMessage() {
        XCTAssertEqual(ShareSendFailure.message(for: APIError.notFound(resource: "This post is no longer available.")),
                       "This post is no longer available.", "not \"… not found.\"")
        XCTAssertEqual(ShareSendFailure.message(for: APIError.server(statusCode: 500, message: "Something went wrong on our side. Please try again.", requestId: nil)),
                       "Something went wrong on our side. Please try again.")
        XCTAssertEqual(ShareSendFailure.message(for: APIError.rateLimited(retryAfter: nil)),
                       "Too many requests. Please try again shortly.")
        XCTAssertEqual(ShareSendFailure.message(for: NSError(domain: "x", code: 1)), ShareSendFailure.generic)
    }

    func test_summary_namesPeopleOnlyWhenSeveralWereSelected() {
        XCTAssertEqual(ShareSendFailure.summary(failures: [("Arjun Mehta", ShareSendFailure.notAccepting)], attempted: 1),
                       "This account is not accepting messages.")
        XCTAssertEqual(ShareSendFailure.summary(failures: [("Arjun Mehta", ShareSendFailure.notAccepting)], attempted: 2),
                       "Arjun Mehta: This account is not accepting messages.")
        XCTAssertEqual(ShareSendFailure.summary(failures: [("A", "x"), ("B", "y")], attempted: 3), "A: x\nB: y")
    }

    func test_whatsAppLink_encodesThePostURL() {
        let url = SendPostView.whatsAppURL(for: URL(string: "https://www.lokips.com/post/pst_1")!)
        XCTAssertEqual(url?.absoluteString, "https://wa.me/?text=https%3A%2F%2Fwww.lokips.com%2Fpost%2Fpst_1")
    }

    // MARK: - Through the HTTP layer, against stubbed old and new payloads

    func test_http_forbiddenReadsTheCodeFromFastifysDefaultBody() async throws {
        let stub = ShareStub()
        stub.reply("/conversations", status: 403, json: """
        {"statusCode":403,"code":"NotAcceptingMessages","error":"Forbidden","message":"This account is not accepting messages."}
        """)
        do {
            _ = try await stub.service.findOrCreate(targetUserId: "usr_b")
            XCTFail("a 403 must throw")
        } catch let error as APIError {
            guard case .forbidden(let message, let code) = error else { return XCTFail("\(error)") }
            XCTAssertEqual(code, "NotAcceptingMessages", "`code`, not the status text in `error`")
            XCTAssertEqual(message, "This account is not accepting messages.")
            XCTAssertEqual(ShareSendFailure.message(for: error), "This account is not accepting messages.")
        }
    }

    func test_http_shareSucceedsWhateverTheReplyLooksLike() async throws {
        let stub = ShareStub()
        // The new response (contract 6): sharedPostId, sharedPost, deletedForEveryone.
        stub.reply("/conversations/cnv_1/messages", status: 201, json: """
        {"message":{"id":"msg_1","conversationId":"cnv_1","senderId":"usr_a","body":"","mediaUrl":null,
          "document":null,"replyTo":null,"createdAt":1,"readAt":null,"sharedPostId":"pst_1",
          "sharedPost":{"id":"pst_1","media":["https://c/v.mp4"],"mediaType":"video","content":"",
            "author":{"id":"usr_b","username":"b","name":"B","avatar":null},
            "mediaMeta":[{"width":270,"height":480,"duration":3}]},
          "deletedForEveryone":false}}
        """)
        try await stub.service.share(postId: "pst_1", note: "", in: "cnv_1")

        // Today's response, and one this build can't read as a message: both
        // were delivered, so neither may count as a failure.
        let stub2 = ShareStub()
        stub2.reply("/conversations/cnv_1/messages", status: 201, json: """
        {"message":{"id":"msg_1","conversationId":"cnv_1","senderId":"usr_a","body":"hi","mediaUrl":null,
          "document":null,"replyTo":null,"createdAt":1,"readAt":null}}
        """)
        try await stub2.service.share(postId: "pst_1", note: "hi", in: "cnv_1")
        let stub3 = ShareStub()
        stub3.reply("/conversations/cnv_1/messages", status: 201, json: #"{"message":{"id":42}}"#)
        try await stub3.service.share(postId: "pst_1", note: "", in: "cnv_1")

        let sent = try XCTUnwrap(stub.requests(to: "/conversations/cnv_1/messages").first)
        let body = try XCTUnwrap(sent.bodyData)
        let payload = try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? [String: Any])
        XCTAssertEqual(payload["sharedPostId"] as? String, "pst_1")
        XCTAssertEqual(payload["body"] as? String, "")
    }

    func test_http_postUnavailableShowsTheServersSentence() async {
        let stub = ShareStub()
        stub.reply("/conversations/cnv_1/messages", status: 404, json: """
        {"statusCode":404,"code":"PostUnavailable","error":"Not Found","message":"This post is no longer available."}
        """)
        do {
            try await stub.service.share(postId: "pst_1", note: "", in: "cnv_1")
            XCTFail("a 404 must throw")
        } catch {
            XCTAssertEqual(ShareSendFailure.message(for: error), "This post is no longer available.")
        }
    }

    func test_http_threadDecodesOldAndNewSharePayloads() async throws {
        let stub = ShareStub()
        stub.reply("/conversations/cnv_1/messages", json: """
        {"participants":[{"id":"usr_a","name":"A","username":"a","avatar":null,"lastDeliveredAt":0}],
         "messages":[
          {"id":"m1","conversationId":"cnv_1","senderId":"usr_a","body":"","mediaUrl":null,"document":null,
           "replyTo":null,"sharedPostId":"pst_old","createdAt":1,"readAt":null,"deletedForEveryone":false,
           "sharedPost":{"id":"pst_old","media":["https://c/p.jpg"],"mediaType":"image","content":"",
             "author":{"id":"usr_b","username":"b","name":"B","avatar":null}}},
          {"id":"m2","conversationId":"cnv_1","senderId":"usr_a","body":"look","mediaUrl":null,"document":null,
           "replyTo":null,"sharedPostId":"pst_new","createdAt":2,"readAt":null,"deletedForEveryone":false,
           "sharedPost":{"id":"pst_new","media":["https://c/v.mp4"],"mediaType":"video","content":"",
             "author":{"id":"usr_b","username":"b","name":"B","avatar":"https://c/b.png"},
             "mediaMeta":[{"width":270,"height":480,"duration":3}]}},
          {"id":"m3","conversationId":"cnv_1","senderId":"usr_a","body":"","mediaUrl":null,"document":null,
           "replyTo":null,"sharedPostId":"pst_gone","sharedPost":null,"createdAt":3,"readAt":null,
           "deletedForEveryone":false},
          {"id":"m4","conversationId":"cnv_1","senderId":"usr_a","body":"","mediaUrl":null,"document":null,
           "replyTo":null,"sharedPostId":"pst_text","createdAt":4,"readAt":null,"deletedForEveryone":false,
           "sharedPost":{"id":"pst_text","media":[],"mediaType":null,"content":"Just words",
             "author":{"id":"usr_b","username":"b","name":"B","avatar":null},"mediaMeta":[]}},
          {"id":"m5","conversationId":"cnv_1","senderId":"usr_a","body":"","mediaUrl":"https://c/r.pdf",
           "document":{"name":"r.pdf","size":10},"replyTo":null,"createdAt":5,"readAt":null}
         ],"nextCursor":null}
        """)
        let page = try await stub.service.thread(in: "cnv_1")
        XCTAssertEqual(page.messages.count, 5)
        let old = page.messages[0], new = page.messages[1], gone = page.messages[2]
        let text = page.messages[3], doc = page.messages[4]
        XCTAssertFalse(old.sharedPost?.isVideo ?? true)
        XCTAssertNil(old.sharedPost?.knownAspect, "today's server sends no mediaMeta: measured on load")
        XCTAssertEqual(old.preview, "Shared a post")
        XCTAssertTrue(new.sharedPost?.isVideo ?? false)
        XCTAssertEqual(try XCTUnwrap(new.sharedPost?.knownAspect), 9.0 / 16.0, accuracy: 0.001)
        XCTAssertEqual(new.preview, "look")
        XCTAssertNil(gone.sharedPost, "a post the viewer can't open")
        XCTAssertEqual(gone.sharedPostId, "pst_gone")
        XCTAssertFalse(text.sharedPost?.hasMedia ?? true, "a text-only post: the compact text card")
        XCTAssertNil(doc.photoURL, "a document is never drawn as a photo")
        XCTAssertEqual(doc.preview, "📎 r.pdf")
    }

    func test_http_inboxDecodesTodaysAndTheNewLastMessage() async throws {
        let stub = ShareStub()
        stub.reply("/conversations", json: """
        {"conversations":[
          {"id":"c1","createdAt":1,"lastMessageAt":2,"unreadCount":0,
           "participants":[{"id":"usr_me","name":"Me","username":"me","avatar":null},
                           {"id":"usr_b","name":"B","username":"b","avatar":null}],
           "lastMessage":{"body":"","senderId":"usr_me","createdAt":2,"mediaUrl":null,
                          "sharedPostId":"pst_1","sharedPostMediaType":"video"}},
          {"id":"c2","createdAt":1,"lastMessageAt":3,"unreadCount":1,
           "participants":[{"id":"usr_me","name":"Me","username":"me","avatar":null},
                           {"id":"usr_c","name":"C","username":"c","avatar":null}],
           "lastMessage":{"body":"","senderId":"usr_c","createdAt":3,"mediaUrl":null,"sharedPostId":null,
                          "sharedPostMediaType":null,"deletedForEveryone":true,"documentName":null}},
          {"id":"c3","createdAt":1,"lastMessageAt":null,"unreadCount":0,
           "participants":[{"id":"usr_me","name":"Me","username":"me","avatar":null}],
           "lastMessage":null}
        ]}
        """)
        let list = try await stub.service.conversations()
        XCTAssertEqual(list.map { $0.lastMessage?.inboxLine(viewerId: "usr_me") },
                       ["You: 📹 Shared a clip", "This message was deleted", nil])
    }

    // MARK: - Helpers

    private func label(body: String = "", mediaUrl: String? = nil, sharedPostId: String? = nil,
                       video: Bool = false, documentName: String? = nil, deleted: Bool = false) -> String {
        MessagePreviewLabel.text(body: body, mediaUrl: mediaUrl, sharedPostId: sharedPostId,
                                 sharedPostIsVideo: video, documentName: documentName,
                                 deletedForEveryone: deleted)
    }

    private func decodePreview(_ json: String) throws -> Conversation.Preview {
        try decoder.decode(Conversation.Preview.self, from: Data(json.utf8))
    }
}

/// A `MessageService` on a stubbed session: each test gets its own host, so
/// stubs never leak between tests.
private struct ShareStub {
    let host = "share-\(UUID().uuidString.prefix(8).lowercased()).test"

    var service: MessageService {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [ShareStubProtocol.self]
        return MessageService(client: HTTPClient(baseURL: URL(string: "https://\(host)/api/v1")!,
                                                 session: URLSession(configuration: config)))
    }

    func reply(_ path: String, status: Int = 200, json: String) {
        ShareStubProtocol.set(status, Data(json.utf8), for: host + path)
    }

    func requests(to path: String) -> [URLRequest] {
        ShareStubProtocol.requests(on: host).filter { $0.url?.path == "/api/v1\(path)" }
    }
}

private final class ShareStubProtocol: URLProtocol {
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
        // URLProtocol sees the body as a stream; keep it readable for asserts.
        if recorded.httpBody == nil, let stream = request.httpBodyStream {
            recorded.httpBody = Data(reading: stream)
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

private extension URLRequest {
    var bodyData: Data? { httpBody }
}

private extension Data {
    init(reading stream: InputStream) {
        self.init()
        stream.open()
        defer { stream.close() }
        let size = 4096
        let buffer = UnsafeMutablePointer<UInt8>.allocate(capacity: size)
        defer { buffer.deallocate() }
        while stream.hasBytesAvailable {
            let read = stream.read(buffer, maxLength: size)
            if read <= 0 { break }
            append(buffer, count: read)
        }
    }
}
