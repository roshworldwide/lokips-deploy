import Foundation
#if canImport(UIKit)
import UIKit
#endif

struct UploadService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    /// Upload arbitrary file data + return the public URL the backend
    /// returns. Used by composer (image/video), edit profile (avatar/banner),
    /// messages (media + doc).
    func upload(data: Data, filename: String, mime: String) async throws -> UploadResponse {
        try await client.upload(fileData: data, filename: filename, mime: mime)
    }

    #if canImport(UIKit)
    /// Convenience: resize a UIImage to max 2048px on its longer edge, encode
    /// as JPEG (0.85 quality), upload. Returns the full UploadResponse so
    /// callers can grab the public URL from `response.url`.
    ///
    /// Resizing saves enormous bandwidth: a fresh iPhone photo is ~5–8 MB;
    /// after resize + JPEG it's ~300 KB without visible quality loss.
    func uploadImage(_ image: UIImage, quality: CGFloat = 0.85) async throws -> UploadResponse {
        let resized = resize(image, maxLongEdge: 2048)
        guard let jpeg = resized.jpegData(compressionQuality: quality) else {
            throw APIError.server(statusCode: 0, message: "Couldn't encode image", requestId: nil)
        }
        let filename = "upload-\(Int(Date().timeIntervalSince1970)).jpg"
        return try await upload(data: jpeg, filename: filename, mime: "image/jpeg")
    }

    private func resize(_ image: UIImage, maxLongEdge: CGFloat) -> UIImage {
        let size = image.size
        let longest = max(size.width, size.height)
        guard longest > maxLongEdge else { return image }
        let scale = maxLongEdge / longest
        let target = CGSize(width: size.width * scale, height: size.height * scale)
        let renderer = UIGraphicsImageRenderer(size: target)
        return renderer.image { _ in
            image.draw(in: CGRect(origin: .zero, size: target))
        }
    }
    #endif
}
