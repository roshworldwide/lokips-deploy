#if DEBUG
import Foundation

/// Sample messages for SwiftUI previews only.
///
/// The whole file is behind `#if DEBUG`, so none of it exists in a build that
/// ships: no sample users, messages, polls or files ever reach a real chat.
enum MessagesPreviewFixtures {

    static let viewerId = "usr_preview_me"
    static let otherId = "usr_preview_them"
    static let conversationId = "cnv_preview"

    static func text(_ body: String, mine: Bool = false) -> Message {
        var message = base(kind: .text, mine: mine)
        message.body = body
        return message
    }

    static func voice(mine: Bool = false, seconds: Double = 12.4) -> Message {
        var message = base(kind: .voice, mine: mine)
        message.voice = VoiceInfo(
            mediaId: "med_preview_voice",
            status: "ready",
            url: "https://example.invalid/voice.m4a",
            durationSec: seconds,
            waveform: (0..<MessagesConstants.voiceWaveformBars).map { index in
                Int(40 + 45 * sin(Double(index) / 4).magnitude)
            }
        )
        message.fallbackText = "Voice message (0:12). Update Lokips to play it."
        return message
    }

    static func file(mine: Bool = false, scan: FileInfo.ScanStatus = .clean) -> Message {
        var message = base(kind: .file, mine: mine)
        message.file = FileInfo(
            mediaId: "med_preview_file",
            name: "Physics notes unit 3.pdf",
            ext: "pdf",
            mimeType: "application/pdf",
            sizeBytes: 2_457_600,
            scanStatus: scan
        )
        message.fallbackText = "File: Physics notes unit 3.pdf"
        return message
    }

    static func poll(mine: Bool = false, closed: Bool = false) -> Message {
        var message = base(kind: .poll, mine: mine)
        message.poll = PollInfo(
            id: "pol_preview",
            question: "Which day for the group project?",
            multiple: true,
            closed: closed,
            totalVoters: 8,
            options: [
                .init(id: "opt_1", text: "Saturday", votes: 3, mine: false, voters: [
                    .init(id: "usr_9", name: "Riya", handle: "riya"),
                    .init(id: "usr_4", name: "Arjun", handle: "arjun"),
                ]),
                .init(id: "opt_2", text: "Sunday", votes: 5, mine: true),
                .init(id: "opt_3", text: "Monday", votes: 0, mine: false),
            ]
        )
        message.fallbackText = "Poll: Which day for the group project?"
        return message
    }

    static func unknown() -> Message {
        var message = base(kind: .text, mine: false)
        message.type = .unknown("hologram")
        message.fallbackText = "Something new. Update Lokips to see it."
        return message
    }

    private static func base(kind: MessageKind, mine: Bool) -> Message {
        var message = Message(
            id: "msg_preview_\(kind.wireValue)_\(mine ? "mine" : "theirs")",
            conversationId: conversationId,
            senderId: mine ? viewerId : otherId,
            body: "",
            createdAt: 1_761_300_000_000,
            readAt: nil
        )
        message.type = kind
        return message
    }
}
#endif
