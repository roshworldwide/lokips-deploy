import Foundation

/// Tells the other side of a chat that the viewer is typing or recording a
/// voice message (A7), over `POST /conversations/:id/activity`.
///
/// There is no real-time channel, so a state is sent when it starts, repeated
/// every `repeatEvery` while it lasts (the server forgets one it hasn't heard
/// for 8 s), and `idle` is sent when it ends. Typing ends on its own after
/// `typingQuiet` without a keystroke, so a draft left sitting in the field
/// doesn't read as typing forever. Failures are ignored: this is a courtesy,
/// and an older server without the route simply never shows it.
@MainActor
final class ChatActivityReporter {
    enum State: String {
        case typing, recording, idle
    }

    static let repeatEvery: Duration = .seconds(3)
    static let typingQuiet: Duration = .seconds(5)

    private(set) var current: State = .idle
    private let send: (State) async -> Void
    private var heartbeat: Task<Void, Never>?
    private var quiet: Task<Void, Never>?
    /// Sends go out one after another, so an `idle` can never overtake the
    /// `typing` before it.
    private var lastSend: Task<Void, Never>?

    init(send: @escaping (State) async -> Void) {
        self.send = send
    }

    convenience init(conversationId: String, service: MessageService = MessageService()) {
        self.init { state in
            try? await service.setActivity(conversationId, state: state.rawValue)
        }
    }

    /// The draft changed. An empty one is no longer typing.
    func draftChanged(isEmpty: Bool) {
        quiet?.cancel()
        guard current != .recording else { return }
        guard !isEmpty else { return set(.idle) }
        set(.typing)
        quiet = Task { [weak self] in
            try? await Task.sleep(for: Self.typingQuiet)
            guard !Task.isCancelled, let self, self.current == .typing else { return }
            self.set(.idle)
        }
    }

    /// The voice recorder started or stopped.
    func recordingChanged(_ isRecording: Bool) {
        quiet?.cancel()
        set(isRecording ? .recording : .idle)
    }

    /// The chat closed, or the viewer may no longer say anything here.
    func stop() {
        quiet?.cancel()
        set(.idle)
    }

    private func set(_ state: State) {
        guard state != current else { return }
        current = state
        heartbeat?.cancel()
        heartbeat = nil
        post(state)
        guard state != .idle else { return }
        heartbeat = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: Self.repeatEvery)
                guard !Task.isCancelled, let self else { return }
                self.post(self.current)
            }
        }
    }

    private func post(_ state: State) {
        let previous = lastSend
        let send = self.send
        lastSend = Task {
            await previous?.value
            await send(state)
        }
    }
}
