import Foundation

/// D3. On by default since the backend answers composer v2 (2026-10-24,
/// migration 063) — all but GIF, which stays reserved. Received messages of
/// every type always render, whatever these say — a flag only gates what this
/// account can *send*.
///
/// There is no remote flag service in the app yet, so each one reads a
/// `UserDefaults` key the staff build can flip, falling back to `defaultOn`.
/// When a real flag service arrives, only `isOn(_:)` changes.
enum MessagesFeatureFlags {

    enum Flag: String, CaseIterable {
        /// The new bar and plus sheet. Off shows today's bar.
        case composerV2 = "messages_composer_v2"
        /// The mic button.
        case voice = "messages_voice"
        /// The File row.
        case files = "messages_files"
        /// The Poll row.
        case polls = "messages_polls"
        /// The GIF row active. Stays off in this release.
        case gifEnabled = "messages_gif_enabled"
        /// A1 of `Lokips_Mentions_Previews_Ring_iOS.md`: "Sent a clip by
        /// @handle" in the conversation list. Off keeps today's lines.
        case sharePreviewsV2 = "messages_share_previews_v2"
        /// The WhatsApp-style long-press overlay. Off keeps today's action
        /// sheet (`Lokips_Message_Actions_Reactions_iOS.md` D2).
        case actionsV2 = "messages_actions_v2"
        /// The reaction bar inside that overlay. Pills on bubbles always
        /// render, so everyone sees reactions others made.
        case reactions = "messages_reactions"

        /// What a build ships with when nothing has been flipped.
        ///
        /// The composer's are on since the backend answers them; the two
        /// message-actions flags are off until the reactions endpoints exist
        /// (`docs/message-reactions-backend-todo.md`).
        var defaultOn: Bool {
            switch self {
            case .gifEnabled, .actionsV2, .reactions: return false
            default: return true
            }
        }
    }

    static func isOn(_ flag: Flag) -> Bool {
        (UserDefaults.standard.object(forKey: flag.rawValue) as? Bool) ?? flag.defaultOn
    }

    /// Staff builds and the tests flip them here.
    static func set(_ flag: Flag, _ on: Bool) {
        UserDefaults.standard.set(on, forKey: flag.rawValue)
    }

    static var composerV2: Bool { isOn(.composerV2) }
    static var voice: Bool { isOn(.voice) }
    static var files: Bool { isOn(.files) }
    static var polls: Bool { isOn(.polls) }
    static var gif: Bool { isOn(.gifEnabled) }
    static var sharePreviewsV2: Bool { isOn(.sharePreviewsV2) }
    static var actionsV2: Bool { isOn(.actionsV2) }
    static var reactions: Bool { isOn(.reactions) }
}
