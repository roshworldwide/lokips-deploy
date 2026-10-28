import Foundation
import UniformTypeIdentifiers

/// Picking, checking and opening files (A8, B5).
enum FileAttachments {

    /// What `.fileImporter` is allowed to show. Some providers report broad
    /// types, so the extension is checked again after picking.
    static var allowedContentTypes: [UTType] {
        var types: [UTType] = [
            .pdf, .rtf, .plainText, .commaSeparatedText, .zip,
            .jpeg, .png, .heic, .webP,
            .mp3, .mpeg4Audio, .wav, .mpeg4Movie, .quickTimeMovie,
        ]
        for ext in ["doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "md"] {
            if let type = UTType(filenameExtension: ext) { types.append(type) }
        }
        return types
    }

    /// Nil when the file can be sent; otherwise the A14 line to show.
    static func refusal(name: String, sizeBytes: Int) -> String? {
        let ext = (name as NSString).pathExtension.lowercased()
        guard MessagesConstants.allowedFileExtensions.contains(ext) else {
            return MessagesCopy.fileTypeRefused
        }
        guard sizeBytes <= MessagesConstants.fileMaxBytes else {
            return MessagesCopy.fileTooBig
        }
        return nil
    }

    /// Reads the picked file in: the security-scoped resource is opened only
    /// long enough to copy it into `Caches/OutgoingMessages/`.
    static func take(_ picked: URL) throws -> (url: URL, name: String, sizeBytes: Int) {
        let scoped = picked.startAccessingSecurityScopedResource()
        defer { if scoped { picked.stopAccessingSecurityScopedResource() } }
        let name = picked.lastPathComponent
        let copied = try OutgoingMessageFiles.take(picked, suggestedName: name)
        let size = (try? copied.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
        return (copied, name, size)
    }

    static func mimeType(for name: String) -> String {
        let ext = (name as NSString).pathExtension.lowercased()
        if let type = UTType(filenameExtension: ext)?.preferredMIMEType { return type }
        return "application/octet-stream"
    }

    // MARK: Downloading (C5)

    /// Where a downloaded file is kept, so a second tap opens it straight away.
    static func localURL(messageId: String, name: String) -> URL {
        let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("MessageFiles/\(messageId)", isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder.appendingPathComponent(name.isEmpty ? "file" : name)
    }

    enum DownloadError: Error, Equatable {
        /// 409 — the server is still checking it.
        case checking
        /// 410 — removed after the scan found something.
        case removed
        case failed

        var message: String {
            switch self {
            case .checking: return MessagesCopy.fileChecking
            case .removed: return MessagesCopy.fileRemoved
            case .failed: return MessagesCopy.fileCouldNotOpen
            }
        }
    }

    /// Downloads with the app's session, which follows the 302 to the signed
    /// URL. A file already on the device is returned without a request.
    static func download(
        conversationId: String,
        messageId: String,
        name: String,
        progress: @escaping @Sendable (Double) -> Void
    ) async -> Result<URL, DownloadError> {
        let destination = localURL(messageId: messageId, name: name)
        if FileManager.default.fileExists(atPath: destination.path) {
            return .success(destination)
        }
        let endpoint = MessageComposerService().fileDownloadURL(
            conversationId: conversationId, messageId: messageId
        )
        var request = URLRequest(url: endpoint)
        if let token = await TokenStore.shared.read() {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        progress(0.05)
        guard let (temp, response) = try? await URLSession.shared.download(for: request) else {
            return .failure(.failed)
        }
        switch (response as? HTTPURLResponse)?.statusCode ?? 0 {
        case 200..<300:
            break
        case 409:
            return .failure(.checking)
        case 410:
            return .failure(.removed)
        default:
            return .failure(.failed)
        }
        try? FileManager.default.removeItem(at: destination)
        guard (try? FileManager.default.moveItem(at: temp, to: destination)) != nil else {
            return .failure(.failed)
        }
        progress(1)
        return .success(destination)
    }
}
