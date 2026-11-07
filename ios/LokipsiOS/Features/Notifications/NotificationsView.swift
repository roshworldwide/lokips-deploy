import SwiftUI

struct NotificationsView: View {
    @Environment(\.displayScale) private var displayScale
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
    @State private var seenBuffer: Set<String> = []
    @State private var seenTask: Task<Void, Never>?
    /// Shown read here but not yet stored by the server (`flushSeen`).
    @State private var unsentReads: Set<String> = []
    @State private var readRetries = 0
    private let followService = FollowService()

    private let service = NotificationService()

    var body: some View {
        NavigationStack(path: $path) {
            VStack(spacing: 0) {
                filterTabs
                Divider().overlay(Color.lokipsBorder)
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
                    if localUnreadCount > 0 || notificationStore.unreadCount > 0 {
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

    private func tabLabel(for f: NotificationFilter) -> String {
        f == .comments ? "Replies" : f.label
    }

    private var showRequests: Bool {
        (filter == .all || filter == .follows) && !pendingRequests.isEmpty
    }

    /// Unread rows the user can actually see. The bell follows the server's
    /// count, which also includes rows this screen hides (transients older than
    /// the pages we fetched, and activity from since-deactivated accounts), so
    /// "Mark all read" is offered whenever EITHER is non-zero — gating it on
    /// this alone hid the only escape hatch in exactly the case where the badge
    /// was unclearable.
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
                            NameWithBadges(text: req.name,
                                           isVerified: req.isVerified,
                                           plan: req.subscriptionTier,
                                           nameFont: .lokips(15, .semibold))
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
                        // A5: the badges sit inside the sentence, right
                        // after the first person's name, and wrap with it.
                        summaryLine(note)
                            .foregroundStyle(.lokipsInk)
                            .lineLimit(2)
                            .accessibilityLabel(spokenSummary(note))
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
                // A2.2: a drop mention shows the drop it is about.
                if note.type == .dropMention,
                   let thumb = note.payload?.dropThumbnailUrl,
                   let url = URL(string: thumb) {
                    CachedImage(url: url) { phase in
                        switch phase {
                        case .success(let image): image.resizable().scaledToFill()
                        default: Color.lokipsHover
                        }
                    }
                    .frame(width: 40, height: 56)
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .accessibilityHidden(true)
                }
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

    /// Engagement pushes are hidden from the list, but the server still counts
    /// them as unread — leave them and the bell keeps a badge the user can
    /// never clear by reading. Mark them read the moment we see them, since
    /// the push itself was the delivery.
    private func retireTransient(_ notes: [LokipsNotification]) {
        let ids = notes.filter { !$0.type.persistsInApp && !$0.isRead }.map(\.id)
        guard !ids.isEmpty else { return }
        Task {
            try? await service.markSeen(ids)
            await notificationStore.refresh()
        }
    }

    private func flushSeen() async {
        let fresh = seenBuffer.filter { id in items.contains { $0.id == id && !$0.isRead } }
        seenBuffer.removeAll()
        for idx in items.indices where fresh.contains(items[idx].id) {
            items[idx].isRead = true
        }
        for _ in fresh { notificationStore.decrementUnread() }
        // Rows already drawn read whose earlier call the server refused go
        // again with this one.
        let ids = fresh.union(unsentReads)
        guard !ids.isEmpty else { return }
        let wasRetry = !unsentReads.isEmpty
        do {
            try await service.markSeen(Array(ids))
            unsentReads.subtract(ids)
            readRetries = 0
            if wasRetry { await notificationStore.refresh() }
        } catch {
            unsentReads.formUnion(ids)
            await notificationStore.refresh()
            scheduleReadRetry(after: error)
        }
    }

    /// A read the server refused stays queued and is sent again — after the
    /// server's `Retry-After` on a 429, otherwise 2, 5, 15, then every 30 s
    /// while the screen is alive. Without this the row looked read here and
    /// came back unread on the next load from the server.
    private func scheduleReadRetry(after error: Error) {
        if case APIError.unauthorized = error { return }
        let backoff: [TimeInterval] = [2, 5, 15, 30]
        var delay = backoff[min(readRetries, backoff.count - 1)]
        if case APIError.rateLimited(let retryAfter) = error, let retryAfter {
            delay = max(delay, retryAfter)
        }
        readRetries += 1
        seenTask?.cancel()
        seenTask = Task {
            try? await Task.sleep(nanoseconds: UInt64(delay * 1_000_000_000))
            if Task.isCancelled { return }
            await flushSeen()
        }
    }

    private func handleTap(_ note: LokipsNotification) async {
        if !note.isRead {
            if let idx = items.firstIndex(where: { $0.id == note.id }) {
                items[idx].isRead = true
            }
            if !(await notificationStore.markRead(note.id)) {
                unsentReads.insert(note.id)
                scheduleReadRetry(after: APIError.invalidResponse)
            }
        }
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
            var userInfo: [AnyHashable: Any] = [:]
            if let conversationId = note.conversationId {
                userInfo["conversationId"] = conversationId
            }
            if let name = note.payload?.userName {
                userInfo["otherUserName"] = name
            }
            NotificationCenter.default.post(name: .lokipsOpenConversation, object: nil, userInfo: userInfo)
        case .collaborationRequest:
            path.append(MoreRoute.manageProjects)
        case .collaborationAccepted:
            if let toolId = note.toolId {
                path.append(MoreRoute.tool(toolId))
            } else if let handle = note.payload?.userHandle {
                path.append(FeedTabView.Route.profile(handle))
            }
        case .collaborationInvite:
            if let toolId = note.toolId {
                path.append(MoreRoute.tool(toolId))
            } else {
                path.append(MoreRoute.manageProjects)
            }
        case .toolVersion:
            if let toolId = note.toolId { path.append(MoreRoute.tool(toolId)) }
        case .toolVersionApproved, .toolVersionRejected:
            path.append(MoreRoute.manageProjects)
        case .resumeParseFailed:
            path.append(MoreRoute.settings())
        case .subscriptionCancelled:
            path.append(MoreRoute.premium)
        case .dropMention:
            // Drops, opening on the drop itself when the notification says
            // which one; otherwise the author's ring, as before (A2.2).
            NotificationCenter.default.post(
                name: .lokipsOpenDrops, object: nil,
                userInfo: note.payload?.dropId.map { ["dropId": $0] }
            )
        // Never rendered (filtered by `persistsInApp`), so never tapped.
        case .referFriendJoined, .referFriendFollowed, .referReady, .referGiftSent,
             .campaign, .postLowReach, .collabPending, .videoFollowDispatched, .unknown:
            break
        }
    }

    /// How many all-transient pages to skip before giving up, so a pathological
    /// backlog can't hold the screen in a fetch loop.
    private static let maxTransientPageSkips = 10

    /// Fetches until at least one row survives `persistsInApp`.
    ///
    /// The server pages over raw rows and the transient filter runs here, so a
    /// page can filter down to nothing. That used to strand the list: with no
    /// rendered row there is no `onAppear` to call `loadMore`, so a run of 20+
    /// campaign rows showed "No notifications yet" while real activity sat one
    /// cursor away. Keep paging until there is something to show — or until
    /// the server runs out.
    private func fetchVisible(
        startingAt cursor: String?
    ) async throws -> (visible: [LokipsNotification], next: String?, seen: [LokipsNotification]) {
        var visible: [LokipsNotification] = []
        var seen: [LokipsNotification] = []
        var next = cursor
        var pages = 0
        repeat {
            let (notes, following) = try await service.list(filter: filter, cursor: next, limit: 20)
            seen.append(contentsOf: notes)
            visible.append(contentsOf: notes.filter { $0.type.persistsInApp })
            next = following
            pages += 1
        } while visible.isEmpty && next != nil && pages < Self.maxTransientPageSkips
        return (visible, next, seen)
    }

    private func refresh() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let (visible, next, seen) = try await fetchVisible(startingAt: nil)
            items = visible
            nextCursor = next
            retireTransient(seen)
            error = nil
        } catch let err as APIError {
            error = err
        } catch {
        }
        pendingRequests = (try? await followService.pendingRequests()) ?? []
    }

    private func loadMore() async {
        guard let cursor = nextCursor, !isLoadingMore else { return }
        isLoadingMore = true
        defer { isLoadingMore = false }
        do {
            let (visible, next, seen) = try await fetchVisible(startingAt: cursor)
            items.append(contentsOf: visible)
            nextCursor = next
            retireTransient(seen)
        } catch {
        }
    }

    /// The row's sentence. When it starts with the actor's name, the name
    /// is drawn with its badges inline and the rest follows; otherwise the
    /// summary is drawn as it always was.
    @MainActor
    private func summaryLine(_ note: LokipsNotification) -> Text {
        let weight: Font.Weight = note.isRead ? .regular : .semibold
        let font = NameFont.lokips(14, weight)
        guard let rest = note.summaryAfterActor else {
            return Text(note.summary).font(font.font)
        }
        return inlineName(note.actorName,
                          isVerified: note.actorIsVerified,
                          plan: note.actorPlan,
                          nameFont: font,
                          scale: displayScale)
            + Text(rest).font(font.font)
    }

    /// Spoken in words: an image inside a `Text` has no label of its own.
    private func spokenSummary(_ note: LokipsNotification) -> String {
        guard let rest = note.summaryAfterActor else { return note.summary }
        return spokenName(note.actorName,
                          isVerified: note.actorIsVerified,
                          plan: note.actorPlan) + rest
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
        case .collaborationAccepted,
             .collaborationInvite:   return .lokipsSuccess
        case .toolVersion,
             .toolVersionApproved:   return .lokipsSuccess
        case .toolVersionRejected,
             .resumeParseFailed:     return .lokipsLike
        case .subscriptionCancelled: return .lokipsMuted
        case .dropMention:           return .lokipsBlue
        case .campaign, .postLowReach, .collabPending,
             .videoFollowDispatched,
             .referFriendJoined, .referFriendFollowed, .referReady, .referGiftSent,
             .unknown:               return .lokipsMuted
        }
    }
}

#Preview {
    NotificationsView()
        .environment(\.notificationStore, NotificationStore())
}
