import SwiftUI

/// Where the three pieces of the actions overlay go (A3).
struct ActionsLayout: Equatable {
    var bar: CGRect
    var bubble: CGRect
    var menu: CGRect
    /// The bubble was taller than the room left for it, so the overlay shows
    /// it cut, with the last 40 pt faded out.
    var bubbleClipped: Bool
}

/// The whole of A3 as one function, so it can be tested without a screen.
///
/// The stack is bar, 8, message, 8, menu. It sits where the message already
/// is; when that would push it past the safe area it moves as a whole, and
/// only when even a shifted stack doesn't fit is the message itself cut.
///
/// `barSize.height == 0` means there is no bar (a pending request, or a
/// message still going up), and its gap goes with it.
func layoutActions(
    bubble: CGRect,
    isMine: Bool,
    barSize: CGSize,
    menuSize: CGSize,
    container: CGRect,
    safe: EdgeInsets
) -> ActionsLayout {
    let margin: CGFloat = 12
    let gap: CGFloat = 8

    let top = container.minY + safe.top + margin
    let bottom = container.maxY - safe.bottom - margin
    let room = max(0, bottom - top)

    let hasBar = barSize.height > 0
    let barBlock = hasBar ? barSize.height + gap : 0
    let menuBlock = menuSize.height + gap

    // The message gives way before anything else: the bar and the menu are
    // what the person came for.
    let roomForBubble = max(0, room - barBlock - menuBlock)
    let bubbleHeight = min(bubble.height, roomForBubble)
    let clipped = bubbleHeight < bubble.height

    let stackHeight = barBlock + bubbleHeight + menuBlock
    // Keep the message where it is, then move the whole stack only as far as
    // it must to fit.
    let wanted = bubble.minY - barBlock
    let stackTop = min(max(wanted, top), max(top, bottom - stackHeight))

    let barY = stackTop
    let bubbleY = stackTop + barBlock
    let menuY = bubbleY + bubbleHeight + gap

    func x(width: CGFloat) -> CGFloat {
        let edge = isMine ? bubble.maxX - width : bubble.minX
        let lowest = container.minX + margin
        let highest = container.maxX - margin - width
        return min(max(edge, lowest), max(lowest, highest))
    }

    return ActionsLayout(
        bar: CGRect(x: x(width: barSize.width), y: barY,
                    width: barSize.width, height: barSize.height),
        bubble: CGRect(x: bubble.minX, y: bubbleY,
                       width: bubble.width, height: bubbleHeight),
        menu: CGRect(x: x(width: menuSize.width), y: menuY,
                     width: menuSize.width, height: menuSize.height),
        bubbleClipped: clipped
    )
}

/// One row of the menu (A5). Built once by the chat and used by both the new
/// menu and VoiceOver's actions rotor, so the two can never disagree about
/// which actions a message has.
struct MessageActionItem: Identifiable {
    enum Tone { case normal, destructive }

    let id: String
    let label: String
    let symbol: String
    var tone: Tone = .normal
    /// Destructive rows sit below the divider; everything else above it.
    var belowDivider: Bool = false
    let run: () -> Void
}

/// The bubble the overlay is about to lift, and where it is on screen.
struct MessageActionsTarget: Equatable {
    let messageId: String
    /// How the overlay was opened, for the D1 event.
    let source: String

    static func == (lhs: MessageActionsTarget, rhs: MessageActionsTarget) -> Bool {
        lhs.messageId == rhs.messageId
    }
}

/// Publishes the pressed bubble's bounds to the chat's root, so the overlay
/// can draw the lifted copy exactly where the real one sits.
struct SelectedBubbleKey: PreferenceKey {
    static let defaultValue: Anchor<CGRect>? = nil
    static func reduce(value: inout Anchor<CGRect>?, nextValue: () -> Anchor<CGRect>?) {
        value = nextValue() ?? value
    }
}
