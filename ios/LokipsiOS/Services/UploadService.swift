import Foundation
#if canImport(UIKit)
import UIKit
#endif
#if canImport(AVFoundation)
import AVFoundation
#endif

struct UploadService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    func upload(data: Data, filename: String, mime: String) async throws -> UploadResponse {
        let response = try await client.upload(fileData: data, filename: filename, mime: mime)
        // Media spec §2 — remember what this turned out to be, so `PostService`
        // can attach it when the post is actually created. For images these are
        // the server's own measurements of the bytes, not a guess of ours. A
        // response with no dimensions is simply not recorded.
        await MediaMetaCache.shared.remember(response: response)
        return response
    }

    #if canImport(AVFoundation)
    /// Upload a video, recording its shape and duration.
    ///
    /// Media spec §2. The backend cannot read a container without a demuxer, so
    /// unlike an image, a clip's dimensions and duration have to come from here.
    /// `naturalSize` is pre-rotation, so the track transform is applied before
    /// measuring — skipping it reports a portrait clip as landscape.
    func uploadVideo(data: Data, filename: String, mime: String, asset: AVAsset?) async throws -> UploadResponse {
        let response = try await upload(data: data, filename: filename, mime: mime)
        guard let asset else { return response }
        guard let track = try? await asset.loadTracks(withMediaType: .video).first else { return response }
        guard let size = try? await track.load(.naturalSize),
              let transform = try? await track.load(.preferredTransform) else { return response }
        let oriented = size.applying(transform)
        let w = Int(abs(oriented.width).rounded())
        let h = Int(abs(oriented.height).rounded())
        guard w > 0, h > 0 else { return response }
        let seconds = (try? await asset.load(.duration).seconds).flatMap { $0.isFinite && $0 > 0 ? $0 : nil }
        await MediaMetaCache.shared.remember(
            url: response.url,
            meta: MediaMeta(width: w, height: h, duration: seconds)
        )
        return response
    }
    #endif

    #if canImport(UIKit)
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
