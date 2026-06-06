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
            Divider().overlay(Color.lokipsBorder)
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
        .background(Color.lokipsBackground.ignoresSafeArea())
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
                    Text(p.authorName)
                        .font(LokipsFont.sans(16, .bold))
                        .foregroundStyle(.lokipsInk)
                        .lineLimit(1)
                    Text("@\(p.authorHandle)")
                        .font(LokipsFont.sans(14))
                        .foregroundStyle(.lokipsMuted)
                }
                Spacer()
            }
            .padding(.horizontal, 16)
            .padding(.top, 12)

            HashtagText(
                content: p.content,
                onHashtag: { tag in path.append(FeedTabView.Route.hashtag(tag)) },
                onMention: { user in path.append(FeedTabView.Route.profile(user)) },
                fontSize: 23
            )
            .padding(.horizontal, 16)

            if let url = p.heroMediaURL, p.mediaType != .video {
                AsyncImage(url: url) { phase in
                    switch phase {
                    case .empty: Color.lokipsHover
                    case .success(let img): img.resizable().scaledToFit()
                    case .failure: Color.lokipsHover
                    @unknown default: Color.lokipsHover
                    }
                }
                .clipShape(RoundedRectangle(cornerRadius: 16))
                .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsBorder, lineWidth: 0.5))
                .padding(.horizontal, 16)
            }

            Text(RelativeTime.fullDateTime(fromUnixMs: p.createdAt))
                .font(LokipsFont.sans(14))
                .foregroundStyle(.lokipsMuted)
                .padding(.horizontal, 16)

            // Reply-audience pill (web "Everyone can reply")
            HStack(spacing: 6) {
                Image(systemName: "globe").font(LokipsFont.sans(13))
                Text(replyAudienceLabel(p.replySettings.permission)).font(LokipsFont.sans(13, .medium))
            }
            .foregroundStyle(.lokipsSuccess)
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(Color.lokipsSuccess.opacity(0.1))
            .clipShape(Capsule())
            .padding(.horizontal, 16)

            Divider().overlay(Color.lokipsBorder).padding(.horizontal, 16).padding(.top, 4)

            HStack(spacing: 18) {
                stat(label: "Replies", value: p.comments)
                stat(label: "Reposts", value: p.reposts)
                stat(label: "Likes", value: p.likes)
                Spacer()
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)

            Divider().overlay(Color.lokipsBorder)
            PostActionsBar(post: p, showImpressions: false)
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
            Divider().overlay(Color.lokipsBorder)
        }
    }

    private func replyAudienceLabel(_ permission: ReplyPermission) -> String {
        switch permission {
        case .everyone:  return "Everyone can reply"
        case .following: return "People you follow can reply"
        case .mentioned: return "Mentioned users can reply"
        case .verified:  return "Verified accounts can reply"
        }
    }

    private func stat(label: String, value: Int) -> some View {
        HStack(spacing: 4) {
            Text(CompactNumber.format(value)).font(LokipsFont.sans(14, .bold)).foregroundStyle(.lokipsInk)
            Text(label).font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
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
                    Text(reply.authorName).font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
                    Text("@\(reply.authorHandle)").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                    Text("·").foregroundStyle(.lokipsMuted)
                    Text(RelativeTime.short(fromUnixMs: reply.createdAt))
                        .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                }
                HashtagText(
                    content: reply.content,
                    onHashtag: { tag in path.append(FeedTabView.Route.hashtag(tag)) },
                    onMention: { user in path.append(FeedTabView.Route.profile(user)) },
                    fontSize: 14
                )
            }
            Spacer()
        }
        .padding(.horizontal, 16 + CGFloat(depth) * 28)
        .padding(.vertical, 10)
        Divider().overlay(Color.lokipsBorder).padding(.leading, 16 + CGFloat(depth) * 28)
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

    private var canReply: Bool {
        !replyText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private var replyComposer: some View {
        VStack(alignment: .leading, spacing: 8) {
            Divider().overlay(Color.lokipsBorder)
            if let handle = visiblePost?.authorHandle {
                (Text("Replying to ").foregroundStyle(Color.lokipsMuted)
                 + Text("@\(handle)").foregroundStyle(Color.lokipsBlue))
                    .font(LokipsFont.sans(14))
                    .padding(.horizontal, 16)
                    .padding(.top, 4)
            }
            HStack(alignment: .center, spacing: 10) {
                UserAvatar(name: authStore.user?.name ?? "?", imageURL: authStore.user?.avatar, size: 32)
                TextField("Post your reply", text: $replyText, axis: .vertical)
                    .lineLimit(1...4)
                    .font(LokipsFont.sans(15))
                    .foregroundStyle(.lokipsInk)
                Button {
                    Task { await submitReply() }
                } label: {
                    Group {
                        if isSubmittingReply {
                            ProgressView().tint(.white)
                        } else {
                            Text("Reply").font(LokipsFont.sans(14, .bold)).foregroundStyle(.white)
                        }
                    }
                    .padding(.horizontal, 18)
                    .padding(.vertical, 8)
                    .background(canReply ? Color.lokipsBlue : Color.lokipsBlueDisabled)
                    .clipShape(Capsule())
                }
                .disabled(!canReply || isSubmittingReply)
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 10)
        }
        .background(Color.lokipsSurface)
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
