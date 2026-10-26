import Foundation

/// Every string the composer shows (A14), in one place. Sentence case, plain,
/// English, no emoji anywhere.
enum MessagesCopy {

    static let fieldPlaceholder = "Message"

    // The plus sheet
    static let photo = "Photo"
    static let video = "Video"
    static let file = "File"
    static let poll = "Poll"
    static let gif = "GIF"
    static let comingSoon = "Coming soon"

    static func pendingRequestHint(firstName: String) -> String {
        "You can send photos, videos, voice messages, files and polls once \(firstName) accepts your request."
    }

    // Camera
    static let cameraHint = "Tap for photo, hold for video"
    static let retake = "Retake"
    static let addACaption = "Add a caption"
    static func recipient(_ firstName: String) -> String { "To \(firstName)" }
    static let discardPhotoTitle = "Discard photo?"
    static let discardVideoTitle = "Discard video?"
    static let discard = "Discard"
    static let keep = "Keep"

    // Voice
    static let slideToCancel = "Slide to cancel"
    /// A14's wording for the hold that no longer exists: recording is tap to
    /// start, tap to send since 2026-10-25. Kept because the old bar still
    /// shows it when `messages_composer_v2` is off.
    static let holdToRecord = "Hold to record, release to send."
    /// Under a second, so there was nothing to send.
    static let voiceTooShort = "That recording was too short."
    static let voiceCapReached = "Voice messages can be up to 10 minutes."
    static let voiceInterrupted = "Recording stopped. Send it or delete it."
    static func recordingStatus(firstName: String) -> String { "\(firstName) is recording…" }
    static func typingStatus(firstName: String) -> String { "\(firstName) is typing…" }

    // Video limits
    static func videoTooBig(size: String) -> String {
        "This video is \(size). Videos can be up to 200 MB."
    }
    static let videoTooLong = "Videos can be up to 10 minutes."

    // Files
    static let fileTypeRefused = "This file type can't be sent."
    static let fileTooBig = "Files can be up to 100 MB."
    static let fileChecking = "Checking file…"
    static let fileRemoved = "This file was removed for safety."
    static let fileCouldNotOpen = "Couldn't open this file."

    // Create poll
    static let createPoll = "Create poll"
    static let send = "Send"
    static let questionHeader = "QUESTION"
    static let askAQuestion = "Ask a question"
    static let optionsHeader = "OPTIONS"
    static func optionPlaceholder(_ n: Int) -> String { "Option \(n)" }
    static let addAnOption = "Add an option"
    static let allowMultipleAnswers = "Allow multiple answers"
    static func charactersLeft(_ n: Int) -> String { "\(n) left" }
    static let optionsMustDiffer = "Each option must be different."
    static let voteFailed = "Couldn't save your vote. Try again."
    static let discardPollTitle = "Discard this poll?"
    static let keepEditing = "Keep editing"

    // The poll card
    static let pollHeader = "POLL"
    static let selectOne = "Select one"
    static let selectOneOrMore = "Select one or more"
    static let noVotesYet = "No votes yet"
    static func votes(_ n: Int) -> String { n == 1 ? "1 vote" : "\(n) votes" }
    static let viewVotes = "View votes"
    static let pollEnded = "Poll ended"
    static let votesSheetTitle = "Votes"
    static let endPoll = "End poll"
    static let endPollConfirm = "End this poll? No one can vote after this."
    static let cancel = "Cancel"

    // Message requests (A3)
    static func requestTitle(name: String) -> String { "\(name) wants to message you" }
    static func requestBody(firstName: String) -> String {
        "Accept to reply. If you decline, the chat leaves your inbox until \(firstName) writes again. They won't be told."
    }
    static let accept = "Accept"
    static let decline = "Decline"
    static let declineConfirm = "Decline this request?"
    static let requestLabel = "Request"
    static let requestFailed = "Couldn't update this request. Try again."

    // Sending
    static let notSent = "Not sent. Tap to retry."

    // An older build's message
    static let unknownType = "This message needs the latest version of Lokips."
    static let update = "Update"

    // Permissions
    static let cameraOff = "Camera access is off. Turn it on in Settings to take photos and videos."
    static let micOff = "Microphone access is off. Turn it on in Settings to record voice messages."
    static let openSettings = "Open Settings"
    static let notNow = "Not now"

    // Previews outside the chat (A11)
    static func voicePreview(duration: String) -> String { "Voice message (\(duration))" }
    static func filePreview(name: String) -> String { "File: \(name)" }
    static func pollPreview(question: String) -> String { "Poll: \(question)" }
}
