import Foundation
#if canImport(UIKit)
import UIKit
#endif

/// Uploads one file and reports its progress.
///
/// Always `uploadTask(with:fromFile:)` — never `Data` — so a 100 MB file never
/// sits in memory (B2). Two sessions: the app's normal one for small items,
/// and a background one (`com.lokips.ios.message-uploads`) for videos and
/// files over 10 MB, so they finish after the user switches apps.
final class MessageUploadSession: NSObject, @unchecked Sendable {

    static let backgroundIdentifier = "com.lokips.ios.message-uploads"

    static let foreground = MessageUploadSession(background: false)
    static let background = MessageUploadSession(background: true)

    /// Set by the app delegate when iOS wakes the app for finished background
    /// uploads, and called once the session says it has delivered them all.
    ///
    /// UIKit hands over a plain, non-`Sendable` closure, so it travels in a
    /// box that promises what UIKit already guarantees: it is set on the main
    /// thread and called on the main thread, once.
    final class CompletionBox: @unchecked Sendable {
        let run: () -> Void
        init(_ run: @escaping () -> Void) { self.run = run }
    }

    nonisolated(unsafe) static var backgroundCompletionHandler: CompletionBox?

    private let isBackground: Bool
    private let lock = NSLock()
    private var waiters: [Int: CheckedContinuation<Data, Error>] = [:]
    private var bodies: [Int: Data] = [:]
    private var progressHandlers: [Int: @Sendable (Double) -> Void] = [:]

    private lazy var session: URLSession = {
        let config: URLSessionConfiguration = isBackground
            ? .background(withIdentifier: Self.backgroundIdentifier)
            : .default
        if isBackground {
            config.isDiscretionary = false
            config.sessionSendsLaunchEvents = true
        }
        config.timeoutIntervalForRequest = 120
        config.timeoutIntervalForResource = 60 * 60
        return URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }()

    private init(background: Bool) {
        self.isBackground = background
        super.init()
    }

    /// Which session an item of this size and kind belongs on.
    static func session(forKind kind: MessageKind, sizeBytes: Int) -> MessageUploadSession {
        if kind == .video { return background }
        if sizeBytes >= MessagesConstants.backgroundUploadThresholdBytes { return background }
        return foreground
    }

    /// Sends `fileURL` and answers with the response body. Throws
    /// `APIError.server` for any non-2xx, so the caller sees the same errors
    /// as every other request in the app.
    func upload(
        fileURL: URL,
        to url: URL,
        method: String,
        headers: [String: String],
        progress: @escaping @Sendable (Double) -> Void
    ) async throws -> Data {
        var request = URLRequest(url: url)
        request.httpMethod = method
        for (k, v) in headers { request.setValue(v, forHTTPHeaderField: k) }

        return try await withCheckedThrowingContinuation { continuation in
            let task = session.uploadTask(with: request, fromFile: fileURL)
            lock.lock()
            waiters[task.taskIdentifier] = continuation
            progressHandlers[task.taskIdentifier] = progress
            lock.unlock()
            task.resume()
        }
    }

    private func finish(_ taskIdentifier: Int, with result: Result<Data, Error>) {
        lock.lock()
        let waiter = waiters.removeValue(forKey: taskIdentifier)
        bodies.removeValue(forKey: taskIdentifier)
        progressHandlers.removeValue(forKey: taskIdentifier)
        lock.unlock()
        switch result {
        case .success(let data): waiter?.resume(returning: data)
        case .failure(let error): waiter?.resume(throwing: error)
        }
    }
}

extension MessageUploadSession: URLSessionDataDelegate {

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        lock.lock()
        bodies[dataTask.taskIdentifier, default: Data()].append(data)
        lock.unlock()
    }

    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        didSendBodyData bytesSent: Int64,
        totalBytesSent: Int64,
        totalBytesExpectedToSend: Int64
    ) {
        guard totalBytesExpectedToSend > 0 else { return }
        lock.lock()
        let handler = progressHandlers[task.taskIdentifier]
        lock.unlock()
        handler?(min(1, Double(totalBytesSent) / Double(totalBytesExpectedToSend)))
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        lock.lock()
        let body = bodies[task.taskIdentifier] ?? Data()
        lock.unlock()

        if let error {
            finish(task.taskIdentifier, with: .failure((error as? URLError).map(APIError.network) ?? error))
            return
        }
        let status = (task.response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            let message = String(data: body, encoding: .utf8) ?? ""
            finish(task.taskIdentifier, with: .failure(
                APIError.server(statusCode: status, message: message, requestId: nil)
            ))
            return
        }
        finish(task.taskIdentifier, with: .success(body))
    }

    #if canImport(UIKit)
    func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
        let box = Self.backgroundCompletionHandler
        Self.backgroundCompletionHandler = nil
        DispatchQueue.main.async { box?.run() }
    }
    #endif
}

/// Builds a `multipart/form-data` body **on disk**, so the legacy
/// `POST /uploads` path can take a 100 MB file without holding it in memory.
enum MultipartFileBody {

    static func write(fileURL: URL, fieldName: String = "file", filename: String, mime: String)
        throws -> (url: URL, boundary: String)
    {
        let boundary = "Lokips-\(UUID().uuidString)"
        let safe = filename
            .replacingOccurrences(of: "\\", with: "")
            .replacingOccurrences(of: "\"", with: "'")
            .replacingOccurrences(of: "\r", with: " ")
            .replacingOccurrences(of: "\n", with: " ")

        let out = OutgoingMessageFiles.directory
            .appendingPathComponent("multipart-\(UUID().uuidString).tmp")
        FileManager.default.createFile(atPath: out.path, contents: nil)
        let handle = try FileHandle(forWritingTo: out)
        defer { try? handle.close() }

        var header = "--\(boundary)\r\n"
        header += "Content-Disposition: form-data; name=\"\(fieldName)\"; filename=\"\(safe)\"\r\n"
        header += "Content-Type: \(mime)\r\n\r\n"
        try handle.write(contentsOf: Data(header.utf8))

        let input = try FileHandle(forReadingFrom: fileURL)
        defer { try? input.close() }
        while let chunk = try input.read(upToCount: 1_048_576), !chunk.isEmpty {
            try handle.write(contentsOf: chunk)
        }
        try handle.write(contentsOf: Data("\r\n--\(boundary)--\r\n".utf8))
        return (out, boundary)
    }
}
