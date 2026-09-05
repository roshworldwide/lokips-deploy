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
    @State private var publisherToolCount = 0
    @State private var isOpeningConversation = false

    // Web ToolDetail tabs.
    @State private var selectedTab: ToolTab = .overview
    @State private var versions: [ToolVersion] = []
    /// `GET /tools/:id/versions` returned `locked: true` — the viewer has no
    /// version access (request collaboration to unlock).
    @State private var librariesLocked = false
    /// Accepted collaborators from GET /tools/:id/collaborators (public).
    @State private var publicCollaborators: [ToolCollaboratorPublic] = []
    /// Viewer's own request state: "none" | "pending" | "accepted" | "rejected".
    @State private var collaborationStatus = "none"
    /// 'Related Tools & Models' — tools sharing this tool's category.
    @State private var relatedTools: [Tool] = []

    enum ToolTab: String, CaseIterable {
        case overview = "Overview", libraries = "Libraries"
        case comments = "Comments", collaborators = "Collaborators"
    }

    private let service = ToolService()
    private let messageService = MessageService()

    private var isOwner: Bool { tool?.ownerId == authStore.user?.id }
    /// A request that's pending or already accepted can't be sent again.
    private var requestSent: Bool { collaborationStatus == "pending" || collaborationStatus == "accepted" }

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
        .task {
            await Analytics.shared.track(.wnToolOpened, ["tool_id": .string(toolId)])
            await load()
        }
        .sheet(isPresented: $showCollabSheet) {
            if let tool {
                NavigationStack {
                    CollaborationRequestView(tool: tool) { _ in
                        showCollabSheet = false
                        // Flip to "pending" the moment the request sheet reports
                        // success, so the button locks without waiting for a refetch.
                        // (A 200 `alreadyRequested: true` also lands here — a
                        // pending duplicate IS a sent request, not an error.)
                        collaborationStatus = "pending"
                        // Keep the model in lock-step so the next load() pass
                        // can't re-derive a stale "none" from it.
                        self.tool?.myCollaborationStatus = "pending"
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
            actionSection(tool)
            pricingCard(tool)
            publisherCard(tool)
            statisticsCard(tool)

            Divider().overlay(Color.lokipsBorder)
            toolTabBar
            tabContent(tool)

            if !relatedTools.isEmpty {
                relatedToolsSection
            }
        }
        .padding(.bottom, 24)
    }

    /// Overview · Libraries · Comments · Collaborators — the web's tab strip.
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
        case .libraries:     librariesTab(tool)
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

    /// Libraries tab. When the versions endpoint answers `locked: true` the
    /// viewer has no access — prompt them to request collaboration.
    /// Collaborators/owner (accepted) see the version uploads list.
    @ViewBuilder
    private func librariesTab(_ tool: Tool) -> some View {
        if librariesLocked {
            VStack(spacing: 12) {
                tabEmptyState(icon: "lock",
                              title: "Request collaboration to access",
                              message: "This tool's code libraries are only available to approved collaborators.")
                if !isOwner {
                    collabButton
                }
            }
        } else if versions.isEmpty {
            tabEmptyState(icon: "chevron.left.forwardslash.chevron.right",
                          title: "No code libraries",
                          message: "This tool hasn’t listed any code libraries or resources yet.")
        } else {
            VStack(alignment: .leading, spacing: 12) {
                ForEach(versions) { v in versionRow(v) }
            }
            .padding(.top, 12)
        }
    }

    /// "Request to Collaborate" — persists as a disabled "Collaboration Request
    /// Sent" once the viewer's request is pending/accepted.
    private var collabButton: some View {
        Button { if !requestSent { showCollabSheet = true } } label: {
            HStack(spacing: 6) {
                Image(systemName: "person.2.fill").font(.system(size: 15, weight: .semibold))
                Text(requestSent ? "Collaboration Request Sent" : "Request to Collaborate")
                    .font(LokipsFont.sans(15, .semibold))
            }
            .foregroundStyle(requestSent ? Color.lokipsMuted : Color.white)
            .frame(maxWidth: .infinity, minHeight: 46)
            .background(requestSent ? Color.lokipsHover : Color.lokipsBlue)
            .clipShape(Capsule())
        }
        .buttonStyle(.plain)
        .disabled(requestSent)
        .padding(.horizontal, 16)
    }

    @ViewBuilder
    private func collaboratorsTab(_ tool: Tool) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            if !publicCollaborators.isEmpty {
                Text("Collaborators (\(publicCollaborators.count))")
                    .font(LokipsFont.sans(15, .bold)).foregroundStyle(.lokipsInk)
                    .padding(.horizontal, 16)
                ForEach(publicCollaborators) { c in
                    HStack(spacing: 10) {
                        UserAvatar(name: c.name, imageURL: c.avatar, size: 36)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(c.name).font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                            Text("@\(c.username)").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted).lineLimit(1)
                        }
                        Spacer()
                        Text("Collaborator")
                            .font(LokipsFont.sans(11, .semibold)).foregroundStyle(.lokipsMuted)
                            .padding(.horizontal, 10).padding(.vertical, 4)
                            .background(Color.lokipsHover).clipShape(Capsule())
                    }
                    .padding(.horizontal, 16).padding(.vertical, 6)
                }
            }

            if publicCollaborators.isEmpty && versions.isEmpty {
                tabEmptyState(icon: "person.2",
                              title: "No collaborators yet",
                              message: isOwner
                                ? "Approved contributors and their version uploads will appear here."
                                : "Be the first to contribute — request to collaborate on this tool.")
                if !isOwner {
                    collabButton
                }
            } else {
                ForEach(versions) { v in versionRow(v) }
            }
        }
        .padding(.top, 12)
    }

    private func versionRow(_ v: ToolVersion) -> some View {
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

    /// 'Related Tools & Models' — tools sharing this tool's category (web section).
    private var relatedToolsSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            Divider().overlay(Color.lokipsBorder).padding(.horizontal, -16)
            HStack(spacing: 8) {
                Image(systemName: "chart.line.uptrend.xyaxis")
                    .font(.system(size: 20)).foregroundStyle(.lokipsBlue)
                Text("Related Tools & Models").font(LokipsFont.sans(17, .bold)).foregroundStyle(.lokipsInk)
                Text("\(relatedTools.count)")
                    .font(LokipsFont.sans(11, .bold)).foregroundStyle(.lokipsMuted)
                    .padding(.horizontal, 7).padding(.vertical, 2)
                    .background(Color.lokipsHover).clipShape(Capsule())
            }
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)],
                      alignment: .leading, spacing: 10) {
                ForEach(relatedTools) { rt in
                    AIToolCard(tool: rt, onOpen: { path.append(MoreRoute.tool(rt.id)) })
                }
            }
            Button { path.append(MoreRoute.tools) } label: {
                actionButtonLabel("Explore More Tools", icon: "square.3.layers.3d", filled: false, tint: .lokipsInk)
            }
            .buttonStyle(.plain)
            .padding(.top, 4)
        }
        .padding(.horizontal, 16)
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
                CachedImage(url: url) { phase in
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

    /// Read-only engagement counts — comments · views · likes · share. The
    /// like/save ACTIONS live once in `actionSection`; this row is display-only
    /// and carries no save count.
    @ViewBuilder
    private func statsRow(_ tool: Tool) -> some View {
        HStack(spacing: 18) {
            stat("bubble.left", tool.comments)
            // Real, server-counted views (migration 024).
            stat("eye", tool.views)
            stat(tool.isLiked ? "heart.fill" : "heart", tool.likes,
                 tint: tool.isLiked ? .lokipsLike : .lokipsMuted)
            // Share the canonical web URL (issue 7) — this used to send the
            // bare "Check out …" string with no link at all. Backend
            // `/tools/:idOrSlug` accepts either; the id is immutable, so
            // prefer it.
            ShareLink(item: ShareLinks.tool(tool.id),
                      subject: Text("Check out \(tool.name) on Lokips"),
                      message: Text("Check out \(tool.name) on Lokips")) {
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
                    // Uppercase the FIRST character only (Android's
                    // `replaceFirstChar`). `.capitalized` would mangle the
                    // stored taxonomy leaves — "SEO Optimization" →
                    // "Seo Optimization", "DevOps" → "Devops".
                    pill(category.prefix(1).capitalized + category.dropFirst(), color: .lokipsBlue)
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

    /// Pricing card — price + a full-width Download/Purchase button (web pricing card).
    private func pricingCard(_ tool: Tool) -> some View {
        card(title: "Pricing") {
            VStack(alignment: .leading, spacing: 12) {
                Text(tool.priceInr > 0 ? "₹\(tool.priceInr)" : "Free")
                    .font(LokipsFont.sans(26, .bold)).foregroundStyle(.lokipsBlue)
                if let url = websiteURL(tool) {
                    Link(destination: url) {
                        actionButtonLabel(tool.priceInr <= 0 ? "Download Now" : "Purchase",
                                          icon: tool.priceInr <= 0 ? "arrow.down.circle" : "arrow.up.right",
                                          filled: true)
                    }
                }
            }
        }
    }

    /// Publisher card — avatar, name, @handle, Tools-Published count, message.
    ///
    /// The Tools-Published count comes from the publisher's public tool list.
    /// BACKEND-GAP (mirrors Android): the follower count needs the follows/users
    /// service, so that column is omitted.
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

                Divider().overlay(Color.lokipsBorder)

                VStack(spacing: 1) {
                    Text("\(publisherToolCount)").font(LokipsFont.sans(18, .bold)).foregroundStyle(.lokipsInk)
                    Text("Tools Published").font(LokipsFont.sans(11)).foregroundStyle(.lokipsMuted)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 4)

                if !isOwner {
                    Button { Task { await sendMessage(to: tool.ownerId, name: tool.publisherName) } } label: {
                        HStack(spacing: 6) {
                            Image(systemName: "bubble.left.fill").font(.system(size: 14, weight: .semibold))
                            Text("Send Message").font(LokipsFont.sans(15, .semibold))
                        }
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .background(Color.lokipsBlue).clipShape(Capsule())
                    }.buttonStyle(.plain)
                }
            }
        }
    }

    /// Statistics card — published date, version, category (web's card).
    private func statisticsCard(_ tool: Tool) -> some View {
        card(title: "Statistics") {
            VStack(spacing: 8) {
                statRow("Published", RelativeTime.absolute(fromUnixMs: tool.createdAt))
                statRow("Version", "1.0")
                if let category = tool.category, !category.isEmpty {
                    // First char only — see `tagsRow`.
                    statRow("Category", category.prefix(1).capitalized + category.dropFirst())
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

    /// Try Now (website) + Like/Save — uniform 46pt capsule buttons. The
    /// Collaborate entry point lives in the Collaborators/Libraries tabs
    /// (Android/web parity — no duplicated actions here).
    @ViewBuilder
    private func actionSection(_ tool: Tool) -> some View {
        VStack(spacing: 8) {
            if let url = websiteURL(tool) {
                Link(destination: url) { actionButtonLabel("Try Now", icon: "arrow.up.right", filled: true) }
            }
            HStack(spacing: 8) {
                Button { Task { await toggleLike(tool) } } label: {
                    actionButtonLabel("\(tool.likes)", icon: tool.isLiked ? "heart.fill" : "heart",
                                      filled: false, tint: tool.isLiked ? .lokipsLike : .lokipsInk)
                }.buttonStyle(.plain)
                Button { Task { await toggleSave(tool) } } label: {
                    actionButtonLabel(tool.isSaved ? "Saved" : "Save", icon: tool.isSaved ? "bookmark.fill" : "bookmark",
                                      filled: false, tint: tool.isSaved ? .lokipsBlue : .lokipsInk)
                }.buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 16)
    }

    private func websiteURL(_ tool: Tool) -> URL? {
        guard let site = tool.websiteUrl, !site.isEmpty else { return nil }
        return URL(string: site.hasPrefix("http") ? site : "https://\(site)")
    }

    private func actionButtonLabel(_ text: String, icon: String, filled: Bool,
                                   tint: Color = .white) -> some View {
        HStack(spacing: 6) {
            Image(systemName: icon).font(.system(size: 15, weight: .semibold))
            Text(text).font(LokipsFont.sans(15, .semibold))
        }
        .foregroundStyle(filled ? .white : tint)
        .frame(maxWidth: .infinity, minHeight: 46)
        .background(filled ? Color.lokipsBlue : Color.lokipsHover)
        .clipShape(Capsule())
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
                .background(canPostComment ? Color.lokipsBlue : Color.lokipsMuted.opacity(0.4))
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
        async let versionsTask = try? service.versionsPage(toolId: toolId)
        async let collaboratorsTask = (try? service.collaborators(toolId: toolId)) ?? []
        let (t, c, v, pc) = await (toolTask, commentsTask, versionsTask, collaboratorsTask)
        if let t {
            tool = t
            // Derive the request state ONLY from a successful fetch. This used
            // to run unconditionally (`t?.myCollaborationStatus ?? "none"`), and
            // `.task` re-runs load() every time the view REAPPEARS (pop back
            // from a related tool / the publisher profile) — so a transient
            // refetch failure kept the stale tool rendered while resetting a
            // "pending"/"accepted" status to "none", flipping "Collaboration
            // Request Sent" back to "Request to Collaborate" (client
            // 2026-08-18, issue 7).
            collaborationStatus = t.myCollaborationStatus
        }
        comments = c
        versions = v?.versions ?? []
        librariesLocked = v?.locked ?? false
        publicCollaborators = pc

        guard let t else { return }
        // Count this visit (server dedups per viewer per hour, and skips the
        // owner). Views used to be zero everywhere because nothing recorded them.
        Task {
            if let fresh = try? await service.recordView(t.id) {
                tool?.views = fresh.viewsCount
            }
        }
        // Related tools (same category) + publisher's published-tool count.
        async let relatedTask = (try? service.list(category: t.category, limit: 10)) ?? []
        async let publisherToolsTask = (try? service.list(ownerId: t.ownerId, limit: 100)) ?? []
        let (related, publisherTools) = await (relatedTask, publisherToolsTask)
        relatedTools = Array(related.filter { $0.id != t.id }.prefix(6))
        publisherToolCount = publisherTools.filter(\.isPublished).count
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
            // Refresh comments locally + keep the header counter honest
            // immediately — it used to sit at 0 until a full reload.
            comments = (try? await service.comments(for: toolId)) ?? comments
            tool?.comments = comments.count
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
