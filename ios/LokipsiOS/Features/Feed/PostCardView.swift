import SwiftUI

/// Single feed-row representation of a post. Used inside Feed, Profile,
/// Saved, Hashtag results — every list of posts in the app.
///
/// Reads its data live from `FeedStore.postsById[id]` so optimistic
/// engagement updates anywhere reflect everywhere. The parent passes only
/// the post `id`; the card resolves through the store.
struct PostCardView: View {
    let postId: String
    var onOpenDetail: (Post) -> Void = { _ in }
    var onOpenProfile: (String) -> Void = { _ in }
    var onOpenHashtag: (String) -> Void = { _ in }

    @Environment(\.feedStore) private var store
    @Environment(\.authStore) private var authStore
    @State private var didLogImpression: Bool = false
    @State private var showActionSheet: Bool = false

    var body: some View {
        if let post = store.post(for: postId) {
            content(post)
                .onAppear {
                    guard !didLogImpression else { return }
                    didLogImpression = true
                    Task { await store.recordImpression(postId) }
                }
        } else {
            // Post was removed (e.g., deleted from another surface).
            EmptyView()
        }
    }

    // MARK: - Body

    @ViewBuilder
    private func content(_ post: Post) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            header(post)
                .padding(.horizontal, 16)
                .padding(.top, 12)

            bodyText(post)
                .padding(.horizontal, 16)
                .padding(.top, 6)

            if let url = post.heroMediaURL {
                mediaView(url: url, isVideo: post.mediaType == .video)
                    .padding(.top, 10)
            }

            PostActionsBar(post: post, onReplyTap: { onOpenDetail(post) })
                .padding(.horizontal, 16)
                .padding(.vertical, 10)

            Divider()
        }
        .contentShape(Rectangle())
        .onTapGesture { onOpenDetail(post) }
        .confirmationDialog("Post actions", isPresented: $showActionSheet, titleVisibility: .hidden) {
            if isOwn(post: post) {
                Button("Delete post", role: .destructive) {
                    Task { await deletePost(post) }
                }
            } else {
                Button("Hide this post") { /* P3 */ }
                Button("Report post", role: .destructive) { /* P3 */ }
            }
            Button("Cancel", role: .cancel) {}
        }
    }

    // MARK: - Header (author + meatball)

    private func header(_ post: Post) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Button { onOpenProfile(post.authorHandle) } label: {
                UserAvatar(name: post.authorName, imageURL: post.authorAvatar)
            }
            .buttonStyle(.plain)

            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 4) {
                    Button { onOpenProfile(post.authorHandle) } label: {
                        Text(post.authorName)
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(Color(.label))
                            .lineLimit(1)
                    }
                    .buttonStyle(.plain)

                    Text("@\(post.authorHandle)")
                        .font(.system(size: 14))
                        .foregroundStyle(.secondary)
                        .lineLimit(1)

                    Text("·")
                        .foregroundStyle(.secondary)

                    Text(RelativeTime.short(fromUnixMs: post.createdAt))
                        .font(.system(size: 13))
                        .foregroundStyle(.secondary)
                }
            }

            Spacer()

            Button {
                showActionSheet = true
            } label: {
                Image(systemName: "ellipsis")
                    .font(.system(size: 14, weight: .bold))
                    .foregroundStyle(.secondary)
                    .frame(width: 28, height: 28)
            }
            .buttonStyle(.plain)
        }
    }

    private func bodyText(_ post: Post) -> some View {
        HashtagText(
            content: post.content,
            onHashtag: onOpenHashtag,
            onMention: onOpenProfile
        )
        .multilineTextAlignment(.leading)
        .frame(maxWidth: .infinity, alignment: .leading)
        .fixedSize(horizontal: false, vertical: true)
    }

    @ViewBuilder
    private func mediaView(url: URL, isVideo: Bool) -> some View {
        if isVideo {
            // P2 placeholder. Real video player ships in P2.5 (uses
            // AVKit.VideoPlayer + autoplay-when-visible logic).
            ZStack {
                Color.black
                Image(systemName: "play.circle.fill")
                    .font(.system(size: 48))
                    .foregroundStyle(.white)
            }
            .aspectRatio(16/9, contentMode: .fit)
            .clipShape(RoundedRectangle(cornerRadius: 16))
            .padding(.horizontal, 16)
        } else {
            AsyncImage(url: url) { phase in
                switch phase {
                case .empty:
                    Color(.systemGray6)
                case .success(let img):
                    img.resizable().scaledToFill()
                case .failure:
                    Color(.systemGray5)
                @unknown default:
                    Color(.systemGray6)
                }
            }
            .aspectRatio(contentMode: .fit)
            .frame(maxWidth: .infinity)
            .clipShape(RoundedRectangle(cornerRadius: 16))
            .padding(.horizontal, 16)
        }
    }

    // MARK: - Helpers

    private func isOwn(post: Post) -> Bool {
        authStore.user?.id == post.userId
    }

    private func deletePost(_ post: Post) async {
        do {
            try await PostService().delete(post.id)
            store.remove(post.id)
            ToastCenter.shared.show("Post deleted", systemImage: "trash.fill")
        } catch {
            ToastCenter.shared.show("Couldn't delete post", systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }
}
