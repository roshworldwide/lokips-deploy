import Foundation

/// A picked clip written to disk for the moment it takes to measure it.
///
/// `UploadService.uploadVideo` needs an `AVAsset` to read the clip's shape —
/// the backend has no demuxer, so dimensions and duration can only come from
/// the client (media spec §2) — and an `AVAsset` needs a file. Both composers
/// write one, so the writing lives here rather than twice.
enum MediaScratchFile {
    /// The clip on disk, or nil if it couldn't be written. **The caller
    /// removes it** once the upload is done.
    static func write(_ data: Data, fileExtension: String) async -> URL? {
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("lokips-clip-\(UUID().uuidString).\(fileExtension)")
        // Off the main thread: a clip is up to 200 MB, and writing it there
        // stalls typing while the upload starts.
        let written = await Task.detached(priority: .userInitiated) {
            (try? data.write(to: url)) != nil
        }.value
        return written ? url : nil
    }

    static func remove(_ url: URL?) {
        guard let url else { return }
        try? FileManager.default.removeItem(at: url)
    }
}
