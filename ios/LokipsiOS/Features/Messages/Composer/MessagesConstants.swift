import Foundation

/// Every limit in the composer spec (A13), in one place so they can be changed
/// in one place. The Android file holds the same numbers.
enum MessagesConstants {

    // MARK: Photos

    static let photoMaxLongSidePx: CGFloat = 2160
    static let photoJPEGQuality: CGFloat = 0.8

    // MARK: Camera

    static let cameraVideoMaxSec: TimeInterval = 60
    /// The export preset the camera's clips are re-encoded to: 720p, 30 fps.
    static let cameraVideoHeight = 720
    static let cameraVideoFPS = 30
    /// Hold this long before a shutter press turns into a video recording.
    static let cameraHoldToRecordDelay: TimeInterval = 0.3
    /// The last stretch of a camera recording counts down.
    static let cameraCountdownFromSec: TimeInterval = 10
    static let cameraMaxZoom: CGFloat = 10

    // MARK: The picker

    static let pickerMaxItems = 10
    static let videoMaxBytes = 200 * 1024 * 1024
    static let videoMaxSec: TimeInterval = 600

    // MARK: Voice

    static let voiceMinSec: TimeInterval = 1
    static let voiceMaxSec: TimeInterval = 600
    /// From here on the timer turns red.
    static let voiceWarnFromSec: TimeInterval = 590
    static let voiceSampleRate: Double = 44_100
    static let voiceBitRate = 64_000
    static let voiceChannels = 1
    /// 20 level readings a second while recording.
    static let voiceMeterHz: Double = 20
    /// Anything at or below this many dB reads as silence.
    static let voiceSilenceFloorDB: Float = -50
    /// What is sent with the message, so the bubble draws without the audio.
    static let voiceWaveformBars = 64
    /// How much of the waveform the live recording row shows.
    static let voiceLiveBars = 40
    /// Recording starts this long after touch-down, so a tap is not a recording.
    static let voiceHoldDelay: TimeInterval = 0.1
    /// Sideways past this cancels; upwards past this locks.
    static let voiceCancelDistance: CGFloat = 120
    static let voiceLockDistance: CGFloat = 80
    /// The LRU cap on downloaded voice messages.
    static let voiceCacheMaxBytes: Int64 = 100 * 1024 * 1024

    // MARK: Files

    static let fileMaxBytes = 100 * 1024 * 1024
    /// A8, lower case, no dot. The server checks the same list again.
    static let allowedFileExtensions: Set<String> = [
        "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx",
        "odt", "ods", "odp", "rtf", "txt", "csv", "md", "zip",
        "jpg", "jpeg", "png", "heic", "webp",
        "mp3", "m4a", "wav", "mp4", "mov",
    ]
    /// Files over this go on the background session, so they survive a switch
    /// to another app.
    static let backgroundUploadThresholdBytes = 10 * 1024 * 1024

    // MARK: Polls

    static let pollQuestionMax = 200
    static let pollOptionsMin = 2
    static let pollOptionsMax = 12
    static let pollOptionMax = 100
    /// A field shows its counter only in its last stretch.
    static let fieldCounterShowsFromRemaining = 20
    /// Avatars shown on a poll option before it is just a count.
    static let pollOptionAvatars = 3

    // MARK: Misc

    /// The caption field uses the chat's existing maximum for a text message.
    static let captionMax = 2000
    /// How long the "couldn't save your vote" line stays under a poll card.
    static let pollErrorVisibleSec: TimeInterval = 3
    /// The crossfade between the camera + mic pair and the send circle.
    static let sendSwapAnimationSec: TimeInterval = 0.15
    /// Bar buttons, and every other control the spec sizes.
    static let tapTarget: CGFloat = 44
    static let circleButton: CGFloat = 40
}
