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
    @State private var pendingRequests: [User] = []
    @State private var pendingBusy: Set<String> = []
    /// Seen-on-view: unread ids that have scrolled into view, waiting for the
    /// debounced bulk POST /notifications/read.
    @State private var seenBuffer: Set<String> = []
    @State private var seenTask: Task<Void, Never>?
    private let followService = FollowService()

    private let service = NotificationService()

    var body: some View {
        NavigationStack(path: $path) {
            VStack(spacing: 0) {
                filterTabs
                Divider().overlay(Color.lokipsBorder)
                // A failed fetch has to say so — otherwise the empty state
                // below claims the account simply has no activity.
                if let error {
                    Text(error.errorDescription ?? "Failed to load notifications")
                        .font(LokipsFont.sans(13, .medium))
                        .foregroundStyle(.lokipsLike)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 16)
                        .padding(.vertical, 12)
                        .background(Color.lokipsLike.opacity(0.08))
                    Divider().overlay(Color.lokipsBorder)
                }
                content
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            .frame(maxHeight: .infinity, alignment: .top)
            .background(Color.lokipsBackground)
            .navigationTitle("Notifications")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    DrawerAvatar()
                }
                ToolbarItem(placement: .topBarTrailing) {
                    // Hidden once everything on the page is read — nothing to
                    // mark (NotificationsScreen.kt:164).
                    if localUnreadCount > 0 {
                        Button("Mark all read") { showMarkAllConfirm = true }
                            .font(LokipsFont.sans(15, .semibold))
                            .foregroundStyle(.lokipsBlue)
                    }
                }
            }
            .navigationDestination(for: FeedTabView.Route.self) { route in
                switch route {
                case .post(let id):       PostDetailView(postId: id, path: $path)
                case .profile(let handle): ProfileView(username: handle, path: $path)
                // A hashtag opens the SAME results a typed search does
                // (client 2026-08-10).
                case .hashtag(let tag):    SearchResultsScreen(query: "#\(tag)", path: $path)
                }
            }
            .navigationDestination(for: MoreRoute.self) { route in
                MoreRouteView(route: route, path: $path)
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

    // MARK: - Filter tabs (web underline tabs)

    private var filterTabs: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 0) {
                ForEach(NotificationFilter.allCases, id: \.self) { f in
                    let isSelected = filter == f
                    Button { filter = f } label: {
                        VStack(spacing: 6) {
                            Text(tabLabel(for: f))
                                .font(LokipsFont.sans(15, isSelected ? .bold : .regular))
                                .foregroundStyle(isSelected ? Color.lokipsInk : Color.lokipsMuted)
                                .padding(.horizontal, 16)
                            Capsule()
                                .fill(isSelected ? Color.lokipsBlue : Color.clear)
                                .frame(height: 3)
                        }
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.top, 8)
        }
        .frame(height: 44)
        .fixedSize(horizontal: false, vertical: true)
    }

    /// Display copy for the filter tabs. "Replies" reads better than the model's
    /// "Comments" — the wire value stays `comments` (backend filter param).
    private func tabLabel(for f: NotificationFilter) -> String {
        f == .comments ? "Replies" : f.label
    }

    // MARK: - Content

    private var showRequests: Bool {
        (filter == .all || filter == .follows) && !pendingRequests.isEmpty
    }

    /// Unread count for the loaded page only — the references gate "Mark all
    /// read" on this, not on the global badge in `notificationStore`.
    private var localUnreadCount: Int {
        items.filter { !$0.isRead }.count
    }

    @ViewBuilder
    private var pendingRequestsSection: some View {
        if showRequests {
            HStack {
                Text("Follow requests").font(LokipsFont.sans(15, .bold)).foregroundStyle(.lokipsInk)
                Text("\(pendingRequests.count)").font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsMuted)
                Spacer()
            }
            .padding(.horizontal, 16).padding(.top, 12).padding(.bottom, 4)
            ForEach(pendingRequests) { req in
                HStack(spacing: 10) {
                    Button { path.append(FeedTabView.Route.profile(req.username)) } label: {
                        UserAvatar(name: req.name, imageURL: req.avatar, size: 40)
                    }.buttonStyle(.plain)
                    VStack(alignment: .leading, spacing: 1) {
                        HStack(spacing: 4) {
                            Text(req.name).font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                            SubscriptionBadge(tier: req.subscriptionTier, size: 13)
                        }
                        Text("@\(req.username) · wants to follow you").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted).lineLimit(1)
                    }
                    Spacer()
                    if pendingBusy.contains(req.id) {
                        ProgressView().scaleEffect(0.8)
                    } else {
                        Button { Task { await respond(req, accept: true) } } label: {
                            Image(systemName: "checkmark.circle.fill").font(.system(size: 26)).foregroundStyle(.lokipsBlue)
                        }
                        Button { Task { await respond(req, accept: false) } } label: {
                            Image(systemName: "xmark.circle.fill").font(.system(size: 26)).foregroundStyle(.lokipsMuted)
                        }
                    }
                }
                .padding(.horizontal, 16).padding(.vertical, 8)
            }
            Divider().overlay(Color.lokipsBorder)
        }
    }

    private func respond(_ req: User, accept: Bool) async {
        pendingBusy.insert(req.id)
        defer { pendingBusy.remove(req.id) }
        do {
            if accept { try await followService.acceptRequest(req.id) }
            else { try await followService.declineRequest(req.id) }
            pendingRequests.removeAll { $0.id == req.id }
        } catch {
            ToastCenter.shared.show("Couldn't update the request.", systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    @ViewBuilder
    private var content: some View {
        if isLoading && items.isEmpty && pendingRequests.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if items.isEmpty && !showRequests && error == nil {
            EmptyStateView(
                systemImage: "bell.slash",
                title: "No notifications yet",
                message: "When someone interacts with your posts or profile, you'll see it here."
            )
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    pendingRequestsSection
                    ForEach(items) { note in
                        notificationRow(note)
                            .onAppear {
                                queueSeen(note)
                                if note.id == items.last?.id { Task { await loadMore() } }
                            }
                    }
                    // Spinner and terminal footer are mutually exclusive.
                    if isLoadingMore {
                        ProgressView().padding(.vertical, 16)
                    } else if nextCursor == nil && !items.isEmpty {
                        Text("You're all caught up")
                            .font(LokipsFont.sans(12))
                            .foregroundStyle(.lokipsMuted)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 24)
                    }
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
                        .font(LokipsFont.sans(14, .bold))
                        .foregroundStyle(tint(for: note.type))
                }

                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        if let avatar = note.payload?.userAvatar, let actorName = note.payload?.userName {
                            UserAvatar(name: actorName, imageURL: avatar, size: 22)
                        }
                        Text(note.summary)
                            .font(LokipsFont.sans(14, note.isRead ? .regular : .semibold))
                            .foregroundStyle(.lokipsInk)
                            .lineLimit(2)
                    }
                    if let preview = note.preview, !preview.isEmpty {
                        Text(preview)
                            .font(LokipsFont.sans(13))
                            .foregroundStyle(.lokipsMuted)
                            .lineLimit(2)
                    }
                    Text(RelativeTime.short(fromUnixMs: note.createdAt))
                        .font(LokipsFont.sans(12))
                        .foregroundStyle(.lokipsMuted)
                }
                Spacer()
                if !note.isRead {
                    Circle().fill(Color.lokipsBlue).frame(width: 8, height: 8)
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .background(note.isRead ? Color.clear : Color.lokipsBlue.opacity(0.05))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        Divider().overlay(Color.lokipsBorder).padding(.leading, 64)
    }

    // MARK: - Seen-on-view

    /// Buffer an unread row the moment it scrolls into view, then flush the
    /// batch after a ~700 ms debounce — scrolling through the page clears the
    /// unread highlights with one bulk server call, no tap needed.
    private func queueSeen(_ note: LokipsNotification) {
        guard !note.isRead, !seenBuffer.contains(note.id) else { return }
        seenBuffer.insert(note.id)
        seenTask?.cancel()
        seenTask = Task {
            try? await Task.sleep(nanoseconds: 700_000_000)
            if Task.isCancelled { return }
            await flushSeen()
        }
    }

    private func flushSeen() async {
        let ids = seenBuffer.filter { id in items.contains { $0.id == id && !$0.isRead } }
        seenBuffer.removeAll()
        guard !ids.isEmpty else { return }
        // Optimistic: clear the unread highlight + decrement the badge now.
        for idx in items.indices where ids.contains(items[idx].id) {
            items[idx].isRead = true
        }
        for _ in ids { notificationStore.decrementUnread() }
        do {
            try await service.markSeen(Array(ids))
        } catch {
            // Rollback via server truth.
            await notificationStore.refresh()
        }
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
            // Broadcast — MainTabView switches to the Messages tab and
            // InboxView pushes the matching ConversationView onto its stack.
            var userInfo: [AnyHashable: Any] = [:]
            if let conversationId = note.conversationId {
                userInfo["conversationId"] = conversationId
            }
            if let name = note.payload?.userName {
                userInfo["otherUserName"] = name
            }
            NotificationCenter.default.post(name: .lokipsOpenConversation, object: nil, userInfo: userInfo)
        case .collaborationRequest:
            // Collaboration requests live in Manage Projects → Requests tab.
            path.append(MoreRoute.manageProjects)
        case .collaborationAccepted:
            // "X accepted your collaboration request on <tool>" → open the
            // tool itself (its Libraries are unlocked now). Fall back to the
            // accepter's profile if the tool id is ever missing.
            if let toolId = note.toolId {
                path.append(MoreRoute.tool(toolId))
            } else if let handle = note.payload?.userHandle {
                path.append(FeedTabView.Route.profile(handle))
            }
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
            error = nil
        } catch let err as APIError {
            error = err
        } catch {
            // best-effort
        }
        pendingRequests = (try? await followService.pendingRequests()) ?? []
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
        case .like, .toolLike:       return .lokipsLike
        case .repost:                return .lokipsSuccess
        case .reply:                 return .lokipsBlue
        case .message:               return .lokipsBlue
        case .follow, .followAccepted: return .lokipsBlue
        case .followRequest:         return .lokipsBlue
        case .collaborationRequest:  return .lokipsSuccess
        case .collaborationAccepted: return .lokipsSuccess
        case .unknown:               return .lokipsMuted
        }
    }
}

#Preview {
    NotificationsView()
        .environment(\.notificationStore, NotificationStore())
}
