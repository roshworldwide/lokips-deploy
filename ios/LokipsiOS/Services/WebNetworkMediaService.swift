import Foundation

enum MediaGate {
    static let imageExtensions: Set<String> = ["jpg", "jpeg", "png", "webp"]
    static let videoExtensions: Set<String> = ["mp4", "mov"]
    static let maxImageBytes = 5 * 1024 * 1024
    static let maxVideoBytes = 25 * 1024 * 1024
    static let normalisableImageExtensions: Set<String> = ["heic", "heif"]
    static let maxImageReadBytes = 30 * 1024 * 1024

    static let unsupportedMessage = "Only MP4/MOV videos or JPG/PNG/WebP images work."
    static let imageTooBigMessage = "Image is too big. Max 5MB. Try compressing it."
    static let videoTooBigMessage = "Video is too big. Max 25MB. Try compressing it."

    enum Verdict: Equatable {
        case ok(MediaKind)
        case rejected(String)
    }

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

}

struct WebNetworkMediaService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    func upload(data: Data, filename: String, mime: String) async throws -> MediaUploadResponse {
        try await client.uploadMultipart(
            path: "web-network/upload-media",
            fileData: data,
            filename: filename,
            mime: mime,
            as: MediaUploadResponse.self
        )
    }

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
                    userQuery: MediaGate.serverQuery(userQuery)
                ),
                timeout: 180
            ),
            as: MediaAnalysisResult.self
        )
    }
}

struct MediaFailure: Equatable {
    enum Action: Equatable {
        case upgrade
        case retry
        case reattach
    }

    let message: String
    let action: Action
    let uploadGone: Bool

    static let genericMessage = "Analysis failed. Try again in a moment."

    static func local(_ message: String) -> MediaFailure {
        MediaFailure(message: message, action: .reattach, uploadGone: false)
    }

    static func from(_ error: Error) -> MediaFailure {
        guard let api = error as? APIError else {
            return MediaFailure(message: genericMessage, action: .retry, uploadGone: false)
        }
        switch api {
        case .validation(let fields):
            return MediaFailure(message: fields.first?.message ?? genericMessage, action: .reattach, uploadGone: false)
        case .forbidden(let message, _):
            return MediaFailure(message: message, action: .upgrade, uploadGone: false)
        case .rateLimited:
            return MediaFailure(message: api.errorDescription ?? genericMessage, action: .retry, uploadGone: false)
        case .server(let code, let message, _):
            if code == 400 {
                let gone = message.localizedCaseInsensitiveContains("expired")
                    || message.localizedCaseInsensitiveContains("not found")
                return MediaFailure(message: message, action: gone ? .retry : .reattach, uploadGone: gone)
            }
            return MediaFailure(message: message, action: .retry, uploadGone: false)
        case .network, .decoding, .invalidResponse:
            return MediaFailure(message: api.errorDescription ?? genericMessage, action: .retry, uploadGone: false)
        case .unauthorized, .invalidCredentials, .notFound, .conflict:
            return MediaFailure(message: api.errorDescription ?? genericMessage, action: .reattach, uploadGone: false)
        }
    }
}
