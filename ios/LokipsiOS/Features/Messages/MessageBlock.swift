import SwiftUI

/// The Can't message alert (A4, B5): one per screen, driven by a person the
/// server already said can't be messaged, or by the server's refusal.
struct MessageBlock: Identifiable {
    let id = UUID()
    let title: String
    let message: String
    let reason: MessageBlockReason

    /// Where the alert showed, for `message_blocked_private` (C6).
    enum Source: String {
        case profile
        case newMessage = "new_message"
        case sendTo = "send_to"
        case forward, group, link, server
    }

    /// A dimmed row's tap.
    static func person(handle: String, reason: MessageBlockReason) -> MessageBlock {
        MessageBlock(title: title(for: reason, handle: handle),
                     message: copy(for: reason, handle: handle),
                     reason: reason)
    }

    /// The server's refusal (C4), with its own message when it sent one. Nil
    /// for any other error, which the screen keeps handling as before.
    static func refusal(_ error: Error, handle: String) -> MessageBlock? {
        guard case .forbidden(let message, let code)? = error as? APIError,
              let reason = refusalReason(code) else { return nil }
        let sent = message.trimmingCharacters(in: .whitespacesAndNewlines)
        // `HTTPClient` says "Forbidden" when the server sent no message.
        let own = sent.isEmpty || sent == "Forbidden" ? nil : sent
        return MessageBlock(title: title(for: reason, handle: handle),
                            message: own ?? copy(for: reason, handle: handle),
                            reason: reason)
    }

    /// The three codes C4 refuses a new chat or a send with.
    static func refusalReason(_ code: String?) -> MessageBlockReason? {
        switch code {
        case "recipient_private": return .privateAccount
        case "recipient_settings": return .settings
        case "request_pending": return .requestPending
        default: return nil
        }
    }

    static func isRefusal(_ error: Error) -> Bool {
        guard case .forbidden(_, let code)? = error as? APIError else { return false }
        return refusalReason(code) != nil
    }

    private static func title(for reason: MessageBlockReason, handle: String) -> String {
        if reason == .requestPending { return "Can't send yet" }
        return handle.isEmpty ? "Can't message" : "Can't message @\(handle)"
    }

    private static func copy(for reason: MessageBlockReason, handle: String) -> String {
        switch reason {
        case .privateAccount: return "@\(handle) only accepts messages from approved followers."
        case .settings: return "@\(handle) isn't accepting messages from you."
        case .requestPending: return "@\(handle) hasn't accepted your message request yet."
        }
    }

    /// `message_blocked_private`, sent as the alert shows.
    func track(_ source: Source) {
        let reason = reason.rawValue
        Task {
            await Analytics.shared.track(.messageBlockedPrivate, [
                "source": .string(source.rawValue),
                "reason": .string(reason),
            ])
        }
    }
}

extension View {
    /// Shows `block` as the Can't message alert, with a single OK.
    func messageBlockAlert(_ block: Binding<MessageBlock?>) -> some View {
        alert(
            block.wrappedValue?.title ?? "",
            isPresented: Binding(get: { block.wrappedValue != nil },
                                 set: { if !$0 { block.wrappedValue = nil } }),
            presenting: block.wrappedValue
        ) { _ in
            Button("OK", role: .cancel) {}
        } message: { block in
            Text(block.message)
        }
    }
}
