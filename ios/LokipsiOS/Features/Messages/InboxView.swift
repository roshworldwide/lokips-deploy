import SwiftUI

struct InboxView: View {
    @Environment(\.inboxStore) private var inboxStore
    @Environment(\.authStore) private var authStore

    /// The lower nav bar's Home, Drops and Search (Blank 70: the bar shows
    /// under the conversation list too), from MainTabView.
    var openHome: () -> Void = {}
    var openDrops: () -> Void = {}
    var openSearch: () -> Void = {}

    @State private var path = NavigationPath()
    @State private var showNewMessage = false
    @State private var searchText = ""

    enum Route: Hashable {
        case conversation(id: String, otherUserName: String?)
        case profile(String)
    }

    var body: some View {
        NavigationStack(path: $path) {
            content
                // The whole page, whatever is showing: the spinner and the
                // empty state are only as tall as themselves, and the bar under
                // them sat in the middle of the screen until the list loaded.
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                // On the list only: a chat (or anything else) pushed over it
                // replaces the bar, as on Social.
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    InboxLowerNavBar(
                        unreadMessages: inboxStore.totalUnread,
                        openHome: openHome,
                        openClips: { path.append(MoreRoute.videos) },
                        openDrops: openDrops,
                        openSearch: openSearch,
                        refresh: { Task { await inboxStore.refresh() } }
                    )
                }
                .searchable(text: $searchText, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search messages")
                .navigationTitle("Messages")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .topBarLeading) {
                        DrawerAvatar()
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
                // A profile opened from a chat links on like it does anywhere
                // else — to more profiles (its Followers / Following lists),
                // posts, hashtags, tools and settings — so this stack takes the
                // feed's and the drawer's routes too. Without them SwiftUI pushed
                // a blank "no destination" warning screen instead.
                .navigationDestination(for: FeedTabView.Route.self) { route in
                    switch route {
                    case .post(let id):        PostDetailView(postId: id, path: $path)
                    case .profile(let handle): ProfileView(username: handle, path: $path)
                    case .hashtag(let tag):    SearchResultsScreen(query: "#\(tag)", path: $path)
                    }
                }
                .navigationDestination(for: MoreRoute.self) { route in
                    MoreRouteView(route: route, path: $path)
                }
                .sheet(isPresented: $showNewMessage) {
                    NavigationStack {
                        NewMessageView { conversationId, otherName in
                            showNewMessage = false
                            path.append(Route.conversation(id: conversationId, otherUserName: otherName))
                        }
                    }
                }
                .task {
                    await inboxStore.refresh()
                    // The top chats' messages and media start loading now, so
                    // a chat opens on them (ThreadPrefetch).
                    ThreadPrefetch.warm(inboxStore.conversations.map(\.id), viewerId: authStore.user?.id ?? "")
                }
                .refreshable { await inboxStore.refresh() }
                .onReceive(NotificationCenter.default.publisher(for: .lokipsOpenConversation)) { note in
                    guard
                        let conversationId = note.userInfo?["conversationId"] as? String
                    else { return }
                    let name = note.userInfo?["otherUserName"] as? String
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
                title: "No messages yet",
                message: "Start a conversation!",
                action: ("New Message", { showNewMessage = true })
            )
        } else {
            List {
                ForEach(conversations) { conv in
                    Button { openConversation(conv) } label: {
                        row(for: conv)
                            // The whole row opens the chat: a plain button
                            // only takes taps on what it draws, so the gap
                            // beside a short preview ("📷 Photo") did nothing.
                            .contentShape(Rectangle())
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
                    NameWithBadges(
                        text: other?.name ?? "Unknown",
                        isVerified: other?.verified ?? false,
                        plan: other?.plan ?? .free,
                        nameFont: .system(15, conv.unreadCount > 0 ? .bold : .semibold)
                    )
                    // A message request waiting for the viewer's answer (A3).
                    if conv.incomingRequest == true {
                        Text(MessagesCopy.requestLabel)
                            .font(LokipsFont.sans(11, .semibold))
                            .foregroundStyle(.lokipsBlue)
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(Color.lokipsBlue.opacity(0.12))
                            .clipShape(Capsule())
                            .accessibilityIdentifier("inbox-request-tag")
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

    /// "You: 📹 Shared a clip", "📷 Photo", the note's words… — the one rule
    /// in `MessagePreviewLabel`, shared with the reply chips and the other
    /// clients. Every empty body used to read "📷 Photo", a shared clip included.
    private func previewText(for conv: Conversation, viewerId: String) -> String {
        guard let preview = conv.lastMessage else { return "Start chatting..." }
        return preview.inboxLine(viewerId: viewerId)
    }

    private func openConversation(_ conv: Conversation) {
        let viewerId = authStore.user?.id ?? ""
        let other = conv.other(currentUserId: viewerId)
        path.append(Route.conversation(id: conv.id, otherUserName: other?.name))
    }
}

extension Notification.Name {
    static let lokipsOpenConversation = Notification.Name("LokipsOpenConversation")
}

#Preview {
    InboxView()
        .environment(\.authStore, AuthStore())
        .environment(\.inboxStore, InboxStore())
}

/// The inbox's lower nav bar, with Messages current. It steps aside while the
/// search field is in use, so it doesn't ride up on the keyboard.
private struct InboxLowerNavBar: View {
    @Environment(\.isSearching) private var isSearching

    var unreadMessages: Int
    var openHome: () -> Void
    var openClips: () -> Void
    var openDrops: () -> Void
    var openSearch: () -> Void
    var refresh: () -> Void

    var body: some View {
        if !isSearching {
            LowerNavBar(
                page: .messages,
                unreadMessages: unreadMessages,
                openHome: openHome,
                openClips: openClips,
                openDrops: openDrops,
                openSearch: openSearch,
                // The page you're on: fetch the latest.
                openMessages: refresh
            )
        }
    }
}
