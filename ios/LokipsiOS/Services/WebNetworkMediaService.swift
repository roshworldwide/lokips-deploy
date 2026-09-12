import Foundation

/// Client-side gates for Web Network media, mirroring the server's exactly.
///
/// The spec is explicit that the client checks the same things but "a client
/// is not a trust boundary" — these exist so the user hears "Video is too big"
/// before 25 MB leaves the phone, not so the server can skip its own check.
/// The messages are the server's, verbatim, so both paths read the same.
enum MediaGate {
    static let imageExtensions: Set<String> = ["jpg", "jpeg", "png", "webp"]
    static let videoExtensions: Set<String> = ["mp4", "mov"]
    static let maxImageBytes = 5 * 1024 * 1024
    static let maxVideoBytes = 25 * 1024 * 1024
    /// Formats the server doesn't take but the normaliser turns into JPEG
    /// (what an iPhone shoots by default).
    static let normalisableImageExtensions: Set<String> = ["heic", "heif"]
    /// How big an image file the client will read into memory to normalise
    /// before giving up with the oversize message.
    static let maxImageReadBytes = 30 * 1024 * 1024

    static let unsupportedMessage = "Only MP4/MOV videos or JPG/PNG/WebP images work."
    static let imageTooBigMessage = "Image is too big. Max 5MB. Try compressing it."
    static let videoTooBigMessage = "Video is too big. Max 25MB. Try compressing it."

    enum Verdict: Equatable {
        case ok(MediaKind)
        case rejected(String)
    }

    /// `ext` is the lowercase extension without the dot.
    static func check(ext: String, byteCount: Int) -> Verdict {
        let e = ext.lowercased()
        if imageExtensions.contains(e) {
            return byteCount > maxImageBytes ? .rejected(imageTooBigMessage) : .ok(.image)
        }
        if videoExtensions.contains(e) {
            return byteCount > maxVideoBytes ? .rejected(videoTooBigMessage) : .ok(.video)
        }
        return .rejected(unsupportedMessage)
    }

    /// The MIME type the multipart part is labelled with. The server keys on
    /// the extension, but a truthful label costs nothing.
    static func mime(forExt ext: String) -> String {
        switch ext.lowercased() {
        case "jpg", "jpeg": return "image/jpeg"
        case "png":         return "image/png"
        case "webp":        return "image/webp"
        case "mp4":         return "video/mp4"
        case "mov":         return "video/quicktime"
        default:            return "application/octet-stream"
        }
    }

    /// The question as the server will count it. Zod's `.max(500)` counts
    /// UTF-16 code units (a JS string's `length`), not grapheme clusters —
    /// `String.prefix(500)` would let a 500-emoji question through at ~1000
    /// units and turn the whole analysis into a validation 400. Cut on a
    /// character boundary so the text never ends mid-glyph.
    static func serverQuery(_ raw: String?, utf16Limit: Int = 500) -> String? {
        guard let trimmed = raw?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty else { return nil }
        guard trimmed.utf16.count > utf16Limit else { return trimmed }
        var out = ""
        var units = 0
        for ch in trimmed {
            let n = String(ch).utf16.count
            if units + n > utf16Limit { break }
            out.append(ch)
            units += n
        }
        return out.isEmpty ? nil : out
    }

    /// Monthly plan limits, for display only. `usageRemaining` from the
    /// server is what the app acts on.
    static func monthlyLimit(for tier: SubscriptionTier) -> (videos: Int, images: Int) {
        switch tier {
        case .free:       return (5, 10)
        case .portfolio:  return (15, 50)
        case .bureaucrat: return (50, 200)
        }
    }
}

/// `POST /web-network/upload-media` and `POST /web-network/analyze-media`.
struct WebNetworkMediaService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    /// Upload the bytes. Multipart, field `file`; the server returns where it
    /// put them and when it will delete them (24h).
    func upload(data: Data, filename: String, mime: String) async throws -> MediaUploadResponse {
        try await client.uploadMultipart(
            path: "web-network/upload-media",
            fileData: data,
            filename: filename,
            mime: mime,
            as: MediaUploadResponse.self
        )
    }

    /// Ask for the guide. The server runs two model calls with a retry each
    /// before it answers, so this can sit silent for well over a minute —
    /// hence the explicit timeout, comfortably above the server's own budget
    /// (45s Grok + 25s OpenAI, each retried once).
    func analyze(mediaUrl: String, kind: MediaKind, userQuery: String?) async throws -> MediaAnalysisResult {
        struct Body: Encodable {
            let mediaUrl: String
            let mediaType: String
            let userQuery: String?
        }
        return try await client.request(
            Endpoint(
                path: "/web-network/analyze-media",
                method: .POST,
                body: Body(
                    mediaUrl: mediaUrl,
                    mediaType: kind.rawValue,
                    // The server caps userQuery at 500; cut it here rather
                    // than lose the whole analysis to a validation 400.
                    userQuery: MediaGate.serverQuery(userQuery)
                ),
                timeout: 180
            ),
            as: MediaAnalysisResult.self
        )
    }
}

// MARK: - Failure → what the user can do

/// A failed media search: the message to show and the action that can
/// actually help. Every server message is shown verbatim (the spec wrote
/// them to be); the action is what differs.
///
///   403 plan limit             → Upgrade (+ Try again for after upgrading)
///   429 / 502 / offline        → Try again (same upload, no re-pick)
///   400 expired / not found    → Try again, which re-uploads the kept bytes
///   400 content flagged, zod   → Attach another — the same file can't pass
///   client gate / unreadable   → Attach another
struct MediaFailure: Equatable {
    enum Action: Equatable {
        case upgrade
        case retry
        case reattach
    }

    let message: String
    let action: Action
    let status: Int?
    /// The server no longer has the upload (24h expiry or not this user's):
    /// a retry must upload again instead of reusing `mediaUrl`.
    let uploadGone: Bool

    static let genericMessage = "Analysis failed. Try again in a moment."

    /// A failure that happened on the phone, before any request.
    static func local(_ message: String) -> MediaFailure {
        MediaFailure(message: message, action: .reattach, status: nil, uploadGone: false)
    }

    static func from(_ error: Error) -> MediaFailure {
        guard let api = error as? APIError else {
            return MediaFailure(message: genericMessage, action: .retry, status: nil, uploadGone: false)
        }
        switch api {
        case .validation(let fields):
            return MediaFailure(message: fields.first?.message ?? genericMessage,
                                action: .reattach, status: 400, uploadGone: false)
        case .forbidden(let message, _):
            return MediaFailure(message: message, action: .upgrade, status: 403, uploadGone: false)
        case .rateLimited:
            return MediaFailure(message: api.errorDescription ?? genericMessage,
                                action: .retry, status: 429, uploadGone: false)
        case .server(let code, let message, _):
            if code == 400 {
                // "Upload not found or expired. Please attach the file again."
                // The bytes are still on the phone, so a retry that re-uploads
                // spares the user the re-pick the message asks for.
                let gone = message.localizedCaseInsensitiveContains("expired")
                    || message.localizedCaseInsensitiveContains("not found")
                return MediaFailure(message: message, action: gone ? .retry : .reattach,
                                    status: 400, uploadGone: gone)
            }
            return MediaFailure(message: message, action: .retry, status: code, uploadGone: false)
        case .network, .decoding, .invalidResponse:
            return MediaFailure(message: api.errorDescription ?? genericMessage,
                                action: .retry, status: nil, uploadGone: false)
        case .unauthorized, .invalidCredentials, .notFound, .conflict:
            return MediaFailure(message: api.errorDescription ?? genericMessage,
                                action: .reattach, status: nil, uploadGone: false)
        }
    }
}
