import SwiftUI

/// Single club: header, segmented Posts/Members/About tabs, join/leave action.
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

    enum Tab: Hashable { case posts, members, about }

    private let service = ClubService()

    var body: some View {
        Group {
            if let club {
                content(club)
            } else if isLoading {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                EmptyStateView(
                    systemImage: "exclamationmark.triangle",
                    title: "Couldn't load club",
                    message: error?.errorDescription
                )
            }
        }
        .navigationTitle(club?.name ?? "Club")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .refreshable { await load() }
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
                Divider().padding(.top, 16)
                tabBar
                Divider()
                tabContent(club)
            }
        }
    }

    @ViewBuilder
    private func header(_ club: Club) -> some View {
        ZStack(alignment: .bottomLeading) {
            Group {
                if let banner = club.banner, let url = URL(string: banner) {
                    AsyncImage(url: url) { phase in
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
                .overlay(Circle().stroke(Color(.systemBackground), lineWidth: 4))
                .offset(x: 16, y: 32)
        }

        Spacer().frame(height: 36)

        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                Text(club.name).font(LokipsFont.sans(20, .bold))
                if club.isPrivate {
                    Image(systemName: "lock.fill")
                        .font(.system(size: 12)).foregroundStyle(.lokipsMuted)
                }
            }
            if let category = club.category, !category.isEmpty {
                Text(category.capitalized)
                    .font(LokipsFont.sans(12, .semibold))
                    .foregroundStyle(.lokipsMuted)
            }
            if !club.description.isEmpty {
                Text(club.description).font(LokipsFont.sans(14)).padding(.top, 4)
            }
            HStack(spacing: 12) {
                Label("\(club.memberCount)", systemImage: "person.2.fill")
                    .font(.system(size: 13)).foregroundStyle(.lokipsMuted)
                if let role = club.memberRole {
                    Text(role.rawValue.capitalized)
                        .font(LokipsFont.sans(11, .semibold))
                        .padding(.horizontal, 8).padding(.vertical, 3)
                        .background(role == .owner ? Color.purple.opacity(0.15) : Color.lokipsHover)
                        .foregroundStyle(role == .owner ? Color.purple : Color(.label))
                        .clipShape(Capsule())
                }
            }
            .padding(.top, 4)
            actionRow(for: club).padding(.top, 10)
        }
        .padding(.horizontal, 16)
    }

    @ViewBuilder
    private func actionRow(for club: Club) -> some View {
        HStack(spacing: 8) {
            if club.isMember == true {
                Button {
                    Task { await leave(club) }
                } label: {
                    Text(club.memberStatus == .pending ? "Cancel request" : "Leave")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .disabled(isMutating || club.ownerId == authStore.user?.id)

                if club.memberStatus == .active {
                    Button {
                        showCompose = true
                    } label: {
                        Label("Post", systemImage: "square.and.pencil")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                }
            } else {
                Button {
                    Task { await join(club) }
                } label: {
                    Text(club.requiresApproval ? "Request to join" : "Join")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .disabled(isMutating)
            }

            // Owner / admin shortcut into the admin panel.
            if club.memberRole == .owner || club.memberRole == .admin {
                Button {
                    path.append(MoreRoute.clubAdmin(club.id))
                } label: {
                    Image(systemName: "gearshape.fill")
                        .padding(.horizontal, 4)
                }
                .buttonStyle(.bordered)
            }
        }
    }

    private var tabBar: some View {
        HStack(spacing: 0) {
            tabButton("Posts", .posts)
            tabButton("Members", .members)
            tabButton("About", .about)
        }
        .frame(height: 44)
    }

    private func tabButton(_ title: String, _ value: Tab) -> some View {
        Button { withAnimation(.snappy(duration: 0.18)) { tab = value } } label: {
            VStack(spacing: 6) {
                Text(title)
                    .font(.system(size: 14, weight: tab == value ? .bold : .regular))
                    .foregroundStyle(tab == value ? Color(.label) : .secondary)
                Capsule().fill(tab == value ? Color(.label) : Color.clear).frame(height: 3)
            }
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder
    private func tabContent(_ club: Club) -> some View {
        switch tab {
        case .posts: postsTab
        case .members: membersTab
        case .about: aboutTab(club)
        }
    }

    @ViewBuilder
    private var postsTab: some View {
        if posts.isEmpty {
            EmptyStateView(
                systemImage: "text.bubble",
                title: "No posts yet",
                message: club?.isMember == true ? "Be the first to post in this club." : nil
            )
            .padding(.top, 20)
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

    @ViewBuilder
    private var membersTab: some View {
        LazyVStack(spacing: 0) {
            ForEach(members) { member in
                Button { path.append(FeedTabView.Route.profile(member.user.username)) } label: {
                    HStack(spacing: 12) {
                        UserAvatar(name: member.user.name, imageURL: member.user.avatar, size: 40)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(member.user.name).font(LokipsFont.sans(15, .semibold))
                            Text("@\(member.user.username)").font(.system(size: 13)).foregroundStyle(.lokipsMuted)
                        }
                        Spacer()
                        Text(member.role.rawValue.capitalized)
                            .font(LokipsFont.sans(11, .semibold))
                            .padding(.horizontal, 8).padding(.vertical, 3)
                            .background(member.role == .owner ? Color.purple.opacity(0.15) :
                                        member.role == .admin ? Color.lokipsBlue.opacity(0.15) :
                                        Color.lokipsHover)
                            .foregroundStyle(member.role == .owner ? Color.purple :
                                             member.role == .admin ? Color.blue :
                                             Color(.label))
                            .clipShape(Capsule())
                    }
                    .padding(.horizontal, 16).padding(.vertical, 10)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                Divider().overlay(Color.lokipsBorder).padding(.leading, 68)
            }
        }
    }

    private func aboutTab(_ club: Club) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            if !club.description.isEmpty {
                section("Description") {
                    Text(club.description).font(LokipsFont.sans(14))
                }
            }
            section("Privacy") {
                Text(club.isPrivate ? "Private — admins approve new members" : "Public — anyone can join")
                    .font(LokipsFont.sans(14))
            }
            if !club.tags.isEmpty {
                section("Tags") {
                    FlowLayout(spacing: 6) {
                        ForEach(club.tags, id: \.self) { tag in
                            Text("#\(tag)")
                                .font(LokipsFont.sans(12, .medium))
                                .padding(.horizontal, 10).padding(.vertical, 6)
                                .background(Color.lokipsHover)
                                .clipShape(Capsule())
                        }
                    }
                }
            }
            section("Created") {
                Text(RelativeTime.fullDateTime(fromUnixMs: club.createdAt))
                    .font(.system(size: 14))
                    .foregroundStyle(.lokipsMuted)
            }
        }
        .padding(16)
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
        // Push posts into FeedStore so engagement counts stay live.
        for post in p where feedStore.post(for: post.id) == nil {
            feedStore.prepend(post)
        }
    }

    private func join(_ club: Club) async {
        isMutating = true
        defer { isMutating = false }
        do {
            let status = try await service.join(club.id)
            self.club?.isMember = true
            self.club?.memberStatus = status
            self.club?.memberRole = .member
            if status == .active { self.club?.memberCount += 1 }
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't join",
                                  systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {}
    }

    private func leave(_ club: Club) async {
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
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't leave",
                                  systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {}
    }
}
