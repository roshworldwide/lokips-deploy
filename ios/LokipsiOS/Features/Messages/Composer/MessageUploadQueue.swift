import Foundation
import SwiftUI

/// Where an outgoing message's bytes live until it is sent.
enum OutgoingMessageFiles {
    static let directory: URL = {
        let base = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("OutgoingMessages", isDirectory: true)
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        return base
    }()

    /// Copies (or moves) a file in, under a name of our own.
    @discardableResult
    static func take(_ source: URL, suggestedName: String, move: Bool = false) throws -> URL {
        let destination = directory.appendingPathComponent("\(UUID().uuidString)-\(suggestedName)")
        try? FileManager.default.removeItem(at: destination)
        if move {
            try FileManager.default.moveItem(at: source, to: destination)
        } else {
            try FileManager.default.copyItem(at: source, to: destination)
        }
        return destination
    }

    static func write(_ data: Data, suggestedName: String) throws -> URL {
        let destination = directory.appendingPathComponent("\(UUID().uuidString)-\(suggestedName)")
        try data.write(to: destination, options: .atomic)
        return destination
    }

    static func remove(_ url: URL?) {
        guard let url else { return }
        try? FileManager.default.removeItem(at: url)
    }

    static func size(of url: URL) -> Int {
        (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
    }
}

/// Outgoing messages that carry media, voice or a file (A10, B2).
///
/// Owned by the app, not by the chat screen, so an upload keeps going when the
/// user leaves the conversation. Every item has the `clientId` the message was
/// created with, so a retry — from any step — is the same message to the
/// server, never a second copy.
@MainActor
@Observable
final class MessageUploadQueue {

    enum State: String, Codable, Sendable {
        /// Resizing a photo or exporting a video.
        case preparing
        case uploading
        /// Bytes are up; the message itself is being created.
        case sending
        case failed
        case done
    }

    struct Item: Identifiable, Sendable {
        let clientId: String
        let conversationId: String
        let senderId: String
        let kind: MessageKind
        /// Nil while a video is still exporting.
        var fileURL: URL?
        var contentType: String
        /// The file's own name — files keep theirs, the rest get a made-up one.
        var name: String
        var sizeBytes: Int
        /// The caption, or a text that rides with the media.
        var text: String = ""
        var replyTo: String?
        var voice: VoiceInfo?
        var state: State = .preparing
        var progress: Double = 0
        /// What the upload step produced, so a retry of the send step doesn't
        /// upload the bytes again.
        var mediaId: String?
        var createdAt: Date = Date()

        var id: String { clientId }

        /// The bubble shown while this is on its way.
        var optimisticMessage: Message {
            var m = Message.optimistic(
                clientId: clientId,
                conversationId: conversationId,
                senderId: senderId,
                kind: kind,
                body: text,
                mediaUrl: kind == .image || kind == .video ? fileURL?.absoluteString : nil,
                replyTo: replyTo,
                voice: voice,
                file: kind == .file
                    ? FileInfo(name: name, ext: (name as NSString).pathExtension,
                               mimeType: contentType, sizeBytes: sizeBytes, scanStatus: .pending)
                    : nil
            )
            m.sendFailed = state == .failed
            return m
        }
    }

    static let shared = MessageUploadQueue()

    private(set) var items: [Item] = []
    /// Messages the server confirmed, kept until the chat has them from the
    /// server too, so the optimistic bubble is swapped for the real one
    /// without waiting for the next poll.
    private(set) var confirmed: [Message] = []

    /// Sends the server refused for who the recipient is (C4). The item is
    /// dropped rather than left as a failed bubble, and each stays here until
    /// its own chat shows why (B5).
    struct Refusal: Identifiable {
        let id = UUID()
        let conversationId: String
        let error: Error
    }

    private(set) var refusals: [Refusal] = []

    func takeRefusals(for conversationId: String) -> [Refusal] {
        let mine = refusals.filter { $0.conversationId == conversationId }
        refusals.removeAll { $0.conversationId == conversationId }
        return mine
    }

    private let service = MessageComposerService()
    private let legacy = UploadService()
    private var running: Set<String> = []

    private init() {
        recoverFromPreviousRun()
    }

    // MARK: Reading

    func outgoing(for conversationId: String) -> [Item] {
        items.filter { $0.conversationId == conversationId && $0.state != .done }
    }

    func confirmed(for conversationId: String) -> [Message] {
        confirmed.filter { $0.conversationId == conversationId }
    }

    func item(clientId: String) -> Item? {
        items.first { $0.clientId == clientId }
    }

    /// The in-flight item behind an optimistic bubble, by its message id.
    func item(forMessageId messageId: String) -> Item? {
        guard messageId.hasPrefix("tmp-") else { return nil }
        return item(clientId: String(messageId.dropFirst(4)))
    }

    /// Drops a confirmed message once the chat has it from the server too.
    func forget(sentMessageId: String) {
        confirmed.removeAll { $0.id == sentMessageId }
    }

    // MARK: Writing

    func enqueue(_ item: Item) {
        items.removeAll { $0.clientId == item.clientId }
        items.append(item)
        start(item.clientId)
    }

    /// A video that is still exporting: queued so its bubble shows at once,
    /// started when `attach(fileURL:)` hands over the finished file.
    func enqueuePreparing(_ item: Item) {
        var copy = item
        copy.state = .preparing
        items.removeAll { $0.clientId == item.clientId }
        items.append(copy)
    }

    func attach(fileURL: URL, sizeBytes: Int, to clientId: String) {
        guard let index = items.firstIndex(where: { $0.clientId == clientId }) else { return }
        items[index].fileURL = fileURL
        items[index].sizeBytes = sizeBytes
        start(clientId)
    }

    func setPreparingProgress(_ progress: Double, for clientId: String) {
        guard let index = items.firstIndex(where: { $0.clientId == clientId }),
              items[index].state == .preparing else { return }
        items[index].progress = progress
    }

    /// A11's "Tap to retry": picks up at the step that failed, with the same
    /// `clientId`, so the server never makes a second message.
    func retry(_ clientId: String) {
        guard let index = items.firstIndex(where: { $0.clientId == clientId }) else { return }
        items[index].state = items[index].mediaId == nil ? .uploading : .sending
        items[index].progress = items[index].mediaId == nil ? 0 : 1
        start(clientId)
    }

    /// The Cancel item in the long-press menu while an upload is running.
    func cancel(_ clientId: String) {
        guard let index = items.firstIndex(where: { $0.clientId == clientId }) else { return }
        OutgoingMessageFiles.remove(items[index].fileURL)
        items.remove(at: index)
        running.remove(clientId)
        persist()
    }

    func clear(conversationId: String) {
        for item in items where item.conversationId == conversationId && item.state == .done {
            OutgoingMessageFiles.remove(item.fileURL)
        }
        items.removeAll { $0.conversationId == conversationId && $0.state == .done }
    }

    // MARK: The run

    private func start(_ clientId: String) {
        guard let item = item(clientId: clientId), item.fileURL != nil else { return }
        guard !running.contains(clientId) else { return }
        running.insert(clientId)
        persist()
        Task { await run(clientId) }
    }

    private func run(_ clientId: String) async {
        defer { running.remove(clientId) }
        guard var item = item(clientId: clientId), let fileURL = item.fileURL else { return }

        do {
            if item.mediaId == nil {
                update(clientId) { $0.state = .uploading; $0.progress = 0 }
                let mediaId = try await uploadBytes(item: item, fileURL: fileURL)
                update(clientId) { $0.mediaId = mediaId; $0.progress = 1 }
                item.mediaId = mediaId
            }
            update(clientId) { $0.state = .sending }
            guard let mediaId = self.item(clientId: clientId)?.mediaId else { return }
            let message = try await send(item: item, mediaId: mediaId)
            update(clientId) { $0.state = .done }
            confirmed.append(message)
            OutgoingMessageFiles.remove(fileURL)
            items.removeAll { $0.clientId == clientId }
            persist()
        } catch {
            if MessageBlock.isRefusal(error) {
                OutgoingMessageFiles.remove(fileURL)
                items.removeAll { $0.clientId == clientId }
                persist()
                refusals.append(Refusal(conversationId: item.conversationId, error: error))
                return
            }
            update(clientId) { $0.state = .failed }
            persist()
        }
    }

    /// C3 first; on a server without that route, the multipart `POST /uploads`
    /// this app has always used. Either way the answer is the id the send step
    /// quotes — a real media id from C3, or the uploaded URL from the old path.
    private func uploadBytes(item: Item, fileURL: URL) async throws -> String {
        let clientId = item.clientId
        let progress: @Sendable (Double) -> Void = { value in
            Task { @MainActor in
                MessageUploadQueue.shared.update(clientId) { $0.progress = value }
            }
        }

        let request = MessageComposerService.UploadRequest(
            conversationId: item.conversationId,
            kind: item.kind.wireValue,
            contentType: item.contentType,
            sizeBytes: item.sizeBytes,
            name: item.kind == .file ? item.name : nil
        )

        // Only a server without the route falls back. A refusal (422 type or
        // size, 403 pending request) fails the item, so it isn't slipped past
        // the checks through the legacy endpoint.
        let ticket: MessageComposerService.UploadTicket?
        do {
            ticket = try await service.requestUpload(request)
        } catch APIError.notFound {
            ticket = nil
        }

        if let ticket, let upload = ticket.upload {
            guard let url = URL(string: upload.url) else { throw APIError.invalidResponse }
            var headers = upload.headers
            // The presigned PUT signs both, so they have to match what was
            // declared when the ticket was asked for.
            headers["Content-Type"] = item.contentType
            headers["Content-Length"] = String(item.sizeBytes)
            _ = try await MessageUploadSession
                .session(forKind: item.kind, sizeBytes: item.sizeBytes)
                .upload(fileURL: fileURL, to: url, method: upload.method, headers: headers,
                        progress: progress)
            return ticket.mediaId
        }

        return try await uploadLegacy(item: item, fileURL: fileURL, progress: progress)
    }

    /// The existing multipart endpoint, with the body written to disk rather
    /// than held in memory — a 100 MB file would not survive the old path.
    private func uploadLegacy(
        item: Item,
        fileURL: URL,
        progress: @escaping @Sendable (Double) -> Void
    ) async throws -> String {
        let built = try MultipartFileBody.write(
            fileURL: fileURL, filename: item.name, mime: item.contentType
        )
        defer { OutgoingMessageFiles.remove(built.url) }

        var headers = ["Content-Type": "multipart/form-data; boundary=\(built.boundary)"]
        if let token = await TokenStore.shared.read() {
            headers["Authorization"] = "Bearer \(token)"
        }
        let data = try await MessageUploadSession
            .session(forKind: item.kind, sizeBytes: item.sizeBytes)
            .upload(
                fileURL: built.url,
                to: BuildConfig.apiBaseURL.appendingPathComponent("uploads"),
                method: "POST",
                headers: headers,
                progress: progress
            )
        let response = try JSONDecoder().decode(UploadResponse.self, from: data)
        return response.url
    }

    private func send(item: Item, mediaId: String) async throws -> Message {
        var body = MessageComposerService.SendBody(
            clientId: item.clientId,
            type: item.kind.wireValue,
            text: item.text,
            mediaIds: [mediaId],
            voice: item.voice.map {
                .init(durationSec: $0.durationSec, waveform: $0.waveform)
            },
            replyTo: item.replyTo
        )
        body.body = item.text
        // The mapping onto today's API (`docs/messages-api.md`): a media id
        // that is really a URL goes in `mediaUrl`, and anything that is not a
        // photo or a video also gets a `document`, so a build without this
        // change shows a file rather than a broken image.
        if mediaId.hasPrefix("http") {
            body.mediaUrl = mediaId
            if item.kind != .image && item.kind != .video {
                body.document = Message.DocumentAttachment(name: item.name, size: item.sizeBytes)
            }
        }
        return try await service.send(conversationId: item.conversationId, body)
    }

    private func update(_ clientId: String, _ change: (inout Item) -> Void) {
        guard let index = items.firstIndex(where: { $0.clientId == clientId }) else { return }
        change(&items[index])
    }

    // MARK: Surviving a relaunch

    private struct Snapshot: Codable {
        var clientId: String
        var conversationId: String
        var senderId: String
        var kind: String
        var filePath: String?
        var contentType: String
        var name: String
        var sizeBytes: Int
        var text: String
        var replyTo: String?
        var state: State
        var mediaId: String?
    }

    private static let snapshotURL = OutgoingMessageFiles.directory
        .appendingPathComponent("queue.json")

    private func persist() {
        let snapshots = items.map {
            Snapshot(clientId: $0.clientId, conversationId: $0.conversationId, senderId: $0.senderId,
                     kind: $0.kind.wireValue, filePath: $0.fileURL?.path, contentType: $0.contentType,
                     name: $0.name, sizeBytes: $0.sizeBytes, text: $0.text, replyTo: $0.replyTo,
                     state: $0.state, mediaId: $0.mediaId)
        }
        guard let data = try? JSONEncoder().encode(snapshots) else { return }
        try? data.write(to: Self.snapshotURL, options: .atomic)
    }

    /// An item still `uploading` or `sending` when the app died is marked
    /// failed, so its bubble offers the retry rather than spinning forever.
    private func recoverFromPreviousRun() {
        guard let data = try? Data(contentsOf: Self.snapshotURL),
              let snapshots = try? JSONDecoder().decode([Snapshot].self, from: data)
        else { return }
        items = snapshots.compactMap { snapshot in
            guard let path = snapshot.filePath,
                  FileManager.default.fileExists(atPath: path) else { return nil }
            var item = Item(
                clientId: snapshot.clientId,
                conversationId: snapshot.conversationId,
                senderId: snapshot.senderId,
                kind: MessageKind(raw: snapshot.kind),
                fileURL: URL(fileURLWithPath: path),
                contentType: snapshot.contentType,
                name: snapshot.name,
                sizeBytes: snapshot.sizeBytes,
                text: snapshot.text,
                replyTo: snapshot.replyTo
            )
            item.mediaId = snapshot.mediaId
            item.state = snapshot.state == .done ? .done : .failed
            return item
        }
        items.removeAll { $0.state == .done }
    }
}

private struct MessageUploadQueueKey: @preconcurrency EnvironmentKey {
    @MainActor static let defaultValue = MessageUploadQueue.shared
}

extension EnvironmentValues {
    var messageUploadQueue: MessageUploadQueue {
        get { self[MessageUploadQueueKey.self] }
        set { self[MessageUploadQueueKey.self] = newValue }
    }
}
