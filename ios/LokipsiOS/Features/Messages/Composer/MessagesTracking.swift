import Foundation

/// The D1 events, in one place, so every call site buckets the same way and
/// nothing that shouldn't leave the device can be added by accident:
/// `conversation_id` and the listed properties only — never message text, a
/// caption, a poll's words, a file name or anyone else's user id.
enum MessagesTracking {

    static func plusOpened(conversationId: String) {
        Task { await Analytics.shared.track(.composerPlusOpened, [
            "conversation_id": .string(conversationId),
        ]) }
    }

    static func optionTapped(conversationId: String, option: AttachmentSheet.Option, enabled: Bool) {
        Task { await Analytics.shared.track(.composerOptionTapped, [
            "conversation_id": .string(conversationId),
            "option": .string(option.rawValue),
            "enabled": .bool(enabled),
        ]) }
    }

    static func cameraOpened(conversationId: String) {
        Task { await Analytics.shared.track(.cameraOpened, [
            "conversation_id": .string(conversationId),
        ]) }
    }

    static func cameraCaptured(conversationId: String, isVideo: Bool, duration: Double) {
        var props: [String: AnalyticsValue] = [
            "conversation_id": .string(conversationId),
            "kind": .string(isVideo ? "video" : "photo"),
        ]
        if isVideo { props["duration_bucket"] = .string(cameraDurationBucket(duration)) }
        Task { await Analytics.shared.track(.cameraCaptured, props) }
    }

    static func pollComposerClosed(sent: Bool, optionCount: Int) {
        Task { await Analytics.shared.track(.pollComposerClosed, [
            "outcome": .string(sent ? "sent" : "discarded"),
            "option_count": .int(optionCount),
        ]) }
    }

    /// 0-10 / 10-30 / 30-60 s, for camera videos.
    static func cameraDurationBucket(_ seconds: Double) -> String {
        switch seconds {
        case ..<10: return "0-10"
        case ..<30: return "10-30"
        default: return "30-60"
        }
    }

    /// 0-10 / 10-30 / 30-60 / 60-300 / 300+ s, for recordings.
    static func voiceDurationBucket(_ seconds: Double) -> String {
        switch seconds {
        case ..<10: return "0-10"
        case ..<30: return "10-30"
        case ..<60: return "30-60"
        case ..<300: return "60-300"
        default: return "300+"
        }
    }
}
