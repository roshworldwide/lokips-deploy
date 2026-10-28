import XCTest
@testable import LokipsiOS

/// Part E of the composer spec: decoding, the bar's state, the voice gesture
/// thresholds, the waveform, poll validation, the file checks, the previews
/// outside the chat, and that a retried send is one message.
final class MessagesComposerTests: XCTestCase {

    private let decoder = JSONDecoder()

    // MARK: - 1. Decoding (B1)

    func test_everyTypeDecodes() throws {
        for type in ["text", "image", "video", "voice", "file", "poll", "gif"] {
            let message = try decoder.decode(Message.self, from: Data(json(type: type).utf8))
            XCTAssertEqual(message.kind, MessageKind(raw: type), "\(type) decodes as itself")
        }
    }

    func test_voiceFileAndPollBlocksDecode() throws {
        let message = try decoder.decode(Message.self, from: Data("""
        {"id":"msg_1","conversationId":"cnv_1","senderId":"usr_a","createdAt":1,
         "clientId":"5f0c2a8e","type":"voice","text":null,
         "fallbackText":"Voice message (0:12). Update Lokips to play it.",
         "voice":{"mediaId":"med_aa01","status":"ready",
                  "url":"https://media.lokips.com/p/a/med_aa01/1/voice.m4a",
                  "durationSec":12.4,"waveform":[3,10,42,77]}}
        """.utf8))
        XCTAssertEqual(message.kind, .voice)
        XCTAssertEqual(message.clientId, "5f0c2a8e")
        XCTAssertEqual(message.voice?.durationSec, 12.4)
        XCTAssertEqual(message.voice?.waveform, [3, 10, 42, 77])
        XCTAssertEqual(message.voice?.durationLabel, "0:12")

        let file = try decoder.decode(Message.self, from: Data("""
        {"id":"msg_2","conversationId":"cnv_1","senderId":"usr_a","createdAt":1,"type":"file",
         "file":{"mediaId":"med_ab02","name":"Physics notes unit 3.pdf","ext":"pdf",
                 "mimeType":"application/pdf","sizeBytes":2457600,"scanStatus":"pending"}}
        """.utf8))
        XCTAssertEqual(file.file?.scanStatus, .pending)
        XCTAssertEqual(file.file?.sizeAndType, "2.5 MB · PDF")

        let poll = try decoder.decode(Message.self, from: Data("""
        {"id":"msg_3","conversationId":"cnv_1","senderId":"usr_a","createdAt":1,"type":"poll",
         "poll":{"id":"pol_5c","question":"Which day?","multiple":true,"closed":false,
                 "totalVoters":8,
                 "options":[{"id":"opt_1","text":"Saturday","votes":3,"mine":false,
                             "voters":[{"id":"usr_9","name":"Riya","handle":"riya","avatarUrl":null}]}]}}
        """.utf8))
        XCTAssertEqual(poll.poll?.totalVoters, 8)
        XCTAssertEqual(poll.poll?.options.first?.voters.first?.handle, "riya")
    }

    func test_unknownTypeDecodesToUnknown_andNeedsANewerApp() throws {
        let message = try decoder.decode(Message.self, from: Data(json(type: "hologram").utf8))
        XCTAssertEqual(message.kind, .unknown("hologram"))
        XCTAssertTrue(message.needsNewerApp)
    }

    func test_aBrokenMessageDoesNotDropTheRest() throws {
        // The middle element has no `id`, which is required.
        let envelope = try decoder.decode(MessageListEnvelope.self, from: Data("""
        {"messages":[
          {"id":"msg_1","conversationId":"cnv_1","senderId":"usr_a","createdAt":1,"body":"one"},
          {"conversationId":"cnv_1","senderId":"usr_a","createdAt":2,"body":"broken"},
          {"id":"msg_3","conversationId":"cnv_1","senderId":"usr_a","createdAt":3,"body":"three"}
        ],"nextCursor":null}
        """.utf8))
        XCTAssertEqual(envelope.messages.map(\.id), ["msg_1", "msg_3"])
    }

    func test_todaysBackendStillDecodes_andTheKindIsInferred() throws {
        let photo = try decoder.decode(Message.self, from: Data("""
        {"id":"m","conversationId":"c","senderId":"u","createdAt":1,"body":"",
         "mediaUrl":"https://cdn.example/a.jpg"}
        """.utf8))
        XCTAssertNil(photo.type, "no type on the wire")
        XCTAssertEqual(photo.kind, .image)

        let clip = try decoder.decode(Message.self, from: Data("""
        {"id":"m","conversationId":"c","senderId":"u","createdAt":1,"body":"",
         "mediaUrl":"https://cdn.example/a.MP4?sig=1"}
        """.utf8))
        XCTAssertEqual(clip.kind, .video)

        let document = try decoder.decode(Message.self, from: Data("""
        {"id":"m","conversationId":"c","senderId":"u","createdAt":1,"body":"",
         "mediaUrl":"https://cdn.example/r.pdf","document":{"name":"r.pdf","size":10}}
        """.utf8))
        XCTAssertEqual(document.kind, .file)
        XCTAssertEqual(try decoder.decode(Message.self, from: Data("""
        {"id":"m","conversationId":"c","senderId":"u","createdAt":1,"body":"hello"}
        """.utf8)).kind, .text)
    }

    // MARK: - 2. The bar's state (A3)

    func test_barShowsCameraAndMicUntilThereIsText() {
        XCTAssertTrue(ComposerRules.showsCameraAndMic(draft: ""))
        XCTAssertTrue(ComposerRules.showsCameraAndMic(draft: "   "))
        XCTAssertTrue(ComposerRules.showsCameraAndMic(draft: "\n \n"))
        XCTAssertTrue(ComposerRules.showsSendButton(draft: "See you at 4"))
        XCTAssertTrue(ComposerRules.showsSendButton(draft: " a "))
        // Clearing it brings them back.
        XCTAssertTrue(ComposerRules.showsCameraAndMic(draft: ""))
    }

    func test_pendingRequestDimsTheAttachments() {
        XCTAssertEqual(ComposerRules.attachmentOpacity(isPendingRequest: true), 0.4)
        XCTAssertEqual(ComposerRules.attachmentOpacity(isPendingRequest: false), 1)
    }

    // MARK: - 3. The voice gesture thresholds (A7)

    func test_aShortHoldIsDiscarded() {
        XCTAssertTrue(ComposerRules.isTooShort(0.6))
        XCTAssertFalse(ComposerRules.isTooShort(1))
        XCTAssertFalse(ComposerRules.isTooShort(1.2))
    }

    func test_cancelAndLockThresholds() {
        XCTAssertEqual(ComposerRules.voiceGesture(for: .init(width: -121, height: 0)), .cancel)
        XCTAssertEqual(ComposerRules.voiceGesture(for: .init(width: -119, height: 0)), .recording)
        XCTAssertEqual(ComposerRules.voiceGesture(for: .init(width: 0, height: -81)), .lock)
        XCTAssertEqual(ComposerRules.voiceGesture(for: .init(width: 0, height: -79)), .recording)
    }

    // MARK: - 4. The waveform (A7)

    func test_thirtySevenSecondsReduceToExactlySixtyFourBars() {
        // 20 readings a second for 37 seconds.
        let samples = (0..<740).map { Int(($0 * 7) % 101) }
        let bars = VoiceRecorder.reduce(samples: samples, toBars: MessagesConstants.voiceWaveformBars)
        XCTAssertEqual(bars.count, 64)
        XCTAssertTrue(bars.allSatisfy { (0...100).contains($0) })
    }

    func test_silenceGivesValuesNearZero() {
        let quiet = Array(repeating: VoiceRecorder.level(fromDecibels: -60), count: 400)
        let bars = VoiceRecorder.reduce(samples: quiet, toBars: 64)
        XCTAssertEqual(bars.count, 64)
        XCTAssertTrue(bars.allSatisfy { $0 <= 1 }, "silence is near zero, not noise")
        XCTAssertEqual(VoiceRecorder.level(fromDecibels: 0), 100)
        XCTAssertEqual(VoiceRecorder.level(fromDecibels: -25), 50)
    }

    func test_fewerSamplesThanBarsStillGivesSixtyFour() {
        XCTAssertEqual(VoiceRecorder.reduce(samples: [10, 20, 30], toBars: 64).count, 64)
        XCTAssertEqual(VoiceRecorder.reduce(samples: [], toBars: 64), Array(repeating: 0, count: 64))
    }

    // MARK: - 5. Poll validation (A9)

    func test_sendIsDisabledUntilTheQuestionAndTwoDifferentOptionsAreThere() {
        XCTAssertFalse(ComposerRules.canSendPoll(question: "Which day?", options: ["Sunday", ""]))
        XCTAssertFalse(ComposerRules.canSendPoll(question: "Which day?", options: ["Sunday", " sunday "]))
        XCTAssertFalse(ComposerRules.canSendPoll(question: "   ", options: ["Saturday", "Sunday"]))
        XCTAssertTrue(ComposerRules.canSendPoll(question: "Which day?", options: ["Saturday", "Sunday"]))
        XCTAssertTrue(ComposerRules.canSendPoll(question: "Which day?",
                                                options: ["Saturday", "", "Sunday", ""]))
    }

    func test_duplicatesAreFlaggedOnTheSecondRowOnly() {
        let rows = ["Sunday", " sunday ", "Monday", "MONDAY"]
        XCTAssertEqual(ComposerRules.duplicateIndexes(in: rows), [1, 3])
        XCTAssertEqual(ComposerRules.sendableOptions(rows), ["Sunday", "Monday"])
    }

    func test_neverMoreThanTwelveOptions() {
        let many = (1...20).map { "Option \($0)" }
        XCTAssertEqual(ComposerRules.sendableOptions(many).count, MessagesConstants.pollOptionsMax)
        XCTAssertEqual(MessagesConstants.pollOptionsMax, 12)
        XCTAssertEqual(MessagesConstants.pollOptionsMin, 2)
        XCTAssertEqual(MessagesConstants.pollQuestionMax, 200)
        XCTAssertEqual(MessagesConstants.pollOptionMax, 100)
    }

    func test_theOtherA13Limits() {
        XCTAssertEqual(MessagesConstants.photoMaxLongSidePx, 2160)
        XCTAssertEqual(MessagesConstants.photoJPEGQuality, 0.8)
        XCTAssertEqual(MessagesConstants.cameraVideoMaxSec, 60)
        XCTAssertEqual(MessagesConstants.pickerMaxItems, 10)
        XCTAssertEqual(MessagesConstants.videoMaxBytes, 200 * 1024 * 1024)
        XCTAssertEqual(MessagesConstants.videoMaxSec, 600)
        XCTAssertEqual(MessagesConstants.voiceMinSec, 1)
        XCTAssertEqual(MessagesConstants.voiceMaxSec, 600)
        XCTAssertEqual(MessagesConstants.voiceWaveformBars, 64)
        XCTAssertEqual(MessagesConstants.fileMaxBytes, 100 * 1024 * 1024)
    }

    // MARK: - 6. File checks (A8)

    func test_refusedFileTypes() {
        for name in ["app.apk", "setup.exe", "page.html", "logo.svg"] {
            XCTAssertEqual(FileAttachments.refusal(name: name, sizeBytes: 1024),
                           MessagesCopy.fileTypeRefused, "\(name) is refused")
        }
    }

    func test_fileSizeLimit() {
        let hundredAndOne = 101 * 1024 * 1024
        XCTAssertEqual(FileAttachments.refusal(name: "notes.pdf", sizeBytes: hundredAndOne),
                       MessagesCopy.fileTooBig)
        XCTAssertNil(FileAttachments.refusal(name: "notes.pdf", sizeBytes: 2 * 1024 * 1024))
        XCTAssertNil(FileAttachments.refusal(name: "slides.docx", sizeBytes: 2 * 1024 * 1024))
    }

    func test_longFileNamesAreCutInTheMiddle() {
        let cut = FileInfo.middleTruncated("Physics notes for the whole unit 3.pdf")
        XCTAssertTrue(cut.contains("…"))
        XCTAssertTrue(cut.hasSuffix("unit 3.pdf"), "the extension stays readable: \(cut)")
    }

    // MARK: - 7. Previews outside the chat (A11)

    func test_previewsForEveryKind() {
        XCTAssertEqual(preview(kind: .voice, voiceDurationSec: 12.4), "Voice message (0:12)")
        XCTAssertEqual(preview(kind: .file, fileName: "Physics notes unit 3.pdf"),
                       "File: Physics notes unit 3.pdf")
        XCTAssertEqual(preview(kind: .poll, pollQuestion: "Which day for the group project?"),
                       "Poll: Which day for the group project?")
        XCTAssertEqual(preview(kind: .gif), "GIF")
        XCTAssertEqual(preview(kind: .video), "Video")
        XCTAssertEqual(preview(kind: .image), "Photo")
        XCTAssertEqual(preview(kind: .image, body: "Lab photos"), "Lab photos")
        XCTAssertEqual(preview(kind: .text, body: "See you at 4"), "See you at 4")
    }

    func test_aPollPreviewSurvivesALongQuestion() {
        let long = String(repeating: "Which day for the group project? ", count: 6)
        let body = MessagePreviewLabel.pushBody(kind: .poll, body: "", pollQuestion: long)
        XCTAssertTrue(body.hasPrefix("Sent a poll: "))
        XCTAssertLessThanOrEqual(body.count, 90)
        XCTAssertTrue(body.hasSuffix("…"))
    }

    func test_pushBodiesMatchTheTable() {
        XCTAssertEqual(MessagePreviewLabel.pushBody(kind: .image, body: ""), "Sent a photo")
        XCTAssertEqual(MessagePreviewLabel.pushBody(kind: .video, body: ""), "Sent a video")
        XCTAssertEqual(MessagePreviewLabel.pushBody(kind: .voice, body: ""), "Sent a voice message")
        XCTAssertEqual(MessagePreviewLabel.pushBody(kind: .file, body: ""), "Sent a file")
        XCTAssertEqual(MessagePreviewLabel.pushBody(kind: .gif, body: ""), "Sent a GIF")
        XCTAssertEqual(MessagePreviewLabel.pushBody(kind: .text, body: String(repeating: "x", count: 80)).count, 60)
    }

    func test_todaysMessagesKeepTheirOldLines() {
        // No `type` on the wire: the rows web and Android already print.
        XCTAssertEqual(preview(kind: nil, mediaUrl: "https://cdn/x.jpg"), "📷 Photo")
        XCTAssertEqual(preview(kind: nil, sharedPostId: "pst_1", sharedPostIsVideo: true),
                       "📹 Shared a clip")
    }

    // MARK: - 8. Idempotency (C6)

    func test_aRetriedSendWithTheSameClientIdMakesOneMessage() async throws {
        let stub = ComposerStub()
        let service = MessageComposerService(client: stub.client)
        stub.reply("/conversations/cnv_1/messages", """
        {"message":{"id":"msg_real","conversationId":"cnv_1","senderId":"usr_a","createdAt":5,
                    "clientId":"the-same-one","type":"image","body":"Lab photos",
                    "mediaUrl":"https://cdn.example/a.jpg"}}
        """)
        var body = MessageComposerService.SendBody(
            clientId: "the-same-one", type: "image", text: "Lab photos", mediaIds: ["med_1"]
        )
        body.body = "Lab photos"

        let first = try await service.send(conversationId: "cnv_1", body)
        let retried = try await service.send(conversationId: "cnv_1", body)

        XCTAssertEqual(first.id, retried.id, "the same clientId is the same message")
        XCTAssertEqual(retried.clientId, "the-same-one")
        let sent = stub.requests("/conversations/cnv_1/messages")
        XCTAssertEqual(sent.count, 2, "the app did retry")
        for request in sent {
            let json = try XCTUnwrap(request.bodyJSON())
            XCTAssertEqual(json["clientId"] as? String, "the-same-one")
            XCTAssertEqual(json["type"] as? String, "image")
            // The mapping onto today's API rides along (docs/messages-api.md).
            XCTAssertEqual(json["body"] as? String, "Lab photos")
        }
    }

    func test_votingSendsTheOptionIdsAndReadsThePollBack() async throws {
        let stub = ComposerStub()
        let service = MessageComposerService(client: stub.client)
        stub.reply("/conversations/cnv_1/messages/msg_1/poll/votes", """
        {"poll":{"id":"pol_1","question":"Which day?","multiple":false,"closed":false,
                 "totalVoters":1,
                 "options":[{"id":"opt_1","text":"Saturday","votes":1,"mine":true,"voters":[]},
                            {"id":"opt_2","text":"Sunday","votes":0,"mine":false,"voters":[]}]}}
        """)
        let poll = try await service.vote(conversationId: "cnv_1", messageId: "msg_1",
                                          optionIds: ["opt_1"])
        XCTAssertEqual(poll.myOptionIds, ["opt_1"])
        let json = try XCTUnwrap(stub.requests("/conversations/cnv_1/messages/msg_1/poll/votes")
            .first?.bodyJSON())
        XCTAssertEqual(json["optionIds"] as? [String], ["opt_1"])
    }

    // MARK: - Voting arithmetic (A9)

    func test_aSingleAnswerPollMovesTheVote() {
        let poll = PollInfo(
            id: "p", question: "q", multiple: false, totalVoters: 1,
            options: [.init(id: "a", text: "A", votes: 1, mine: true),
                      .init(id: "b", text: "B", votes: 0, mine: false)]
        )
        let moved = poll.applyingLocalVote(optionIds: poll.optionIdsAfterTapping("b"))
        XCTAssertEqual(moved.options.map(\.votes), [0, 1])
        XCTAssertEqual(moved.totalVoters, 1, "the same person, a different option")

        let cleared = poll.applyingLocalVote(optionIds: poll.optionIdsAfterTapping("a"))
        XCTAssertEqual(cleared.options.map(\.mine), [false, false])
        XCTAssertEqual(cleared.totalVoters, 0)
    }

    func test_aMultipleAnswerPollAddsAndRemoves() {
        let poll = PollInfo(
            id: "p", question: "q", multiple: true, totalVoters: 2,
            options: [.init(id: "a", text: "A", votes: 2, mine: true),
                      .init(id: "b", text: "B", votes: 1, mine: false)]
        )
        let both = poll.applyingLocalVote(optionIds: poll.optionIdsAfterTapping("b"))
        XCTAssertEqual(both.options.map(\.votes), [2, 2])
        XCTAssertEqual(both.totalVoters, 2, "already a voter")
        // Shares can add up to more than 100% — that is expected.
        XCTAssertEqual(both.share(of: both.options[0]) + both.share(of: both.options[1]), 2)
    }

    // MARK: - Flags (D3)

    /// GIF was the only flag off by default when this was written; message
    /// actions and reactions were added off too, and nothing caught the
    /// drift because there was no simulator to run on.
    func test_onlyTheUnfinishedFlagsAreOffByDefault() {
        let expectedOff: Set<MessagesFeatureFlags.Flag> = [.gifEnabled, .actionsV2, .reactions]
        for flag in MessagesFeatureFlags.Flag.allCases {
            UserDefaults.standard.removeObject(forKey: flag.rawValue)
            XCTAssertEqual(MessagesFeatureFlags.isOn(flag), !expectedOff.contains(flag), "\(flag.rawValue)")
        }
    }

    func test_aFlippedFlagWinsOverTheDefault() {
        MessagesFeatureFlags.set(.polls, false)
        XCTAssertFalse(MessagesFeatureFlags.isOn(.polls))
        UserDefaults.standard.removeObject(forKey: MessagesFeatureFlags.Flag.polls.rawValue)
        XCTAssertTrue(MessagesFeatureFlags.isOn(.polls))
    }

    // MARK: - Message requests and typing (A3, A7)

    func test_theThreadCarriesTheRequestFlagsAndWhoIsTyping() throws {
        let page = try decoder.decode(MessageListEnvelope.self, from: Data("""
        {"messages":[],"nextCursor":null,"pendingRequest":false,"incomingRequest":true,
         "activity":[{"userId":"usr_b","state":"recording"},{"userId":"usr_c","state":"dancing"}]}
        """.utf8))
        XCTAssertEqual(page.pendingRequest, false)
        XCTAssertEqual(page.incomingRequest, true)
        XCTAssertEqual(page.activity, [ChatActivity(userId: "usr_b", state: .recording)], "an unknown state is skipped")

        let older = try decoder.decode(MessageListEnvelope.self, from: Data(#"{"messages":[],"nextCursor":null}"#.utf8))
        XCTAssertNil(older.incomingRequest)
        XCTAssertEqual(older.activity, [])
    }

    func test_anInboxRowCarriesAnIncomingRequest() throws {
        let row = try decoder.decode(Conversation.self, from: Data("""
        {"id":"cnv_1","createdAt":1,"lastMessageAt":2,"unreadCount":1,"participants":[],
         "pendingRequest":false,"incomingRequest":true}
        """.utf8))
        XCTAssertEqual(row.incomingRequest, true)
        let older = try decoder.decode(Conversation.self, from: Data("""
        {"id":"cnv_1","createdAt":1,"lastMessageAt":2,"unreadCount":0,"participants":[]}
        """.utf8))
        XCTAssertNil(older.incomingRequest)
    }

    @MainActor
    func test_theReporterSaysEachStateOnce_andIdleWhenItEnds() async throws {
        let sent = SentStates()
        let reporter = ChatActivityReporter { await sent.add($0) }
        reporter.draftChanged(isEmpty: false)
        reporter.draftChanged(isEmpty: false)
        reporter.recordingChanged(true)
        // A keystroke while recording doesn't turn it back into typing.
        reporter.draftChanged(isEmpty: false)
        XCTAssertEqual(reporter.current, .recording)
        reporter.recordingChanged(false)
        reporter.draftChanged(isEmpty: true)
        reporter.stop()
        try await Task.sleep(for: .milliseconds(100))
        let states = await sent.all
        XCTAssertEqual(states, [.typing, .recording, .idle])
    }

    func test_typingAndRecordingLines() {
        XCTAssertEqual(MessagesCopy.typingStatus(firstName: "Priya"), "Priya is typing…")
        XCTAssertEqual(MessagesCopy.recordingStatus(firstName: "Priya"), "Priya is recording…")
        XCTAssertEqual(MessagesCopy.requestTitle(name: "Priya Shah"), "Priya Shah wants to message you")
    }

    // MARK: - Helpers

    private actor SentStates {
        private(set) var all: [ChatActivityReporter.State] = []
        func add(_ state: ChatActivityReporter.State) { all.append(state) }
    }

    private func json(type: String) -> String {
        """
        {"id":"msg_x","conversationId":"cnv_1","senderId":"usr_a","createdAt":1,
         "type":"\(type)","body":"","fallbackText":"something"}
        """
    }

    private func preview(
        kind: MessageKind?,
        body: String = "",
        mediaUrl: String? = nil,
        sharedPostId: String? = nil,
        sharedPostIsVideo: Bool = false,
        voiceDurationSec: Double? = nil,
        fileName: String? = nil,
        pollQuestion: String? = nil
    ) -> String {
        MessagePreviewLabel.text(
            body: body, mediaUrl: mediaUrl, sharedPostId: sharedPostId,
            sharedPostIsVideo: sharedPostIsVideo, documentName: nil, deletedForEveryone: false,
            kind: kind, voiceDurationSec: voiceDurationSec, fileName: fileName,
            pollQuestion: pollQuestion
        )
    }
}

private extension URLRequest {
    /// `URLSession` moves an upload body to `httpBodyStream`, so read either.
    func bodyJSON() -> [String: Any]? {
        var data = httpBody
        if data == nil, let stream = httpBodyStream {
            stream.open()
            defer { stream.close() }
            var buffer = [UInt8](repeating: 0, count: 8192)
            var collected = Data()
            while stream.hasBytesAvailable {
                let read = stream.read(&buffer, maxLength: buffer.count)
                if read <= 0 { break }
                collected.append(contentsOf: buffer[0..<read])
            }
            data = collected
        }
        guard let data else { return nil }
        return try? JSONSerialization.jsonObject(with: data) as? [String: Any]
    }
}

/// Answers composer requests by path, on a host of its own, and keeps what was
/// asked. An unanswered path gets the 404 a server without the route gives.
private final class ComposerStub: Sendable {
    private let host = "\(UUID().uuidString.lowercased()).composer.test"
    let client: HTTPClient

    init() {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [ComposerStubProtocol.self]
        client = HTTPClient(baseURL: URL(string: "https://\(host)/api/v1")!,
                            session: URLSession(configuration: config))
    }

    func reply(_ path: String, status: Int = 200, _ json: String) {
        ComposerStubProtocol.set(.answer(status, Data(json.utf8)), for: host + path)
    }

    func requests(_ path: String) -> [URLRequest] {
        ComposerStubProtocol.requests(on: host + path)
    }
}

private final class ComposerStubProtocol: URLProtocol {
    enum Reply { case answer(Int, Data) }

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
