import SwiftUI

/// Conversation list. Top-level Messages tab. Each row shows the other
/// participant's avatar/name, the last message preview, the relative time,
/// and an unread dot when applicable. Tap → ConversationView.
struct InboxView: View {
    @Environment(\.inboxStore) private var inboxStore
    @Environment(\.authStore) private var authStore

    @State private var path = NavigationPath()
    @State private var showNewMessage = false
    @State private var searchText = ""

    /// Route values for the inbox NavigationStack. Kept private so other
    /// tabs don't accidentally push these into the Messages stack.
    enum Route: Hashable {
        case conversation(id: String, otherUserName: String?)
        case profile(String)  // username
    }

    var body: some View {
        NavigationStack(path: $path) {
            content
                .searchable(text: $searchText, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search messages")
                .navigationTitle("Messages")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .topBarLeading) {
                        Button { NotificationCenter.default.post(name: .lokipsOpenDrawer, object: nil) } label: {
                            Image(systemName: "line.3.horizontal").foregroundStyle(.lokipsInk)
                        }
                    }
                    ToolbarItem(placement: .topBarTrailing) {
                        Button { showNewMessage = true } label: {
                            Image(systemName: "square.and.pencil").foregroundStyle(.lokipsBlue)
                        }
                    }
                }
                .navigationDestination(for: Route.self) { route in
                    switch route {
                    case .conversation(let id, let name):
                        ConversationView(conversationId: id, otherUserName: name, path: $path)
                    case .profile(let handle):
                        ProfileView(username: handle, path: $path)
                    }
                }
                .sheet(isPresented: $showNewMessage) {
                    NavigationStack {
                        NewMessageView { conversationId, otherName in
                            showNewMessage = false
                            path.append(Route.conversation(id: conversationId, otherUserName: otherName))
                        }
                    }
                }
                .task { await inboxStore.refresh() }
                .refreshable { await inboxStore.refresh() }
                .onReceive(NotificationCenter.default.publisher(for: .lokipsOpenConversation)) { note in
                    guard
                        let conversationId = note.userInfo?["conversationId"] as? String
                    else { return }
                    let name = note.userInfo?["otherUserName"] as? String
                    // Reset any in-progress nav so we don't stack conversations.
                    path = NavigationPath()
                    path.append(Route.conversation(id: conversationId, otherUserName: name))
                }
        }
    }

    @ViewBuilder
    private var content: some View {
        let viewerId = authStore.user?.id ?? ""
        let q = searchText.trimmingCharacters(in: .whitespaces).lowercased()
        let conversations = q.isEmpty ? inboxStore.conversations : inboxStore.conversations.filter { conv in
            let other = conv.other(currentUserId: viewerId)
            return (other?.name.lowercased().contains(q) ?? false) || (other?.username.lowercased().contains(q) ?? false)
        }
        if inboxStore.isLoading && conversations.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if conversations.isEmpty {
            EmptyStateView(
                systemImage: "envelope",
                title: "No conversations yet",
                message: "Start a thread from someone's profile or with the compose button above.",
                action: ("New message", { showNewMessage = true })
            )
        } else {
            List {
                ForEach(conversations) { conv in
                    Button { openConversation(conv) } label: {
                        row(for: conv)
                    }
                    .listRowInsets(EdgeInsets(top: 8, leading: 16, bottom: 8, trailing: 16))
                    .buttonStyle(.plain)
                }
            }
            .listStyle(.plain)
        }
    }

    @ViewBuilder
    private func row(for conv: Conversation) -> some View {
        let viewerId = authStore.user?.id ?? ""
        let other = conv.other(currentUserId: viewerId)

        HStack(alignment: .top, spacing: 12) {
            UserAvatar(name: other?.name ?? "?", imageURL: other?.avatar, size: 48)

            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 4) {
                    Text(other?.name ?? "Unknown")
                        .font(.system(size: 15, weight: conv.unreadCount > 0 ? .bold : .semibold))
                        .lineLimit(1)
                    if let handle = other?.username {
                        Text("@\(handle)")
                            .font(.system(size: 13))
                            .foregroundStyle(.lokipsMuted)
                            .lineLimit(1)
                    }
                    Spacer()
                    if let when = conv.lastMessage?.createdAt ?? conv.lastMessageAt {
                        Text(RelativeTime.short(fromUnixMs: when))
                            .font(.system(size: 12))
                            .foregroundStyle(.lokipsMuted)
                    }
                }

                HStack {
                    Text(previewText(for: conv, viewerId: viewerId))
                        .font(LokipsFont.sans(14))
                        .foregroundStyle(conv.unreadCount > 0 ? Color(.label) : .secondary)
                        .lineLimit(2)
                    Spacer()
                    if conv.unreadCount > 0 {
                        Text("\(conv.unreadCount)")
                            .font(LokipsFont.sans(11, .bold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(Color.lokipsBlue)
                            .clipShape(Capsule())
                    }
                }
            }
        }
    }

    private func previewText(for conv: Conversation, viewerId: String) -> String {
        guard let preview = conv.lastMessage else { return "Start the conversation…" }
        let prefix = preview.senderId == viewerId ? "You: " : ""
        let body = preview.body.isEmpty ? "📷 Photo" : preview.body
        return prefix + body
    }

    private func openConversation(_ conv: Conversation) {
        let viewerId = authStore.user?.id ?? ""
        let other = conv.other(currentUserId: viewerId)
        path.append(Route.conversation(id: conv.id, otherUserName: other?.name))
    }
}

extension Notification.Name {
    /// Posted by push-routing in MainTabView when an APNs `message` payload
    /// is tapped. InboxView listens and opens the matching conversation.
    static let lokipsOpenConversation = Notification.Name("LokipsOpenConversation")
}

#Preview {
    InboxView()
        .environment(\.authStore, AuthStore())
        .environment(\.inboxStore, InboxStore())
}
