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

    private let service = ToolService()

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
            // Hero image
            if let image = tool.image, let url = URL(string: image) {
                AsyncImage(url: url) { phase in
                    if case .success(let img) = phase {
                        img.resizable().scaledToFill()
                    } else {
                        Color(.systemGray6)
                    }
                }
                .aspectRatio(16/9, contentMode: .fill)
                .frame(maxWidth: .infinity)
                .clipped()
                .clipShape(RoundedRectangle(cornerRadius: 16))
                .padding(.horizontal, 16)
            }

            VStack(alignment: .leading, spacing: 8) {
                Text(tool.name).font(.system(size: 24, weight: .bold))
                if !tool.tagline.isEmpty {
                    Text(tool.tagline).font(.system(size: 16)).foregroundStyle(.secondary)
                }
                HStack(spacing: 8) {
                    if let category = tool.category, !category.isEmpty {
                        pill(category.capitalized, color: .blue)
                    }
                    pill(tool.priceInr > 0 ? "₹\(tool.priceInr)" : "Free", color: .green)
                }
            }
            .padding(.horizontal, 16)

            actionRow(for: tool).padding(.horizontal, 16)

            if !tool.description.isEmpty {
                Divider()
                Text("About").font(.system(size: 14, weight: .semibold)).foregroundStyle(.secondary)
                    .padding(.horizontal, 16)
                Text(tool.description).font(.system(size: 15)).padding(.horizontal, 16)
            }

            Divider()
            commentsSection(toolId: tool.id)
        }
        .padding(.bottom, 24)
    }

    @ViewBuilder
    private func actionRow(for tool: Tool) -> some View {
        HStack(spacing: 8) {
            Button {
                Task { await toggleLike(tool) }
            } label: {
                Label(
                    "\(tool.likes)",
                    systemImage: tool.isLiked ? "heart.fill" : "heart"
                )
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            .tint(tool.isLiked ? .pink : .gray)

            Button {
                Task { await toggleSave(tool) }
            } label: {
                Label(
                    tool.isSaved ? "Saved" : "Save",
                    systemImage: tool.isSaved ? "bookmark.fill" : "bookmark"
                )
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            .tint(tool.isSaved ? .blue : .gray)

            if tool.ownerId != authStore.user?.id {
                Button {
                    showCollabSheet = true
                } label: {
                    Label("Collaborate", systemImage: "person.2.fill")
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
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(.secondary)
                Text("\(comments.count)")
                    .font(.system(size: 12))
                    .foregroundStyle(.secondary)
                Spacer()
            }
            .padding(.horizontal, 16)

            HStack(spacing: 8) {
                TextField("Add a comment…", text: $newComment, axis: .vertical)
                    .lineLimit(1...3)
                    .font(.system(size: 14))
                    .padding(.horizontal, 12).padding(.vertical, 8)
                    .background(Color(.systemGray6))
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
                            Text(comment.author.name).font(.system(size: 13, weight: .semibold))
                            Text("@\(comment.author.username)").font(.system(size: 12)).foregroundStyle(.secondary)
                            Text("·").foregroundStyle(.secondary)
                            Text(RelativeTime.short(fromUnixMs: comment.createdAt))
                                .font(.system(size: 12)).foregroundStyle(.secondary)
                        }
                        Text(comment.content).font(.system(size: 14))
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
            .font(.system(size: 12, weight: .semibold))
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
        let (t, c) = await (toolTask, commentsTask)
        if let t { tool = t }
        comments = c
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
