import SwiftUI

struct ToolDetailView: View {
    let toolId: String
    @Binding var path: NavigationPath

    @Environment(\.authStore) private var authStore

    @State private var tool: Tool?
    @State private var comments: [ToolComment] = []
    @State private var isLoading = false
    @State private var newComment: String = ""
    @State private var isPostingComment = false
    @State private var showCollabSheet = false
    @State private var showReportSheet = false
    @State private var error: APIError?

    // Publisher detail (web's Publisher sidebar card).
    @State private var publisher: User?
    @State private var publisherToolCount = 0
    @State private var isOpeningConversation = false

    // Web ToolDetail tabs.
    @State private var selectedTab: ToolTab = .overview
    @State private var versions: [ToolVersion] = []

    enum ToolTab: String, CaseIterable {
        case overview = "Overview", comments = "Comments"
        case libraries = "Libraries", collaborators = "Collaborators"
    }

    private let service = ToolService()
    private let userService = UserService()
    private let messageService = MessageService()

    var body: some View {
        Group {
            if let tool {
                ScrollView { content(tool) }
            } else if isLoading {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                EmptyStateView(
                    systemImage: "wrench.and.screwdriver",
                    title: "Couldn't load tool",
                    message: error?.errorDescription
                )
            }
        }
        .navigationTitle(tool?.name ?? "Tool")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { toolbar }
        .task { await load() }
        .sheet(isPresented: $showCollabSheet) {
            if let tool {
                NavigationStack {
                    CollaborationRequestView(tool: tool) { _ in
                        showCollabSheet = false
                        ToastCenter.shared.show("Collaboration request sent",
                                              systemImage: "checkmark.circle.fill", tint: .green)
                    }
                }
            }
        }
        .sheet(isPresented: $showReportSheet) {
            if let tool {
                NavigationStack {
                    ReportToolView(toolId: tool.id) {
                        showReportSheet = false
                        ToastCenter.shared.show("Report submitted",
                                              systemImage: "checkmark.circle.fill", tint: .green)
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func content(_ tool: Tool) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            headerSection(tool)
            statsRow(tool).padding(.horizontal, 16)
            tagsRow(tool)
            tryNowButton(tool)
            actionRow(for: tool).padding(.horizontal, 16)
            pricingCard(tool)
            publisherCard(tool)
            statisticsCard(tool)

            Divider()
            toolTabBar
            tabContent(tool)
        }
        .padding(.bottom, 24)
    }

    /// Overview · Comments · Libraries · Collaborators — the web's tab strip.
    private var toolTabBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 0) {
                ForEach(ToolTab.allCases, id: \.self) { tab in
                    let isSel = selectedTab == tab
                    Button { withAnimation(.easeInOut(duration: 0.15)) { selectedTab = tab } } label: {
                        VStack(spacing: 6) {
                            Text(tab.rawValue)
                                .font(LokipsFont.sans(14, isSel ? .bold : .regular))
                                .foregroundStyle(isSel ? Color.lokipsInk : Color.lokipsMuted)
                            Capsule().fill(isSel ? Color.lokipsBlue : Color.clear).frame(height: 3)
                        }
                        .padding(.horizontal, 18)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 8)
        }
    }

    @ViewBuilder
    private func tabContent(_ tool: Tool) -> some View {
        switch selectedTab {
        case .overview:      overviewTab(tool)
        case .comments:      commentsSection(toolId: tool.id)
        case .libraries:     librariesTab
        case .collaborators: collaboratorsTab(tool)
        }
    }

    @ViewBuilder
    private func overviewTab(_ tool: Tool) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Description").font(LokipsFont.sans(16, .bold)).foregroundStyle(.lokipsInk)
            Text(tool.description.isEmpty ? tool.tagline : tool.description)
                .font(LokipsFont.sans(15)).foregroundStyle(.lokipsInk)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, 16).padding(.top, 12)
    }

    /// Backend tools don't carry code-library metadata (web-only field), so this
    /// mirrors the web's empty state rather than inventing libraries.
    private var librariesTab: some View {
        tabEmptyState(icon: "chevron.left.forwardslash.chevron.right",
                      title: "No code libraries",
                      message: "This tool hasn’t listed any code libraries or resources yet.")
    }

    @ViewBuilder
    private func collaboratorsTab(_ tool: Tool) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            if versions.isEmpty {
                tabEmptyState(icon: "person.2",
                              title: "No collaborators yet",
                              message: tool.ownerId == authStore.user?.id
                                ? "Approved contributors and their version uploads will appear here."
                                : "Be the first to contribute — request to collaborate on this tool.")
                if tool.ownerId != authStore.user?.id {
                    Button { showCollabSheet = true } label: {
                        Label("Request to Collaborate", systemImage: "person.2.fill")
                            .font(LokipsFont.sans(15, .semibold))
                            .frame(maxWidth: .infinity).padding(.vertical, 12)
                    }
                    .buttonStyle(.borderedProminent)
                    .padding(.horizontal, 16)
                }
            } else {
                ForEach(versions) { v in
                    HStack(alignment: .top, spacing: 10) {
                        UserAvatar(name: v.uploaderName ?? "?", imageURL: v.uploaderAvatar, size: 36)
                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: 6) {
                                Text(v.uploaderName ?? "Contributor").font(LokipsFont.sans(14, .semibold))
                                Text("v\(v.version)").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                                versionStatusBadge(v.status)
                            }
                            if let notes = v.notes, !notes.isEmpty {
                                Text(notes).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                            }
                        }
                        Spacer()
                    }
                    .padding(.horizontal, 16).padding(.vertical, 6)
                }
            }
        }
        .padding(.top, 12)
    }

    private func versionStatusBadge(_ status: String) -> some View {
        let color: Color = status == "approved" ? .lokipsSuccess : (status == "rejected" ? .lokipsError : .orange)
        return Text(status.capitalized)
            .font(LokipsFont.sans(10, .semibold)).foregroundStyle(color)
            .padding(.horizontal, 6).padding(.vertical, 2)
            .background(color.opacity(0.12)).clipShape(Capsule())
    }

    private func tabEmptyState(icon: String, title: String, message: String) -> some View {
        VStack(spacing: 8) {
            Image(systemName: icon).font(.system(size: 34)).foregroundStyle(.lokipsMuted)
            Text(title).font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk)
            Text(message).font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 32).padding(.vertical, 32)
    }

    /// Banner on the left, title + tagline on the right (web header layout).
    @ViewBuilder
    private func headerSection(_ tool: Tool) -> some View {
        HStack(alignment: .top, spacing: 12) {
            banner(tool)
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Text(tool.name).font(LokipsFont.sans(22, .bold)).foregroundStyle(.lokipsInk)
                        .lineLimit(2)
                    Text("TOOL").font(LokipsFont.sans(9, .bold)).foregroundStyle(.lokipsMuted)
                        .padding(.horizontal, 5).padding(.vertical, 2)
                        .background(Color.lokipsHover).clipShape(RoundedRectangle(cornerRadius: 4))
                }
                if !tool.tagline.isEmpty {
                    Text(tool.tagline).font(.system(size: 14)).foregroundStyle(.lokipsMuted).lineLimit(3)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 16).padding(.top, 8)
    }

    private func banner(_ tool: Tool) -> some View {
        Group {
            if let image = tool.image, !image.isEmpty, let url = URL(string: image) {
                AsyncImage(url: url) { phase in
                    if case .success(let img) = phase { img.resizable().scaledToFill() }
                    else { bannerPlaceholder(tool) }
                }
            } else {
                bannerPlaceholder(tool)
            }
        }
        .frame(width: 96, height: 96)
        .clipped()
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.lokipsBorder, lineWidth: 1))
    }

    private func bannerPlaceholder(_ tool: Tool) -> some View {
        ZStack {
            Color.lokipsHover
            Text(String(tool.name.prefix(1)).uppercased())
                .font(LokipsFont.sans(34, .bold)).foregroundStyle(.lokipsBlue)
        }
    }

    /// Engagement counts — comments · likes · saves · share (web stats row).
    @ViewBuilder
    private func statsRow(_ tool: Tool) -> some View {
        HStack(spacing: 18) {
            stat("bubble.left", tool.comments)
            Button { Task { await toggleLike(tool) } } label: {
                stat(tool.isLiked ? "heart.fill" : "heart", tool.likes,
                     tint: tool.isLiked ? .lokipsLike : .lokipsMuted)
            }.buttonStyle(.plain)
            stat("bookmark", tool.saves)
            ShareLink(item: "Check out \(tool.name) on Lokips") {
                Image(systemName: "square.and.arrow.up").font(.system(size: 15)).foregroundStyle(.lokipsMuted)
            }.buttonStyle(.plain)
            Spacer(minLength: 0)
        }
    }

    private func stat(_ icon: String, _ count: Int, tint: Color = .lokipsMuted) -> some View {
        HStack(spacing: 5) {
            Image(systemName: icon).font(.system(size: 15)).foregroundStyle(tint)
            Text(CompactNumber.format(count)).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
        }
    }

    /// Category + tags + #hashtags (web's badge row).
    @ViewBuilder
    private func tagsRow(_ tool: Tool) -> some View {
        let tags = tool.tags.filter { !$0.isEmpty }
        if (tool.category?.isEmpty == false) || !tags.isEmpty {
            FlowLayout(spacing: 8) {
                if let category = tool.category, !category.isEmpty {
                    pill(category.capitalized, color: .blue)
                }
                ForEach(tags, id: \.self) { tag in
                    Text("#\(tag)").font(LokipsFont.sans(12, .semibold)).foregroundStyle(.lokipsBlue)
                        .padding(.horizontal, 10).padding(.vertical, 4)
                        .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
                }
            }
            .padding(.horizontal, 16)
        }
    }

    /// Pricing card — price only (in-app digital purchase is gated; "Try Now"
    /// is the action). Mirrors the web's Pricing card.
    private func pricingCard(_ tool: Tool) -> some View {
        card(title: "Pricing") {
            Text(tool.priceInr > 0 ? "₹\(tool.priceInr)" : "Free")
                .font(LokipsFont.sans(26, .bold)).foregroundStyle(.lokipsBlue)
        }
    }

    /// Publisher card — avatar, name, @handle, follower + tool counts, message.
    private func publisherCard(_ tool: Tool) -> some View {
        card(title: "Publisher") {
            VStack(alignment: .leading, spacing: 12) {
                Button {
                    if let handle = tool.publisherHandle { path.append(FeedTabView.Route.profile(handle)) }
                } label: {
                    HStack(spacing: 10) {
                        UserAvatar(name: tool.publisherName ?? "?", imageURL: tool.publisherAvatar, size: 44)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(tool.publisherName ?? "Unknown").font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                            if let handle = tool.publisherHandle {
                                Text("@\(handle)").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                            }
                        }
                        Spacer()
                    }.contentShape(Rectangle())
                }.buttonStyle(.plain)

                HStack(spacing: 0) {
                    statColumn("\(publisher?.followers ?? 0)", "Followers")
                    statColumn("\(publisherToolCount)", publisherToolCount == 1 ? "Tool Published" : "Tools Published")
                    Spacer()
                }

                if tool.ownerId != authStore.user?.id {
                    Button { Task { await sendMessage(to: tool.ownerId, name: tool.publisherName) } } label: {
                        HStack(spacing: 6) {
                            Image(systemName: "bubble.left.fill")
                            Text("Send Message").font(LokipsFont.sans(14, .semibold))
                        }
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity).padding(.vertical, 10)
                        .background(Color.lokipsBlue).clipShape(Capsule())
                    }.buttonStyle(.plain)
                }
            }
        }
    }

    private func statColumn(_ value: String, _ label: String) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(value).font(LokipsFont.sans(17, .bold)).foregroundStyle(.lokipsInk)
            Text(label).font(LokipsFont.sans(11)).foregroundStyle(.lokipsMuted)
        }
        .frame(maxWidth: 130, alignment: .leading)
    }

    /// Statistics card — published date, version, category (web's card).
    private func statisticsCard(_ tool: Tool) -> some View {
        card(title: "Statistics") {
            VStack(spacing: 8) {
                statRow("Published", RelativeTime.absolute(fromUnixMs: tool.createdAt))
                statRow("Version", "1.0")
                if let category = tool.category, !category.isEmpty {
                    statRow("Category", category.capitalized)
                }
            }
        }
    }

    private func statRow(_ label: String, _ value: String) -> some View {
        HStack {
            Text(label).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
            Spacer()
            Text(value).font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsInk)
        }
    }

    /// Card container with a title — matches the web sidebar cards.
    private func card<Content: View>(title: String, @ViewBuilder _ content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(title).font(LokipsFont.sans(16, .bold)).foregroundStyle(.lokipsInk)
            content()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(Color.lokipsSurface)
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.lokipsBorder, lineWidth: 1))
        .padding(.horizontal, 16)
    }

    /// "Try Now" — opens the tool's website (web ToolDetail's primary CTA).
    @ViewBuilder
    private func tryNowButton(_ tool: Tool) -> some View {
        if let site = tool.websiteUrl, !site.isEmpty,
           let url = URL(string: site.hasPrefix("http") ? site : "https://\(site)") {
            Link(destination: url) {
                HStack(spacing: 6) {
                    Image(systemName: "arrow.up.right")
                    Text("Try Now").font(LokipsFont.sans(16, .bold))
                }
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity).padding(.vertical, 13)
                .background(Color.lokipsBlue)
                .clipShape(Capsule())
            }
            .padding(.horizontal, 16)
        }
    }

    @ViewBuilder
    private func actionRow(for tool: Tool) -> some View {
        VStack(spacing: 8) {
            HStack(spacing: 8) {
                Button {
                    Task { await toggleLike(tool) }
                } label: {
                    Label("\(tool.likes)", systemImage: tool.isLiked ? "heart.fill" : "heart")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .tint(tool.isLiked ? .pink : .gray)

                Button {
                    Task { await toggleSave(tool) }
                } label: {
                    Label(tool.isSaved ? "Saved" : "Save", systemImage: tool.isSaved ? "bookmark.fill" : "bookmark")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .tint(tool.isSaved ? .blue : .gray)
            }

            // Full-width so the label never wraps to "Collab-orate".
            if tool.ownerId != authStore.user?.id {
                Button {
                    showCollabSheet = true
                } label: {
                    Label("Collaborate", systemImage: "person.2.fill")
                        .font(LokipsFont.sans(15, .semibold))
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
            }
        }
    }

    @ViewBuilder
    private func commentsSection(toolId: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Comments")
                    .font(LokipsFont.sans(14, .semibold))
                    .foregroundStyle(.lokipsMuted)
                Text("\(comments.count)")
                    .font(.system(size: 12))
                    .foregroundStyle(.lokipsMuted)
                Spacer()
            }
            .padding(.horizontal, 16)

            HStack(spacing: 8) {
                TextField("Add a comment…", text: $newComment, axis: .vertical)
                    .lineLimit(1...3)
                    .font(LokipsFont.sans(14))
                    .padding(.horizontal, 12).padding(.vertical, 8)
                    .background(Color.lokipsHover)
                    .clipShape(RoundedRectangle(cornerRadius: 14))
                Button {
                    Task { await postComment(toolId: toolId) }
                } label: {
                    if isPostingComment {
                        ProgressView().tint(.white)
                    } else {
                        Image(systemName: "paperplane.fill").foregroundStyle(.white)
                    }
                }
                .frame(width: 36, height: 36)
                .background(canPostComment ? Color.blue : Color(.systemGray3))
                .clipShape(Circle())
                .disabled(!canPostComment || isPostingComment)
            }
            .padding(.horizontal, 16)

            ForEach(comments) { comment in
                HStack(alignment: .top, spacing: 10) {
                    UserAvatar(name: comment.author.name, imageURL: comment.author.avatar, size: 32)
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(spacing: 4) {
                            Text(comment.author.name).font(LokipsFont.sans(13, .semibold))
                            Text("@\(comment.author.username)").font(.system(size: 12)).foregroundStyle(.lokipsMuted)
                            Text("·").foregroundStyle(.lokipsMuted)
                            Text(RelativeTime.short(fromUnixMs: comment.createdAt))
                                .font(.system(size: 12)).foregroundStyle(.lokipsMuted)
                        }
                        Text(comment.content).font(LokipsFont.sans(14))
                    }
                    Spacer()
                }
                .padding(.horizontal, 16).padding(.vertical, 8)
            }
        }
    }

    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            Menu {
                if tool?.ownerId != authStore.user?.id {
                    Button(role: .destructive) { showReportSheet = true } label: {
                        Label("Report tool", systemImage: "flag")
                    }
                }
                if tool?.ownerId == authStore.user?.id {
                    Button(role: .destructive) {
                        Task { await deleteTool() }
                    } label: {
                        Label("Delete tool", systemImage: "trash")
                    }
                }
            } label: {
                Image(systemName: "ellipsis.circle")
            }
        }
    }

    private var canPostComment: Bool {
        !newComment.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private func pill(_ text: String, color: Color) -> some View {
        Text(text)
            .font(LokipsFont.sans(12, .semibold))
            .padding(.horizontal, 10).padding(.vertical, 4)
            .background(color.opacity(0.12))
            .foregroundStyle(color)
            .clipShape(Capsule())
    }

    // MARK: - Actions

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        async let toolTask = try? service.fetch(toolId)
        async let commentsTask = (try? service.comments(for: toolId)) ?? []
        async let versionsTask = (try? service.versions(toolId: toolId)) ?? []
        let (t, c, v) = await (toolTask, commentsTask, versionsTask)
        if let t { tool = t }
        comments = c
        versions = v
        if let t { await loadPublisher(t) }
    }

    /// Followers + "Tools Published" count for the Publisher card.
    private func loadPublisher(_ tool: Tool) async {
        async let toolsTask = (try? service.list(ownerId: tool.ownerId, limit: 100)) ?? []
        if let handle = tool.publisherHandle {
            publisher = try? await userService.byUsername(handle)
        }
        publisherToolCount = (await toolsTask).count
    }

    private func sendMessage(to userId: String, name: String?) async {
        guard !isOpeningConversation else { return }
        isOpeningConversation = true
        defer { isOpeningConversation = false }
        do {
            let conversationId = try await messageService.findOrCreate(targetUserId: userId)
            NotificationCenter.default.post(
                name: .lokipsOpenConversation, object: nil,
                userInfo: ["conversationId": conversationId, "otherUserName": name as Any]
            )
        } catch {
            ToastCenter.shared.show("Couldn't start a conversation",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func toggleLike(_ tool: Tool) async {
        let next = !tool.isLiked
        self.tool?.isLiked = next
        self.tool?.likes += next ? 1 : -1
        do {
            if next { try await service.like(tool.id) }
            else { try await service.unlike(tool.id) }
        } catch {
            self.tool?.isLiked = !next
            self.tool?.likes += next ? -1 : 1
        }
    }

    private func toggleSave(_ tool: Tool) async {
        let next = !tool.isSaved
        self.tool?.isSaved = next
        do {
            if next { try await service.save(tool.id) }
            else { try await service.unsave(tool.id) }
        } catch {
            self.tool?.isSaved = !next
        }
    }

    private func postComment(toolId: String) async {
        let text = newComment.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        isPostingComment = true
        defer { isPostingComment = false }
        do {
            _ = try await service.postComment(toolId: toolId, content: text)
            newComment = ""
            // Refresh comments locally.
            comments = (try? await service.comments(for: toolId)) ?? comments
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't comment",
                                  systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {}
    }

    private func deleteTool() async {
        guard let tool else { return }
        do {
            try await service.delete(tool.id)
            ToastCenter.shared.show("Tool deleted", systemImage: "trash", tint: .red)
            path.removeLast()
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't delete",
                                  systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {}
    }
}
