import Foundation

@MainActor
final class VideoEventTracker {
    static let shared = VideoEventTracker()

    private var started: Set<String> = []
    private var watched3s: Set<String> = []
    private var completed: Set<String> = []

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

    func forget(reelIds: Set<String>) {
        started.subtract(reelIds)
        watched3s.subtract(reelIds)
        completed.subtract(reelIds)
    }
}
