import SwiftUI

/// Single club — header, segmented Posts/Announcements/Members/About tabs,
/// join/leave with the full member-status state machine. Mirrors Android
/// `ClubDetailScreen`.
struct ClubDetailView: View {
    let clubId: String
    @Binding var path: NavigationPath

    @Environment(\.authStore) private var authStore
    @Environment(\.feedStore) private var feedStore

    @State private var club: Club?
    @State private var members: [ClubMember] = []
    @State private var posts: [Post] = []
    @State private var tab: Tab = .posts
    @State private var isLoading = false
    @State private var isMutating = false
    @State private var error: APIError?
    @State private var showCompose = false
    @State private var notificationsEnabled = true

    enum Tab: Hashable { case posts, announcements, members, about }

    private let service = ClubService()

    private var isOwnerSelf: Bool {
        club?.ownerId == authStore.user?.id
    }

    var body: some View {
        Group {
            if let club {
                content(club)
            } else if isLoading {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                EmptyStateView(
                    systemImage: "exclamationmark.triangle",
                    title: "Club not found",
                    message: "The club you're looking for doesn't exist.",
                    action: ("Back to Clubs", { if !path.isEmpty { path.removeLast() } })
                )
            }
        }
        .navigationTitle(club?.name ?? "Club")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let club {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    // Share a real link (web /club/:id) — a bare string share
                    // gave recipients nothing to open (same class as issue 7).
                    ShareLink(
                        item: ShareLinks.club(club.id),
                        subject: Text("Check out the \(club.name) club on Lokips")
                    ) {
                        Image(systemName: "square.and.arrow.up")
                    }
                    Button { notificationsEnabled.toggle() } label: {
                        Image(systemName: notificationsEnabled ? "bell.fill" : "bell.slash.fill")
                    }
                    .accessibilityLabel(notificationsEnabled ? "Mute notifications" : "Unmute notifications")
                }
            }
        }
        .task {
            await Analytics.shared.track(.clubOpened, ["club_id": .string(clubId)])
            await load()
        }
        .refreshable { await load() }
        // Membership changed on another clubs surface (e.g. the list under
        // this screen, or a second detail of the same club) — patch in place
        // so this header never renders a stale Join/Request button.
        .onReceive(NotificationCenter.default.publisher(for: .lokipsClubMembershipChanged)) { note in
            guard note.userInfo?["clubId"] as? String == clubId else { return }
            let status = (note.userInfo?["status"] as? String).flatMap(ClubMemberStatus.init(rawValue:))
            applyMembershipChange(status)
        }
        .sheet(isPresented: $showCompose) {
            if let club {
                NavigationStack {
                    ComposePostView(clubId: club.id) { newPost in
                        // Optimistic prepend without going through FeedStore
                        // (club posts are filtered out of the global feeds).
                        posts.insert(newPost, at: 0)
                    }
                }
            }
        }
    }

    // MARK: - Body content

    @ViewBuilder
    private func content(_ club: Club) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                header(club)
                Divider().overlay(Color.lokipsBorder).padding(.top, 16)
                tabBar
                Divider().overlay(Color.lokipsBorder)
                tabContent(club)
                Spacer().frame(height: 24)
            }
        }
    }

    @ViewBuilder
    private func header(_ club: Club) -> some View {
        ZStack(alignment: .bottomLeading) {
            Group {
                if let banner = club.banner, !banner.isEmpty, let url = URL(string: banner) {
                    CachedImage(url: url) { phase in
                        if case .success(let img) = phase { img.resizable().scaledToFill() }
                        else { Color.lokipsHover }
                    }
                } else {
                    LinearGradient(colors: [.indigo.opacity(0.25), .teal.opacity(0.25)],
                                   startPoint: .topLeading, endPoint: .bottomTrailing)
                }
            }
            .frame(height: 120)
            .clipped()

            UserAvatar(name: club.name, imageURL: club.avatar, size: 64)
                .overlay(Circle().stroke(Color.lokipsBackground, lineWidth: 4))
                .offset(x: 16, y: 32)
        }

        Spacer().frame(height: 36)

        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                Text(club.name).font(LokipsFont.sans(20, .bold)).foregroundStyle(.lokipsInk)
                if club.isVerified {
                    Image(systemName: "crown.fill")
                        .font(.system(size: 16))
                        .foregroundStyle(Color.lokipsBlue)
                        .accessibilityLabel("Verified")
                }
                if club.isPrivate {
                    Image(systemName: "lock.fill")
                        .font(.system(size: 12)).foregroundStyle(.lokipsMuted)
                        .accessibilityLabel("Private")
                }
            }
            if let category = club.category, !category.isEmpty {
                Text(category.prefix(1).capitalized + category.dropFirst())
                    .font(LokipsFont.sans(12, .semibold))
                    .foregroundStyle(.lokipsMuted)
            }
            if !club.description.isEmpty {
                Text(club.description).font(LokipsFont.sans(14)).padding(.top, 4)
            }
            HStack(spacing: 12) {
                let isAdmin = club.memberRole == .owner || club.memberRole == .admin
                Button {
                    if isAdmin { path.append(MoreRoute.clubAdmin(club.id)) }
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: "person.2.fill")
                            .font(.system(size: 12)).foregroundStyle(.lokipsMuted)
                        Text("\(CompactNumber.format(club.memberCount)) members")
                            .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                    }
                }
                .buttonStyle(.plain)
                .disabled(!isAdmin)
                if let role = club.memberRole {
                    ClubRoleBadge(role: role)
                }
            }
            .padding(.top, 4)
            actionRow(for: club).padding(.top, 10)
        }
        .padding(.horizontal, 16)
    }

    /// The join affordance renders from the SERVER-fetched memberStatus (the
    /// detail refetches on entry), so a pending/declined request persists
    /// across navigation instead of resetting to "Request to join".
    @ViewBuilder
    private func actionRow(for club: Club) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            if club.memberStatus == .declined {
                Text("Request declined")
                    .font(LokipsFont.sans(13, .semibold))
                    .foregroundStyle(.lokipsError)
            }
            HStack(spacing: 8) {
                if club.memberStatus == .pending {
                    // Waiting on an admin — tap cancels the request.
                    outlinedAction("Requested / Pending", enabled: !isMutating && !isOwnerSelf) {
                        Task { await leave(club) }
                    }
                } else if club.memberStatus == .declined {
                    // Declined — re-requesting moves the status back to 'pending'.
                    filledAction("Request to join", enabled: !isMutating) {
                        Task { await join(club) }
                    }
                } else if club.isMember == true {
                    // Leave — disabled for the owner (can't leave own club).
                    outlinedAction("Leave", enabled: !isMutating && !isOwnerSelf) {
                        Task { await leave(club) }
                    }
                } else {
                    filledAction(club.requiresApproval ? "Request to join" : "Join",
                                 enabled: !isMutating) {
                        Task { await join(club) }
                    }
                }

                // Owner / admin shortcut into the admin panel.
                if club.memberRole == .owner || club.memberRole == .admin {
                    Button {
                        path.append(MoreRoute.clubAdmin(club.id))
                    } label: {
                        Image(systemName: "gearshape.fill")
                            .font(.system(size: 16))
                            .foregroundStyle(.lokipsInk)
                            .padding(.horizontal, 14)
                            .frame(height: 40)
                            .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
                            .contentShape(Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Manage club")
                }
            }
        }
    }

    private func filledAction(_ text: String, enabled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(text)
                .font(LokipsFont.sans(15, .semibold))
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity)
                .frame(height: 40)
                .background(enabled ? Color.lokipsBlue : Color.lokipsBlueDisabled)
                .clipShape(Capsule())
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
    }

    private func outlinedAction(_ text: String, enabled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(text)
                .font(LokipsFont.sans(15, .semibold))
                .foregroundStyle(enabled ? Color.lokipsInk : Color.lokipsMuted)
                .frame(maxWidth: .infinity)
                .frame(height: 40)
                .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
    }

    // MARK: - Tabs

    private var tabBar: some View {
        HStack(spacing: 0) {
            tabButton("Posts", .posts)
            tabButton("Announcements", .announcements)
            tabButton("Members", .members)
            tabButton("About", .about)
        }
        .frame(height: 44)
    }

    private func tabButton(_ title: String, _ value: Tab) -> some View {
        Button { withAnimation(.snappy(duration: 0.18)) { tab = value } } label: {
            VStack(spacing: 6) {
                Text(title)
                    .font(LokipsFont.sans(13, tab == value ? .bold : .regular))
                    .foregroundStyle(tab == value ? Color.lokipsInk : Color.lokipsMuted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                Capsule().fill(tab == value ? Color.lokipsInk : Color.clear)
                    .frame(width: 28, height: 3)
            }
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder
    private func tabContent(_ club: Club) -> some View {
        switch tab {
        case .posts: postsTab(club)
        case .announcements: announcementsTab
        case .members: membersTab
        case .about: aboutTab(club)
        }
    }

    @ViewBuilder
    private func postsTab(_ club: Club) -> some View {
        // Active members can post in the club (reuses ComposePost with clubId).
        if club.isMember == true {
            Button { showCompose = true } label: {
                Text("+ Post in this club")
                    .font(LokipsFont.sans(15, .semibold))
                    .foregroundStyle(Color.lokipsBlue)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(16)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Divider().overlay(Color.lokipsBorder)
        }
        if posts.isEmpty {
            EmptyStateView(
                systemImage: "text.bubble",
                title: "No posts yet",
                message: club.isMember == true ? "Be the first to post in this club." : nil
            )
        } else {
            LazyVStack(spacing: 0) {
                ForEach(posts) { post in
                    PostCardView(
                        postId: post.id,
                        onOpenDetail: { p in path.append(FeedTabView.Route.post(p.id)) },
                        onOpenProfile: { handle in path.append(FeedTabView.Route.profile(handle)) },
                        onOpenHashtag: { tag in path.append(FeedTabView.Route.hashtag(tag)) }
                    )
                }
            }
        }
    }

    /// BACKEND-GAP (same as Android/web): the web reads club announcements from
    /// localStorage; there is no `/clubs/:id/announcements` endpoint, so the
    /// app renders the empty state only.
    private var announcementsTab: some View {
        EmptyStateView(
            systemImage: "megaphone",
            title: "No announcements yet.",
            message: nil
        )
    }

    /// Members tab — `service.members` returns only ACTIVE members
    /// (server-filtered), matching Android.
    @ViewBuilder
    private var membersTab: some View {
        LazyVStack(spacing: 0) {
            ForEach(members) { member in
                Button { path.append(FeedTabView.Route.profile(member.user.username)) } label: {
                    HStack(spacing: 12) {
                        UserAvatar(name: member.user.name, imageURL: member.user.avatar, size: 40)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(member.user.name)
                                .font(LokipsFont.sans(15, .semibold))
                                .foregroundStyle(.lokipsInk)
                            Text("@\(member.user.username)")
                                .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                        }
                        Spacer()
                        ClubRoleBadge(role: member.role)
                    }
                    .padding(.horizontal, 16).padding(.vertical, 10)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                Divider().overlay(Color.lokipsBorder).padding(.leading, 68)
            }
        }
    }

    // MARK: - About

    private func aboutTab(_ club: Club) -> some View {
        let joinPolicy = club.requiresApproval ? "Join with approval"
            : club.isPrivate ? "Invite only"
            : "Anyone can join"
        let admins = members.filter { $0.role == .owner || $0.role == .admin }
        let recentMembers = members.sorted { $0.joinedAt > $1.joinedAt }.prefix(6)

        return VStack(alignment: .leading, spacing: 20) {
            if !club.description.isEmpty {
                section("Description") {
                    Text(club.description).font(LokipsFont.sans(14)).foregroundStyle(.lokipsInk)
                }
            }
            if !club.tags.isEmpty {
                section("Tags") {
                    FlowLayout(spacing: 6) {
                        ForEach(club.tags, id: \.self) { tag in
                            Text("#\(tag)")
                                .font(LokipsFont.sans(12, .medium))
                                .foregroundStyle(.lokipsInk)
                                .padding(.horizontal, 10).padding(.vertical, 6)
                                .background(Color.lokipsHover)
                                .clipShape(Capsule())
                        }
                    }
                }
            }

            // BACKEND-GAP (same as Android): the web "Club Rules" section reads
            // club.rules; the backend club model has no rules field, so the
            // section is omitted.

            if !admins.isEmpty {
                sectionHeading("crown.fill", "Admins")
                VStack(spacing: 10) {
                    ForEach(admins) { admin in aboutMemberRow(admin, showBadge: true) }
                }
            }

            if !recentMembers.isEmpty {
                sectionHeading("person.2.fill", "Recent Members")
                VStack(spacing: 10) {
                    ForEach(Array(recentMembers)) { member in aboutMemberRow(member, showBadge: false) }
                }
            }

            sectionHeading("clock.fill", "Club Details")
            VStack(spacing: 8) {
                detailRow("Created", RelativeTime.absolute(fromUnixMs: club.createdAt))
                if let category = club.category, !category.isEmpty {
                    detailRow("Category", category.prefix(1).capitalized + category.dropFirst())
                }
                detailRow("Privacy", club.isPrivate ? "Private" : "Public")
                detailRow("Join Policy", joinPolicy)
                // BACKEND-GAP (same as Android): web shows a Location row from
                // club.location; not in the model.
            }
        }
        .padding(16)
    }

    private func aboutMemberRow(_ member: ClubMember, showBadge: Bool) -> some View {
        HStack(spacing: 12) {
            UserAvatar(name: member.user.name, imageURL: member.user.avatar, size: 40)
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text(member.user.name)
                        .font(LokipsFont.sans(14, .semibold))
                        .foregroundStyle(.lokipsInk)
                    if showBadge { ClubRoleBadge(role: member.role) }
                }
                Text("@\(member.user.username)")
                    .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                Text("Joined \(RelativeTime.monthYear(fromUnixMs: member.joinedAt))")
                    .font(LokipsFont.sans(11)).foregroundStyle(.lokipsMuted)
            }
            Spacer()
        }
        .padding(12)
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
    }

    private func detailRow(_ label: String, _ value: String) -> some View {
        HStack {
            Text(label).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
            Spacer()
            Text(value).font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
        }
    }

    private func sectionHeading(_ systemImage: String, _ title: String) -> some View {
        HStack(spacing: 6) {
            Image(systemName: systemImage)
                .font(.system(size: 16))
                .foregroundStyle(.lokipsInk)
            Text(title).font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk)
        }
    }

    private func section<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title).font(LokipsFont.sans(12, .semibold)).foregroundStyle(.lokipsMuted)
            content()
        }
    }

    // MARK: - Loading + actions

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        async let clubTask: Club? = try? service.fetch(clubId)
        async let postsTask: [Post] = (try? service.posts(clubId)) ?? []
        async let membersTask: [ClubMember] = (try? service.members(clubId)) ?? []
        let (c, p, m) = await (clubTask, postsTask, membersTask)
        if let c { club = c }
        posts = p
        members = m
        // Seed the SSOT cache only so engagement counts stay live — never
        // `prepend`, which would splice club posts into the Home For You tab.
        // Club posts are excluded from the main feeds server-side
        // (`p.club_id IS NULL`). Mirrors Android's `feedStore.cache(posts)`.
        feedStore.cache(p)
    }

    /// Patch membership from a `.lokipsClubMembershipChanged` broadcast (the
    /// viewer joined/left via the clubs LIST while this detail is in the
    /// stack). Idempotent for self-posted notifications — the count only
    /// moves on an actual active⇄non-active transition.
    private func applyMembershipChange(_ status: ClubMemberStatus?) {
        guard var c = club else { return }
        let wasActive = c.isMember == true
        let isActive = status == .active
        if isActive && !wasActive { c.memberCount += 1 }
        if !isActive && wasActive { c.memberCount = max(0, c.memberCount - 1) }
        c.isMember = isActive
        c.memberStatus = status
        c.memberRole = isActive ? (c.memberRole ?? .member) : nil
        club = c
    }

    /// Join / re-request. 'active' on open clubs; 'pending' when approval is
    /// needed (including a re-request after a declined one).
    private func join(_ club: Club) async {
        guard !isMutating else { return }
        isMutating = true
        defer { isMutating = false }
        do {
            let status = try await service.join(club.id)
            await Analytics.shared.track(.clubJoined, ["club_id": .string(club.id)])
            self.club?.isMember = status == .active
            self.club?.memberStatus = status
            self.club?.memberRole = status == .active ? .member : nil
            if status == .active { self.club?.memberCount += 1 }
            // Tell the clubs list (and any other surface) so the state
            // survives pop-back instead of reverting to "Join"/"Request".
            postClubMembershipChange(clubId: club.id, status: status)
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't join",
                                  systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {
            ToastCenter.shared.show("Couldn't join",
                                  systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    /// Leave the club — also cancels a pending request (server no-ops the row).
    private func leave(_ club: Club) async {
        guard !isMutating else { return }
        isMutating = true
        defer { isMutating = false }
        do {
            try await service.leave(club.id)
            let wasActive = self.club?.memberStatus == .active
            self.club?.isMember = false
            self.club?.memberStatus = nil
            self.club?.memberRole = nil
            if wasActive, let count = self.club?.memberCount, count > 0 {
                self.club?.memberCount = count - 1
            }
            // Covers leave AND cancel-request — the list's row resets too.
            postClubMembershipChange(clubId: club.id, status: nil)
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't leave",
                                  systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {
            ToastCenter.shared.show("Couldn't leave",
                                  systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }
}
