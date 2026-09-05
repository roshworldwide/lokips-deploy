import Foundation

/// Turns a stream of playback progress into the spec's four playback events,
/// each fired at most once per reel.
///
/// The player reports progress four times a second, so every one of these
/// would otherwise fire dozens of times per video. `video_watched_3s` is also
/// defined in seconds while the player reports a fraction, so it needs the
/// duration to be meaningful — 3 seconds of a 10s clip and of a 10-minute one
/// are very different fractions.
///
/// Reels loop (`AVPlayerItemDidPlayToEndTime` seeks back to zero), which is
/// why completion is latched rather than re-fired on every lap.
@MainActor
final class VideoEventTracker {
    static let shared = VideoEventTracker()

    private var started: Set<String> = []
    private var watched3s: Set<String> = []
    private var completed: Set<String> = []

    /// Spec: "Reached end or >= 95%".
    private let completionFraction = 0.95
    private let watchedSeconds = 3.0

    func progress(reelId: String, fraction: Double, duration: Double) {
        guard duration > 0 else { return }

        if !started.contains(reelId), fraction > 0 {
            started.insert(reelId)
            Task { await Analytics.shared.track(.videoStarted, ["video_id": .string(reelId)]) }
        }
        if !watched3s.contains(reelId), fraction * duration >= watchedSeconds {
            watched3s.insert(reelId)
            Task { await Analytics.shared.track(.videoWatched3s, ["video_id": .string(reelId)]) }
        }
        if !completed.contains(reelId), fraction >= completionFraction {
            completed.insert(reelId)
            Task {
                await Analytics.shared.track(.videoCompleted, [
                    "video_id": .string(reelId),
                    "duration_sec": .int(Int(duration.rounded())),
                ])
            }
        }
    }

    /// Drop state for reels no longer on screen so a session-long scroll does
    /// not grow these sets without bound.
    func forget(reelIds: Set<String>) {
        started.subtract(reelIds)
        watched3s.subtract(reelIds)
        completed.subtract(reelIds)
    }
}
