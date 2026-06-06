import SwiftUI

/// Notifications list with horizontal filter chips. Mirrors web's
/// NotificationsView. Tap → mark-read + route to the relevant post / profile /
/// conversation.
struct NotificationsView: View {
    @Environment(\.notificationStore) private var notificationStore

    @State private var filter: NotificationFilter = .all
    @State private var items: [LokipsNotification] = []
    @State private var nextCursor: String?
    @State private var isLoading = false
    @State private var isLoadingMore = false
    @State private var error: APIError?
    @State private var path = NavigationPath()
    @State private var showMarkAllConfirm = false

    private let service = NotificationService()

    var body: some View {
        NavigationStack(path: $path) {
            VStack(spacing: 0) {
                filterChips
                Divider()
                content
            }
            .navigationTitle("Activity")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        Button("Mark all as read", systemImage: "checkmark.circle") {
                            showMarkAllConfirm = true
                        }
                    } label: {
                        Image(systemName: "ellipsis.circle")
                    }
                }
            }
            .navigationDestination(for: FeedTabView.Route.self) { route in
                switch route {
                case .post(let id):       PostDetailView(postId: id, path: $path)
                case .profile(let handle): ProfileView(username: handle, path: $path)
                case .hashtag(let tag):    HashtagFeedView(tag: tag, path: $path)
                }
            }
            .confirmationDialog("Mark all notifications as read?", isPresented: $showMarkAllConfirm, titleVisibility: .visible) {
                Button("Mark all as read") {
                    Task {
                        await notificationStore.markAllRead()
                        await refresh()
                    }
                }
                Button("Cancel", role: .cancel) {}
            }
            .task(id: filter) { await refresh() }
            .refreshable { await refresh() }
        }
    }

    // MARK: - Filter chips

    private var filterChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(NotificationFilter.allCases, id: \.self) { f in
                    let isSelected = filter == f
                    Button { filter = f } label: {
                        Text(f.label)
                            .font(.system(size: 13, weight: .semibold))
                            .padding(.horizontal, 14)
                            .padding(.vertical, 8)
                            .background(isSelected ? Color(.label) : Color(.systemGray6))
                            .foregroundStyle(isSelected ? Color(.systemBackground) : Color(.label))
                            .clipShape(Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
        }
    }

    // MARK: - Content

    @ViewBuilder
    private var content: some View {
        if isLoading && items.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if items.isEmpty {
            EmptyStateView(
                systemImage: "bell.slash",
                title: "No notifications yet",
                message: "Likes, replies, follows, and messages will show up here."
            )
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(items) { note in
                        notificationRow(note)
                            .onAppear {
                                if note.id == items.last?.id { Task { await loadMore() } }
                            }
                    }
                    if isLoadingMore { ProgressView().padding(.vertical, 16) }
                }
            }
        }
    }

    @ViewBuilder
    private func notificationRow(_ note: LokipsNotification) -> some View {
        Button { Task { await handleTap(note) } } label: {
            HStack(alignment: .top, spacing: 12) {
                // Icon badge in a tinted circle
                ZStack {
                    Circle()
                        .fill(tint(for: note.type).opacity(0.16))
                        .frame(width: 36, height: 36)
                    Image(systemName: note.iconName)
                        .font(.system(size: 14, weight: .bold))
                        .foregroundStyle(tint(for: note.type))
                }

                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        if let avatar = note.payload?.userAvatar, let actorName = note.payload?.userName {
                            UserAvatar(name: actorName, imageURL: avatar, size: 22)
                        }
                        Text(note.summary)
                            .font(.system(size: 14, weight: note.isRead ? .regular : .semibold))
                            .foregroundStyle(Color(.label))
                            .lineLimit(2)
                    }
                    if let preview = note.preview, !preview.isEmpty {
                        Text(preview)
                            .font(.system(size: 13))
                            .foregroundStyle(.secondary)
                            .lineLimit(2)
                    }
                    Text(RelativeTime.short(fromUnixMs: note.createdAt))
                        .font(.system(size: 12))
                        .foregroundStyle(.secondary)
                }
                Spacer()
                if !note.isRead {
                    Circle().fill(Color.blue).frame(width: 8, height: 8)
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .background(note.isRead ? Color.clear : Color.blue.opacity(0.04))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        Divider().padding(.leading, 64)
    }

    // MARK: - Routing

    private func handleTap(_ note: LokipsNotification) async {
        // Mark read first (optimistic in NotificationStore + local list).
        if !note.isRead {
            if let idx = items.firstIndex(where: { $0.id == note.id }) {
                items[idx].isRead = true
            }
            await notificationStore.markRead(note.id)
        }
        // Route based on type.
        switch note.type {
        case .like, .repost, .reply, .toolLike:
            if let postId = note.postId {
                path.append(FeedTabView.Route.post(postId))
            }
        case .follow, .followRequest, .followAccepted:
            if let handle = note.payload?.userHandle {
                path.append(FeedTabView.Route.profile(handle))
            }
        case .message:
            // P4 will route to ConversationView via the conversationId.
            break
        case .collaborationRequest:
            // P6 (Tools) will route to ToolDetailView.
            break
        case .unknown:
            break
        }
    }

    // MARK: - Loading

    private func refresh() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let (notes, cursor) = try await service.list(filter: filter, cursor: nil, limit: 20)
            items = notes
            nextCursor = cursor
        } catch let err as APIError {
            error = err
        } catch {
            // best-effort
        }
    }

    private func loadMore() async {
        guard let cursor = nextCursor, !isLoadingMore else { return }
        isLoadingMore = true
        defer { isLoadingMore = false }
        do {
            let (notes, next) = try await service.list(filter: filter, cursor: cursor, limit: 20)
            items.append(contentsOf: notes)
            nextCursor = next
        } catch {
            // best-effort
        }
    }

    private func tint(for type: NotificationType) -> Color {
        switch type {
        case .like, .toolLike:       return .pink
        case .repost:                return .green
        case .reply:                 return .blue
        case .message:               return .purple
        case .follow, .followAccepted: return .indigo
        case .followRequest:         return .orange
        case .collaborationRequest:  return .teal
        case .unknown:               return .secondary
        }
    }
}

#Preview {
    NotificationsView()
        .environment(\.notificationStore, NotificationStore())
}
