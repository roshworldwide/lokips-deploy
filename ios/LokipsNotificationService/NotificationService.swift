import Foundation
import UserNotifications

/// Runs as a push reaches the phone — with the app closed too. For a message
/// push it posts the push's delivery receipt (`DeliveryReceipt`), so the
/// sender's second tick appears as soon as the phone has the message instead
/// of when the recipient next opens Lokips. The notification itself is shown
/// exactly as it arrived; the receipt is never allowed to hold it up for
/// longer than `timeout`.
///
/// The receipt is its own grant (signed by the server for this conversation
/// and this account), so the extension needs no login, keychain or app group.
final class NotificationService: UNNotificationServiceExtension, @unchecked Sendable {
    private static let timeout: TimeInterval = 8

    private let lock = NSLock()
    private var contentHandler: ((UNNotificationContent) -> Void)?
    private var content: UNNotificationContent?
    private var task: URLSessionDataTask?

    override func didReceive(
        _ request: UNNotificationRequest,
        withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void
    ) {
        lock.withLock {
            self.contentHandler = contentHandler
            self.content = request.content
        }
        guard let base = Self.apiBaseURL,
              let url = DeliveryReceipt.url(from: request.content.userInfo, base: base) else {
            finish()
            return
        }
        var post = URLRequest(url: url, timeoutInterval: Self.timeout)
        post.httpMethod = "POST"
        let task = URLSession.shared.dataTask(with: post) { [weak self] _, _, _ in self?.finish() }
        lock.withLock { self.task = task }
        task.resume()
    }

    /// iOS is about to stop the extension: show the notification as it came.
    override func serviceExtensionTimeWillExpire() {
        let task = lock.withLock { self.task }
        task?.cancel()
        finish()
    }

    /// Hands the notification back once, whichever of the request finishing
    /// and the time running out comes first.
    private func finish() {
        let (handler, content) = lock.withLock { () -> (((UNNotificationContent) -> Void)?, UNNotificationContent?) in
            defer { contentHandler = nil }
            return (contentHandler, self.content)
        }
        guard let handler, let content else { return }
        handler(content)
    }

    /// The same API the app talks to: `LokipsAPIBaseURL`, from `API_BASE_URL`.
    private static let apiBaseURL: URL? = {
        guard let raw = Bundle.main.object(forInfoDictionaryKey: "LokipsAPIBaseURL") as? String else { return nil }
        return URL(string: raw)
    }()
}
