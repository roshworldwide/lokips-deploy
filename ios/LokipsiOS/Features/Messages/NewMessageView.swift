import SwiftUI

/// Pick a user to start a new conversation with. Debounced /users/search
/// dropdown, then on tap → POST /conversations { targetUserId } and call
/// back into InboxView to navigate.
struct NewMessageView: View {
    @Environment(\.dismiss) private var dismiss

    /// Called with (conversationId, otherUserName) after a successful
    /// find-or-create. Parent uses this to push ConversationView.
    var onCreated: (String, String?) -> Void

    @State private var query: String = ""
    @State private var results: [User] = []
    @State private var isSearching = false
    @State private var error: APIError?
    @State private var searchTask: Task<Void, Never>?

    private let userService = UserService()
    private let messageService = MessageService()

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").foregroundStyle(.lokipsMuted)
                TextField("To: name or @handle", text: $query)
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
    }

    @ViewBuilder
    private var content: some View {
        let trimmed = query.trimmingCharacters(in: .whitespaces)
        if trimmed.isEmpty {
            EmptyStateView(
                systemImage: "person.2",
                title: "Search Lokips",
                message: "Find someone by name or @handle to start a conversation."
            )
        } else if isSearching && results.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if results.isEmpty {
            EmptyStateView(
                systemImage: "person.crop.circle.badge.questionmark",
                title: "No matches",
                message: "Try a different name or @handle."
            )
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(results) { user in
                        Button { Task { await pick(user) } } label: {
                            HStack(spacing: 10) {
                                UserAvatar(name: user.name, imageURL: user.avatar, size: 44)
                                VStack(alignment: .leading, spacing: 1) {
                                    HStack(spacing: 4) {
                                        Text(user.name).font(LokipsFont.sans(15, .semibold))
                                        if user.isVerified { VerifiedBadge(userType: user.type, size: 13) }
                                    }
                                    Text("@\(user.username)").font(.system(size: 13)).foregroundStyle(.lokipsMuted)
                                }
                                Spacer()
                                Image(systemName: "chevron.right").foregroundStyle(.lokipsMuted).font(.footnote)
                            }
                            .padding(.horizontal, 16).padding(.vertical, 10)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        Divider().overlay(Color.lokipsBorder).padding(.leading, 70)
                    }
                }
            }
        }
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
            // best-effort
        }
    }

    private func pick(_ user: User) async {
        do {
            let id = try await messageService.findOrCreate(targetUserId: user.id)
            onCreated(id, user.name)
        } catch let e as APIError {
            error = e
            ToastCenter.shared.show(createErrorCopy(e, user: user),
                                   systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {
            ToastCenter.shared.show("Couldn't open conversation",
                                   systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    /// POST /conversations 403s carry a machine code + human copy — surface the
    /// backend's typed message (it already names the @username). The switch is a
    /// fallback in case the message ever arrives empty:
    ///   Blocked               → "You can no longer message this account"
    ///   MessagesFollowingOnly → "@x doesn't allow messages from everyone"
    ///   MessagesFollowersOnly → "Follow @x to send a message"
    private func createErrorCopy(_ e: APIError, user: User) -> String {
        guard case .forbidden(let message, let code) = e else {
            return e.errorDescription ?? "Couldn't open conversation"
        }
        if !message.isEmpty { return message }
        switch code {
        case "Blocked":               return "You can no longer message this account"
        case "MessagesFollowingOnly": return "@\(user.username) doesn't allow messages from everyone"
        case "MessagesFollowersOnly": return "Follow @\(user.username) to send a message"
        default:                      return "Couldn't open conversation"
        }
    }
}

#Preview {
    NavigationStack { NewMessageView(onCreated: { _, _ in }) }
}
