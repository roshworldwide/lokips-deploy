import SwiftUI

/// Full post + threaded replies. Mirrors web's InlinePostDetail.
struct PostDetailView: View {
    let postId: String
    @Binding var path: NavigationPath

    @Environment(\.feedStore) private var store
    @Environment(\.authStore) private var authStore

    @State private var replies: [Reply] = []
    @State private var isLoadingReplies = false
    @State private var replyError: APIError?
    @State private var replyText: String = ""
    @State private var isSubmittingReply = false
    @State private var post: Post?  // Backup if not in feed cache

    private let postService = PostService()
    private let replyService = ReplyService()

    var body: some View {
        VStack(spacing: 0) {
            Divider()
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    if let p = visiblePost {
                        postHeader(p)
                        if isLoadingReplies && replies.isEmpty {
                            ProgressView().padding(20).frame(maxWidth: .infinity)
                        } else if replies.isEmpty {
                            EmptyStateView(
                                systemImage: "bubble.left",
                                title: "No replies yet",
                                message: "Start the conversation."
                            )
                        } else {
                            ForEach(Reply.tree(from: replies)) { node in
                                replyNode(node, depth: 0)
                            }
                        }
                    } else {
                        ProgressView().padding(20).frame(maxWidth: .infinity)
                    }
                }
            }
            replyComposer
        }
        .navigationTitle("Post")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            if store.post(for: postId) == nil {
                post = try? await postService.fetch(postId)
            }
            await loadReplies()
        }
    }

    private var visiblePost: Post? {
        store.post(for: postId) ?? post
    }

    // MARK: - Header

    private func postHeader(_ p: Post) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 12) {
                Button { path.append(FeedTabView.Route.profile(p.authorHandle)) } label: {
                    UserAvatar(name: p.authorName, imageURL: p.authorAvatar, size: 46)
                }
                .buttonStyle(.plain)

                VStack(alignment: .leading, spacing: 0) {
                    HStack(spacing: 4) {
                        Text(p.authorName)
                            .font(.system(size: 16, weight: .bold))
                            .lineLimit(1)
                    }
                    Text("@\(p.authorHandle)")
                        .font(.system(size: 14))
                        .foregroundStyle(.secondary)
                }
                Spacer()
            }
            .padding(.horizontal, 16)
            .padding(.top, 12)

            HashtagText(
                content: p.content,
                onHashtag: { tag in path.append(FeedTabView.Route.hashtag(tag)) },
                onMention: { user in path.append(FeedTabView.Route.profile(user)) }
            )
            .font(.system(size: 20))
            .padding(.horizontal, 16)

            if let url = p.heroMediaURL, p.mediaType != .video {
                AsyncImage(url: url) { phase in
                    switch phase {
                    case .empty: Color(.systemGray6)
                    case .success(let img): img.resizable().scaledToFit()
                    case .failure: Color(.systemGray5)
                    @unknown default: Color(.systemGray6)
                    }
                }
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .padding(.horizontal, 16)
            }

            Text(RelativeTime.fullDateTime(fromUnixMs: p.createdAt))
                .font(.footnote)
                .foregroundStyle(.secondary)
                .padding(.horizontal, 16)

            HStack(spacing: 18) {
                stat(label: "Replies", value: p.comments)
                stat(label: "Reposts", value: p.reposts)
                stat(label: "Likes", value: p.likes)
                Spacer()
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)

            Divider()
            PostActionsBar(post: p)
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
            Divider()
        }
    }

    private func stat(label: String, value: Int) -> some View {
        HStack(spacing: 4) {
            Text(CompactNumber.format(value)).font(.system(size: 14, weight: .bold))
            Text(label).font(.system(size: 14)).foregroundStyle(.secondary)
        }
    }

    // MARK: - Replies

    // Returns AnyView so the recursive `replyNode` call doesn't define the
    // opaque return type in terms of itself.
    private func replyNode(_ node: Reply.Node, depth: Int) -> AnyView {
        AnyView(
            VStack(alignment: .leading, spacing: 0) {
                replyRow(node.reply, depth: depth)
                ForEach(node.children) { child in
                    replyNode(child, depth: depth + 1)
                }
            }
        )
    }

    @ViewBuilder
    private func replyRow(_ reply: Reply, depth: Int) -> some View {
        HStack(alignment: .top, spacing: 10) {
            UserAvatar(name: reply.authorName, imageURL: reply.authorAvatar, size: 32)
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 4) {
                    Text(reply.authorName).font(.system(size: 14, weight: .semibold))
                    Text("@\(reply.authorHandle)").font(.system(size: 13)).foregroundStyle(.secondary)
                    Text("·").foregroundStyle(.secondary)
                    Text(RelativeTime.short(fromUnixMs: reply.createdAt))
                        .font(.system(size: 13)).foregroundStyle(.secondary)
                }
                HashtagText(
                    content: reply.content,
                    onHashtag: { tag in path.append(FeedTabView.Route.hashtag(tag)) },
                    onMention: { user in path.append(FeedTabView.Route.profile(user)) }
                )
                .font(.system(size: 14))
            }
            Spacer()
        }
        .padding(.horizontal, 16 + CGFloat(depth) * 28)
        .padding(.vertical, 10)
        Divider().padding(.leading, 16 + CGFloat(depth) * 28)
    }

    private func loadReplies() async {
        isLoadingReplies = true
        defer { isLoadingReplies = false }
        do {
            let (items, _) = try await replyService.replies(for: postId)
            replies = items
        } catch let err as APIError {
            replyError = err
        } catch {
            // best-effort
        }
    }

    // MARK: - Reply composer

    private var replyComposer: some View {
        VStack(spacing: 0) {
            Divider()
            HStack(alignment: .top, spacing: 10) {
                UserAvatar(name: authStore.user?.name ?? "?", imageURL: authStore.user?.avatar, size: 32)
                TextField("Post your reply", text: $replyText, axis: .vertical)
                    .lineLimit(1...4)
                    .font(.system(size: 15))
                Button {
                    Task { await submitReply() }
                } label: {
                    if isSubmittingReply {
                        ProgressView().tint(.white)
                    } else {
                        Text("Reply").font(.system(size: 14, weight: .bold))
                    }
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.small)
                .clipShape(Capsule())
                .disabled(replyText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || isSubmittingReply)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .background(.thinMaterial)
        }
    }

    private func submitReply() async {
        let trimmed = replyText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        isSubmittingReply = true
        defer { isSubmittingReply = false }
        do {
            let reply = try await replyService.create(
                forPost: postId,
                .init(content: trimmed)
            )
            replies.append(reply)
            replyText = ""
            // P3 TODO: bump the cached post's comment count in the global
            // store so it reflects on Feed too. For now PostDetailView's
            // local UI shows the new reply immediately and the count
            // catches up on the next feed refresh.
        } catch let err as APIError {
            replyError = err
        } catch {
            // best-effort
        }
    }
}
