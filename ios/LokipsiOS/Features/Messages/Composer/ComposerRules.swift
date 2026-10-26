import CoreGraphics
import Foundation
import SwiftUI

/// The decisions the bar, the mic gesture and Create poll make, as plain
/// functions — so they can be tested without standing up a chat (Part E).
enum ComposerRules {

    // MARK: The bar (A3)

    /// With text the camera hides and the mic becomes send. Spaces and line
    /// breaks on their own are not text.
    static func showsSendButton(draft: String) -> Bool {
        !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    static func showsCameraAndMic(draft: String) -> Bool {
        !showsSendButton(draft: draft)
    }

    /// Plus, camera and mic are shown at 40% while a message request is
    /// waiting to be accepted.
    static func attachmentOpacity(isPendingRequest: Bool) -> Double {
        isPendingRequest ? 0.4 : 1
    }

    // MARK: The mic gesture (A7)

    /// **The bar no longer uses this.** Recording became tap to start, tap
    /// to send on 2026-10-25, so there is no drag on the mic to classify.
    /// Kept because the rule itself is still the spec's, and Android's bar
    /// still holds to record — delete it here only when that changes too.
    enum VoiceGesture: Equatable {
        case recording
        case cancel
        case lock
    }

    /// Sideways past 120 pt cancels; up past 80 pt locks. Cancel is checked
    /// first: a finger that has gone far enough left has left the bar.
    static func voiceGesture(for translation: CGSize) -> VoiceGesture {
        if translation.width < -MessagesConstants.voiceCancelDistance { return .cancel }
        if translation.height < -MessagesConstants.voiceLockDistance { return .lock }
        return .recording
    }

    /// Under a second is discarded with the hint.
    static func isTooShort(_ seconds: TimeInterval) -> Bool {
        seconds < MessagesConstants.voiceMinSec
    }

    // MARK: Create poll (A9)

    /// The options that count — anything with words in it, trimmed.
    static func filledOptions(_ options: [String]) -> [String] {
        options.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
    }

    /// Same text ignoring case and the spaces at the ends. The first one of a
    /// set is fine; the ones after it are the duplicates.
    static func duplicateIndexes(in options: [String]) -> Set<Int> {
        var seen: Set<String> = []
        var duplicates: Set<Int> = []
        for (index, option) in options.enumerated() {
            let key = option.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            guard !key.isEmpty else { continue }
            if !seen.insert(key).inserted { duplicates.insert(index) }
        }
        return duplicates
    }

    /// Send is enabled only with a question and at least two different,
    /// non-empty options. Empty rows are ignored.
    static func canSendPoll(question: String, options: [String]) -> Bool {
        guard !question.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return false }
        let unique = Set(filledOptions(options).map { $0.lowercased() })
        return unique.count >= MessagesConstants.pollOptionsMin
    }

    /// What is actually sent: trimmed, de-duplicated, in order, capped at 12.
    static func sendableOptions(_ options: [String]) -> [String] {
        var seen: Set<String> = []
        var out: [String] = []
        for option in filledOptions(options) where seen.insert(option.lowercased()).inserted {
            out.append(option)
        }
        return Array(out.prefix(MessagesConstants.pollOptionsMax))
    }
}

/// Keeps a scroll view pinned to its bottom edge as its content grows, where
/// the OS can do it for us.
///
/// A chat's height changes under it constantly — images decode, a shared card
/// measures itself, the typing line appears. iOS 18 can hold the bottom
/// anchor through all of that; on iOS 17 `ConversationView.pinToBottom` does
/// it by hand instead.
struct BottomAnchorOnGrowth: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 18.0, *) {
            content.defaultScrollAnchor(.bottom, for: .sizeChanges)
        } else {
            content
        }
    }
}
