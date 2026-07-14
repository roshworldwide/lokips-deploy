import UIKit

/// Tiny haptic helper for affirmative interactions (like, repost, follow).
/// Centralised so call sites stay one line and we don't sprinkle
/// `UIImpactFeedbackGenerator` across stores/views.
@MainActor
enum Haptics {
    /// A light tap — used for like / repost / follow.
    static func lightTap() {
        let generator = UIImpactFeedbackGenerator(style: .light)
        generator.impactOccurred()
    }

    /// A success notification — used after a completed purchase.
    static func success() {
        UINotificationFeedbackGenerator().notificationOccurred(.success)
    }
}
