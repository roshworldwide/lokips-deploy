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
    @State private var showFullText: Bool = false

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

            if !post.media.isEmpty {
                PostMediaGallery(media: post.media, isVideo: post.mediaType == .video)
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
                Button("Hide this post") {
                    store.remove(post.id)
                    ToastCenter.shared.show("Post hidden", systemImage: "eye.slash")
                }
                Button("Mute @\(post.authorHandle)") {
                    AccountBlockStore.mute(BlockedAccount(id: post.userId, name: post.authorName, username: post.authorHandle, avatar: post.authorAvatar))
                    store.remove(post.id)
                    ToastCenter.shared.show("You won't see posts from @\(post.authorHandle)", systemImage: "speaker.slash")
                }
                Button("Block @\(post.authorHandle)", role: .destructive) {
                    AccountBlockStore.block(BlockedAccount(id: post.userId, name: post.authorName, username: post.authorHandle, avatar: post.authorAvatar))
                    store.remove(post.id)
                    ToastCenter.shared.show("Blocked @\(post.authorHandle)", systemImage: "hand.raised")
                }
                Button("Report post", role: .destructive) {
                    store.remove(post.id)
                    ToastCenter.shared.show("Reported — thanks, we'll review this.", systemImage: "flag")
                }
            }
            Button("Cancel", role: .cancel) {}
        }
    }

    // MARK: - Header (author + meatball)

    private func header(_ post: Post) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Button { onOpenProfile(post.authorHandle) } label: {
                UserAvatar(name: post.authorName, imageURL: post.authorAvatar)
                    .overlay(Circle().stroke(Color.lokipsBorder, lineWidth: 0.5))
            }
            .buttonStyle(.plain)

            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 4) {
                    Button { onOpenProfile(post.authorHandle) } label: {
                        Text(post.authorName)
                            .font(LokipsFont.sans(15, .bold))
                            .foregroundStyle(.lokipsInk)
                            .lineLimit(1)
                    }
                    .buttonStyle(.plain)

                    Text("@\(post.authorHandle)")
                        .font(LokipsFont.sans(14))
                        .foregroundStyle(.lokipsMuted)
                        .lineLimit(1)

                    Text("·")
                        .foregroundStyle(Color.lokipsMuted.opacity(0.5))

                    Text(RelativeTime.short(fromUnixMs: post.createdAt))
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsMuted)
                }
            }

            Spacer()

            Button {
                showActionSheet = true
            } label: {
                Image(systemName: "ellipsis")
                    .font(LokipsFont.sans(14, .bold))
                    .foregroundStyle(.lokipsMuted)
                    .frame(width: 28, height: 28)
            }
            .buttonStyle(.plain)
        }
    }

    @ViewBuilder
    private func bodyText(_ post: Post) -> some View {
        let segments = parseContentSegments(post.content)
        if segments.contains(where: { $0.isCode }) {
            // Posts with a ```fenced``` code block render text + styled code blocks.
            VStack(alignment: .leading, spacing: 8) {
                ForEach(segments.indices, id: \.self) { i in
                    let seg = segments[i]
                    if seg.isCode {
                        codeBlock(seg)
                    } else if !seg.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        HashtagText(content: seg.text, onHashtag: onOpenHashtag, onMention: onOpenProfile)
                            .multilineTextAlignment(.leading)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .fixedSize(horizontal: false, vertical: true)
                            .lineSpacing(3)
                    }
                }
            }
        } else {
            // Web truncates the feed-card body at 140 chars with a blue "Show more".
            let isLong = post.content.count > 140
            let shown = (isLong && !showFullText) ? String(post.content.prefix(140)) + "…" : post.content
            VStack(alignment: .leading, spacing: 2) {
                HashtagText(content: shown, onHashtag: onOpenHashtag, onMention: onOpenProfile)
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .fixedSize(horizontal: false, vertical: true)
                    .lineSpacing(3)
                if isLong && !showFullText {
                    Button { showFullText = true } label: {
                        Text("Show more").font(LokipsFont.sans(15, .medium)).foregroundStyle(.lokipsBlue)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private struct ContentSegment { let text: String; let isCode: Bool; let language: String }

    private func parseContentSegments(_ content: String) -> [ContentSegment] {
        guard content.contains("```") else { return [.init(text: content, isCode: false, language: "")] }
        var segments: [ContentSegment] = []
        for (i, part) in content.components(separatedBy: "```").enumerated() {
            if i % 2 == 0 {
                segments.append(.init(text: part, isCode: false, language: ""))
            } else {
                var code = part, lang = ""
                if let nl = part.firstIndex(of: "\n") {
                    let first = String(part[..<nl]).trimmingCharacters(in: .whitespaces)
                    if first.count <= 16 && !first.contains(" ") { lang = first; code = String(part[part.index(after: nl)...]) }
                }
                segments.append(.init(text: code.trimmingCharacters(in: .newlines), isCode: true, language: lang))
            }
        }
        return segments
    }

    private func codeBlock(_ seg: ContentSegment) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            if !seg.language.isEmpty {
                Text(seg.language.uppercased()).font(LokipsFont.sans(10, .semibold)).foregroundStyle(.lokipsMuted)
            }
            ScrollView(.horizontal, showsIndicators: false) {
                Text(seg.text).font(.system(.footnote, design: .monospaced)).foregroundStyle(.lokipsInk)
                    .textSelection(.enabled)
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.lokipsHover)
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.lokipsBorder, lineWidth: 1))
    }

    @ViewBuilder
    private func mediaView(url: URL, isVideo: Bool) -> some View {
        if isVideo {
            // P2 placeholder. Real video player ships in P2.5 (uses
            // AVKit.VideoPlayer + autoplay-when-visible logic).
            ZStack {
                Color.black
                Image(systemName: "play.circle.fill")
                    .font(LokipsFont.sans(48))
                    .foregroundStyle(.white)
            }
            .aspectRatio(16/9, contentMode: .fit)
            .clipShape(RoundedRectangle(cornerRadius: 16))
            .padding(.horizontal, 16)
        } else {
            AsyncImage(url: url) { phase in
                switch phase {
                case .empty:
                    Color.lokipsHover
                case .success(let img):
                    img.resizable().scaledToFill()
                case .failure:
                    Color.lokipsHover
                @unknown default:
                    Color.lokipsHover
                }
            }
            .aspectRatio(contentMode: .fit)
            .frame(maxWidth: .infinity)
            .clipShape(RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsBorder, lineWidth: 0.5))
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
