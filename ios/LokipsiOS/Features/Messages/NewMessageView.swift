import SwiftUI

struct NewMessageView: View {
    @Environment(\.dismiss) private var dismiss
    /// The chats that already exist, so the opening list only offers people
    /// there is no conversation with yet.
    @Environment(\.inboxStore) private var inboxStore
    @Environment(\.authStore) private var authStore

    var onCreated: (String, String?) -> Void

    @State private var query: String = ""
    @State private var results: [User] = []
    @State private var isSearching = false
    @State private var error: APIError?
    @State private var searchTask: Task<Void, Never>?
    /// Someone who can't be messaged was tapped, or the server refused (A4).
    @State private var messageBlock: MessageBlock?

    /// Who to offer before anything is typed: the people who can be messaged,
    /// their own followers first. Empty until the first load answers.
    @State private var suggestions: [ShareRecipient] = []
    @State private var suggestionsCursor: String?
    @State private var loadingSuggestions = false
    @State private var suggestionsLoaded = false

    private let userService = UserService()
    private let messageService = MessageService()

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").foregroundStyle(.lokipsMuted)
                TextField("Search people...", text: $query)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                if !query.isEmpty {
                    Button { query = "" } label: {
                        Image(systemName: "xmark.circle.fill").foregroundStyle(.lokipsMuted)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 12).padding(.vertical, 10)
            .background(Color.lokipsHover)
            .clipShape(Capsule())
            .padding(.horizontal, 16).padding(.vertical, 12)
            Divider()

            content
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .frame(maxHeight: .infinity, alignment: .top)
        .navigationTitle("New message")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button("Cancel") { dismiss() }
            }
        }
        .onChange(of: query) { _, _ in scheduleSearch() }
        .task { await loadSuggestions() }
        .messageBlockAlert($messageBlock)
    }

    @ViewBuilder
    private var content: some View {
        let trimmed = query.trimmingCharacters(in: .whitespaces)
        if trimmed.isEmpty {
            suggestionsList
        } else if isSearching && results.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if results.isEmpty {
            EmptyStateView(
                systemImage: "person.crop.circle.badge.questionmark",
                title: "No users found",
                message: nil
            )
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(results) { user in
                        Button {
                            if user.isMessageBlocked {
                                showBlocked(handle: user.username, reason: user.blockReason)
                            } else {
                                Task { await pick(user) }
                            }
                        } label: {
                            personRow(name: user.name, username: user.username,
                                      avatar: user.avatar, isVerified: user.isVerified,
                                      plan: user.subscriptionTier, userType: user.type,
                                      blocked: user.isMessageBlocked ? user.blockReason : nil)
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("new-message-row-\(user.username)")
                        Divider().overlay(Color.lokipsBorder).padding(.leading, 70)
                    }
                }
            }
        }
    }

    /// The screen as it opens: the people the server says this account may
    /// message, minus anyone already in a chat.
    ///
    /// The order is the server's and is not touched — it already puts the
    /// viewer's own followers first — and neither is who is in it. The only
    /// thing dropped here is a person there is already a conversation with,
    /// which the endpoint has no reason to exclude (it also feeds Send post,
    /// where an existing chat is exactly what you want).
    @ViewBuilder
    private var suggestionsList: some View {
        let people = suggestionsWithoutExistingChats
        if people.isEmpty {
            if loadingSuggestions {
                ProgressView().padding(40).frame(maxWidth: .infinity)
            } else {
                EmptyStateView(
                    systemImage: "person.2",
                    title: "Search Lokips",
                    message: "Find someone by name or @handle to start a conversation."
                )
            }
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(people) { person in
                        Button {
                            if person.isMessageBlocked {
                                showBlocked(handle: person.username, reason: person.blockReason)
                            } else {
                                Task { await pick(person) }
                            }
                        } label: {
                            personRow(name: person.name, username: person.username,
                                      avatar: person.avatar, isVerified: person.isVerified,
                                      blocked: person.isMessageBlocked ? person.blockReason : nil)
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("new-message-row-\(person.username)")
                        .onAppear {
                            // The last row coming into view asks for the next
                            // page; a nil cursor makes that a no-op.
                            if person.id == people.last?.id {
                                Task { await loadMoreSuggestions() }
                            }
                        }
                        Divider().overlay(Color.lokipsBorder).padding(.leading, 70)
                    }
                    if loadingSuggestions {
                        ProgressView().padding(.vertical, 16)
                    }
                }
            }
        }
    }

    private var suggestionsWithoutExistingChats: [ShareRecipient] {
        NewMessageSuggestions.excludingExistingChats(
            suggestions,
            conversations: inboxStore.conversations,
            meId: authStore.user?.id ?? ""
        )
    }

    /// The first page. The eligibility rules — blocks, "who can message me",
    /// private accounts — are all applied by the server, with the same rule
    /// that `POST /conversations` enforces, so the list can never offer
    /// someone it would then refuse to open a chat with.
    private func loadSuggestions() async {
        guard !suggestionsLoaded else { return }
        suggestionsLoaded = true
        loadingSuggestions = true
        defer { loadingSuggestions = false }
        do {
            let page = try await messageService.shareRecipients(limit: 30)
            suggestions = page.recipients
            suggestionsCursor = page.nextCursor
        } catch {
            // Nothing to show is not an error worth a toast here: the search
            // field still works, which is what this screen had before.
            suggestionsCursor = nil
        }
        await fillPageIfFilteredEmpty()
    }

    private func loadMoreSuggestions() async {
        guard let cursor = suggestionsCursor, !loadingSuggestions else { return }
        loadingSuggestions = true
        defer { loadingSuggestions = false }
        do {
            let page = try await messageService.shareRecipients(cursor: cursor, limit: 30)
            let known = Set(suggestions.map(\.id))
            suggestions += page.recipients.filter { !known.contains($0.id) }
            suggestionsCursor = page.nextCursor
        } catch {
            suggestionsCursor = nil
        }
    }

    /// A whole page can be people this account is already chatting with,
    /// which would leave the screen looking empty while more pages exist.
    /// Keep asking until there is something to show, or nothing left to ask.
    private func fillPageIfFilteredEmpty() async {
        var guardrail = 0
        while suggestionsWithoutExistingChats.isEmpty,
              suggestionsCursor != nil,
              guardrail < 5 {
            guardrail += 1
            await loadMoreSuggestions()
        }
    }

    /// `userType` colours the seal. `ShareRecipient` carries no account
    /// type, so the opening list draws every organisation blue until the
    /// server sends one (`docs/verified-badge-backend-todo.md`).
    ///
    /// `blocked`: the server says this viewer can't message them. The row is
    /// dimmed and says why in place of the @handle (A4).
    private func personRow(name: String, username: String,
                           avatar: String?, isVerified: Bool,
                           plan: SubscriptionTier = .free,
                           userType: UserType = .individual,
                           blocked: MessageBlockReason? = nil) -> some View {
        HStack(spacing: 10) {
            UserAvatar(name: name, imageURL: avatar, size: 44)
            VStack(alignment: .leading, spacing: 1) {
                NameWithBadges(text: name, isVerified: isVerified, plan: plan,
                               nameFont: .lokips(15, .semibold), userType: userType)
                Text(blocked?.rowLine ?? "@\(username)").font(.system(size: 13)).foregroundStyle(.lokipsMuted)
            }
            Spacer()
            Image(systemName: "chevron.right").foregroundStyle(.lokipsMuted).font(.footnote)
        }
        .padding(.horizontal, 16).padding(.vertical, 10)
        .contentShape(Rectangle())
        .opacity(blocked == nil ? 1 : 0.4)
    }

    /// A dimmed row's tap: never a chat, only why (A4).
    private func showBlocked(handle: String, reason: MessageBlockReason) {
        let block = MessageBlock.person(handle: handle, reason: reason)
        messageBlock = block
        block.track(.newMessage)
    }

    /// The server refused anyway (C4): its message, not a toast.
    private func showRefusal(_ error: APIError, handle: String) -> Bool {
        guard let block = MessageBlock.refusal(error, handle: handle) else { return false }
        messageBlock = block
        block.track(.server)
        return true
    }

    private func scheduleSearch() {
        searchTask?.cancel()
        let q = query.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else {
            isSearching = false
            results = []
            return
        }
        searchTask = Task {
            try? await Task.sleep(nanoseconds: 300_000_000)
            if Task.isCancelled { return }
            await runSearch(q: q)
        }
    }

    private func runSearch(q: String) async {
        isSearching = true
        defer { isSearching = false }
        do {
            let users = try await userService.search(q, limit: 20)
            if Task.isCancelled { return }
            results = users
        } catch let e as APIError {
            error = e
        } catch {
        }
    }

    private func pick(_ person: ShareRecipient) async {
        do {
            let id = try await messageService.findOrCreate(targetUserId: person.id)
            onCreated(id, person.name)
        } catch let e as APIError {
            if showRefusal(e, handle: person.username) { return }
            error = e
            ToastCenter.shared.show(createErrorCopy(e, username: person.username),
                                   systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {
            ToastCenter.shared.show("Couldn't open conversation",
                                   systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func pick(_ user: User) async {
        do {
            let id = try await messageService.findOrCreate(targetUserId: user.id)
            onCreated(id, user.name)
        } catch let e as APIError {
            if showRefusal(e, handle: user.username) { return }
            error = e
            ToastCenter.shared.show(createErrorCopy(e, username: user.username),
                                   systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {
            ToastCenter.shared.show("Couldn't open conversation",
                                   systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func createErrorCopy(_ e: APIError, username: String) -> String {
        guard case .forbidden(let message, let code) = e else {
            return e.errorDescription ?? "Couldn't open conversation"
        }
        if !message.isEmpty { return message }
        switch code {
        case "Blocked":               return "You can no longer message this account"
        case "MessagesFollowingOnly": return "@\(username) doesn't allow messages from everyone"
        case "MessagesFollowersOnly": return "Follow @\(username) to send a message"
        default:                      return "Couldn't open conversation"
        }
    }
}

#Preview {
    NavigationStack { NewMessageView(onCreated: { _, _ in }) }
}


/// Who the New message screen offers before anything is typed.
///
/// The server has already decided **who may be messaged** — blocks,
/// "who can message me", private accounts — with the same rule
/// `POST /conversations` enforces, and has already ordered the viewer's own
/// followers first. None of that is second-guessed here: the only thing this
/// drops is someone there is already a conversation with, because starting a
/// "new" chat with them is just opening the old one.
enum NewMessageSuggestions {

    static func excludingExistingChats(
        _ people: [ShareRecipient],
        conversations: [Conversation],
        meId: String
    ) -> [ShareRecipient] {
        let existing = chatPartners(in: conversations, meId: meId)
        return people.filter { !existing.contains($0.id) }
    }

    /// Everyone the viewer already has a thread with.
    static func chatPartners(in conversations: [Conversation], meId: String) -> Set<String> {
        var ids: Set<String> = []
        for conversation in conversations {
            for participant in conversation.participants where participant.id != meId {
                ids.insert(participant.id)
            }
        }
        return ids
    }
}
