import SwiftUI

/// A poll in the chat (A9).
///
/// A neutral card on both sides, aligned left or right like any other
/// message, never the blue sender bubble: the bars and the checkboxes need
/// the contrast.
struct PollCard: View {

    let message: Message
    let conversationId: String
    let isMine: Bool
    /// The card's own copy, so a vote shows at once and the server's answer
    /// only settles it.
    @State private var poll: PollInfo
    @State private var error: String?
    @State private var votesShown = false
    @State private var voteTrigger = 0

    private let service = MessageComposerService()
    /// The thread's latest copy, which the 2 s poll keeps current.
    private let serverPoll: PollInfo

    init(message: Message, conversationId: String, isMine: Bool) {
        self.message = message
        self.conversationId = conversationId
        self.isMine = isMine
        let block = message.poll ?? PollInfo()
        self.serverPoll = block
        _poll = State(initialValue: block)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            header
            Text(poll.question)
                .font(LokipsFont.sans(15, .semibold))
                .foregroundStyle(.lokipsInk)
                .fixedSize(horizontal: false, vertical: true)
            Text(poll.selectionHint)
                .font(LokipsFont.sans(12))
                .foregroundStyle(.lokipsMuted)

            VStack(spacing: 10) {
                ForEach(poll.options) { option in
                    optionRow(option)
                }
            }
            .padding(.top, 2)

            Divider()
            footer

            if let error {
                Text(error)
                    .font(LokipsFont.sans(12))
                    .foregroundStyle(.lokipsError)
            }
        }
        .padding(14)
        .frame(maxWidth: 300, alignment: .leading)
        .background(Color.lokipsSurface)
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Color.lokipsBorder, lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .sensoryFeedback(.selection, trigger: voteTrigger)
        // Someone else's vote: the thread's 2 s refresh brings the new block
        // in, which replaces this card's copy unless a vote of ours is still
        // in flight.
        .onChange(of: message.poll) { _, incoming in
            guard let incoming, !isVoting else { return }
            poll = incoming
        }
        .sheet(isPresented: $votesShown) {
            PollVotesSheet(poll: poll, conversationId: conversationId, messageId: message.id)
        }
        .accessibilityIdentifier("poll-card")
    }

    @State private var isVoting = false

    private var header: some View {
        HStack(spacing: 6) {
            Image(systemName: "chart.bar")
                .font(.system(size: 11, weight: .semibold))
            Text(MessagesCopy.pollHeader)
                .font(LokipsFont.sans(11, .semibold))
                .tracking(0.6)
        }
        .foregroundStyle(.lokipsMuted)
    }

    private func optionRow(_ option: PollInfo.Option) -> some View {
        Button { vote(option) } label: {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 8) {
                    Image(systemName: box(for: option))
                        .font(.system(size: 16))
                        .foregroundStyle(option.mine ? Color.lokipsBlue : Color.lokipsBorder)
                    Text(option.text)
                        .font(LokipsFont.sans(14))
                        .foregroundStyle(.lokipsInk)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 6)
                    voterAvatars(option)
                    Text("\(option.votes)")
                        .font(LokipsFont.sans(13, .semibold))
                        .foregroundStyle(.lokipsMuted)
                        .monospacedDigit()
                }
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Color.lokipsHover).frame(height: 6)
                        Capsule().fill(Color.lokipsBlue)
                            .frame(width: geo.size.width * poll.share(of: option), height: 6)
                    }
                }
                .frame(height: 6)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(poll.closed)
        .animation(.easeOut(duration: 0.2), value: option.votes)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(option.text), \(MessagesCopy.votes(option.votes))\(option.mine ? ", selected" : "")")
        .accessibilityAddTraits(.isButton)
    }

    private func box(for option: PollInfo.Option) -> String {
        if poll.multiple {
            return option.mine ? "checkmark.square.fill" : "square"
        }
        return option.mine ? "largecircle.fill.circle" : "circle"
    }

    /// Up to three of the most recent voters.
    @ViewBuilder
    private func voterAvatars(_ option: PollInfo.Option) -> some View {
        if !option.voters.isEmpty {
            HStack(spacing: -6) {
                ForEach(option.voters.prefix(MessagesConstants.pollOptionAvatars)) { voter in
                    UserAvatar(name: voter.name, imageURL: voter.avatarUrl, size: 18)
                        .overlay(Circle().stroke(Color.lokipsSurface, lineWidth: 1.5))
                }
            }
            .accessibilityHidden(true)
        }
    }

    private var footer: some View {
        HStack {
            Text(poll.closed ? MessagesCopy.pollEnded : poll.votesLabel)
                .font(LokipsFont.sans(12))
                .foregroundStyle(.lokipsMuted)
            Spacer()
            Button(MessagesCopy.viewVotes) { votesShown = true }
                .font(LokipsFont.sans(12, .semibold))
                .foregroundStyle(.lokipsBlue)
                .buttonStyle(.plain)
                .accessibilityIdentifier("poll-view-votes")
        }
    }

    /// Optimistic: the card moves at once, then the server's block replaces
    /// it. On failure the previous state comes back with the A14 line.
    private func vote(_ option: PollInfo.Option) {
        guard !poll.closed, !message.isPending else { return }
        let previous = poll
        let optionIds = poll.optionIdsAfterTapping(option.id)
        poll = poll.applyingLocalVote(optionIds: optionIds)
        voteTrigger += 1
        error = nil
        isVoting = true
        Task {
            defer { isVoting = false }
            do {
                poll = try await service.vote(
                    conversationId: conversationId, messageId: message.id, optionIds: optionIds
                )
            } catch {
                poll = previous
                self.error = MessagesCopy.voteFailed
                try? await Task.sleep(for: .seconds(MessagesConstants.pollErrorVisibleSec))
                if self.error == MessagesCopy.voteFailed { self.error = nil }
            }
        }
    }
}

/// View votes (A9): the question, then each option with its count and its
/// voters, newest first.
struct PollVotesSheet: View {

    let poll: PollInfo
    let conversationId: String
    let messageId: String

    @Environment(\.dismiss) private var dismiss
    @State private var voters: [String: [PollInfo.Voter]] = [:]
    @State private var cursors: [String: String] = [:]
    @State private var loading: Set<String> = []

    private let service = MessageComposerService()

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Text(poll.question)
                        .font(LokipsFont.sans(16, .semibold))
                        .foregroundStyle(.lokipsInk)
                }
                ForEach(poll.options) { option in
                    Section("\(option.text) · \(MessagesCopy.votes(option.votes))") {
                        let people = voters[option.id] ?? option.voters
                        if people.isEmpty {
                            Text(MessagesCopy.noVotesYet)
                                .font(LokipsFont.sans(14))
                                .foregroundStyle(.lokipsMuted)
                        }
                        ForEach(people) { voter in
                            HStack(spacing: 10) {
                                UserAvatar(name: voter.name, imageURL: voter.avatarUrl, size: 32)
                                VStack(alignment: .leading, spacing: 1) {
                                    Text(voter.name)
                                        .font(LokipsFont.sans(14, .semibold))
                                        .foregroundStyle(.lokipsInk)
                                    Text("@\(voter.handle)")
                                        .font(LokipsFont.sans(12))
                                        .foregroundStyle(.lokipsMuted)
                                }
                            }
                        }
                        if cursors[option.id] != nil {
                            Button("Load more") { Task { await load(option.id) } }
                                .font(LokipsFont.sans(13, .semibold))
                                .foregroundStyle(.lokipsBlue)
                        }
                    }
                    .task { await load(option.id) }
                }
            }
            .navigationTitle(MessagesCopy.votesSheetTitle)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(MessagesCopy.cancel) { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }

    private func load(_ optionId: String) async {
        guard !loading.contains(optionId) else { return }
        guard voters[optionId] == nil || cursors[optionId] != nil else { return }
        loading.insert(optionId)
        defer { loading.remove(optionId) }
        guard let page = try? await service.voters(
            conversationId: conversationId, messageId: messageId,
            optionId: optionId, cursor: cursors[optionId]
        ) else { return }
        voters[optionId, default: []].append(contentsOf: page.items.map(\.user))
        cursors[optionId] = page.nextCursor
    }
}
