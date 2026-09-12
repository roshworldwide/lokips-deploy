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
        let trimmed = userQuery?.trimmingCharacters(in: .whitespacesAndNewlines)
        return try await client.request(
            Endpoint(
                path: "/web-network/analyze-media",
                method: .POST,
                body: Body(
                    mediaUrl: mediaUrl,
                    mediaType: kind.rawValue,
                    // The server caps userQuery at 500; send nil rather than a
                    // 400 for an over-long question.
                    userQuery: (trimmed?.isEmpty == false) ? String(trimmed!.prefix(500)) : nil
                ),
                timeout: 180
            ),
            as: MediaAnalysisResult.self
        )
    }
}
