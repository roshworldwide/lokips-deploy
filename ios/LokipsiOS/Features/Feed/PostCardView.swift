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
    /// Tapping a video's media area — the feed opens the reels player on it.
    var onOpenVideo: ((Post) -> Void)? = nil
    /// Feed autoplay: the feed's shared inline player, non-nil only while this
    /// post is the active (predominantly visible) video. Default keeps
    /// previews and non-feed hosts on the static poster.
    var inlinePlayer: FeedVideoPlayerController? = nil
    /// Profile-only: draws the "📌 Pinned" marker above the post header.
    var showPinBadge: Bool = false

    @Environment(\.feedStore) private var store
    @Environment(\.authStore) private var authStore
    @State private var didLogImpression: Bool = false
    @State private var showFullText: Bool = false

    // Meatball-menu state.
    @State private var showReportDialog: Bool = false
    @State private var showImpressions: Bool = false
    @State private var showReplySettings: Bool = false
    @State private var showReplyComposer: Bool = false
    /// Local override after a pin/unpin round-trip (seeds from
    /// `currentUser.pinnedPostId`).
    @State private var pinnedOverride: Bool?
    /// Local override after a follow/unfollow (seeds from `followingList`).
    @State private var followingOverride: Bool?

    private let postService = PostService()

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
            if showPinBadge {
                Text("📌 Pinned")
                    .font(LokipsFont.sans(12, .semibold))
                    .foregroundStyle(.lokipsMuted)
                    .padding(.leading, 12)
                    .padding(.top, 8)
            }

            // Web CardHeader mobile override: padding 10px 12px 0 12px.
            header(post)
                .padding(.horizontal, 12)
                .padding(.top, 10)

            // Web CardContent mobile override: padding 2px 12px 8px 12px
            // (text hugs the author row).
            bodyText(post)
                .padding(.horizontal, 12)
                .padding(.top, 2)

            if !post.media.isEmpty {
                let isVideo = post.mediaType == .video
                // PostMediaGallery carries its own `.padding(.horizontal, 16)`,
                // so media is inset 4pt further than the text column.
                PostMediaGallery(
                    media: post.media,
                    isVideo: isVideo,
                    onVideoTap: isVideo ? { onOpenVideo?(post) } : nil,
                    inlinePlayer: isVideo ? inlinePlayer : nil
                )
                .padding(.top, 12)
            }

            // Web: CardContent pb (8) + CardFooter px-3 py-2 → 16 above, 8 below.
            PostActionsBar(post: post, onReplyTap: { showReplyComposer = true })
                .padding(.horizontal, 12)
                .padding(.top, 16)
                .padding(.bottom, 8)

            // Web card is border-b border-border/50.
            Divider().overlay(Color.lokipsBorder.opacity(0.5))
        }
        .contentShape(Rectangle())
        .onTapGesture { onOpenDetail(post) }
        .confirmationDialog(
            "Report post",
            isPresented: $showReportDialog,
            titleVisibility: .visible
        ) {
            reportButtons(post)
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Help us understand the problem. What's going on with this post?")
        }
        .confirmationDialog(
            "Who can reply?",
            isPresented: $showReplySettings,
            titleVisibility: .visible
        ) {
            replySettingsButtons(post)
            Button("Cancel", role: .cancel) {}
        }
        .sheet(isPresented: $showImpressions) {
            ImpressionsSheet(post: post)
                .presentationDetents([.height(320)])
        }
        .sheet(isPresented: $showReplyComposer) {
            PostReplyComposerSheet(post: post) { ok in
                if ok { store.adjustComments(post.id, by: 1) }
            }
            .presentationDetents([.height(260)])
        }
    }

    // MARK: - Header (author + meatball)

    private func header(_ post: Post) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Button { onOpenProfile(post.authorHandle) } label: {
                UserAvatar(
                    name: post.authorName,
                    imageURL: post.authorAvatar,
                    ringColor: workRingColor(openToWork: post.authorOpenToWork, isHiring: post.authorIsHiring)
                )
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

                    SubscriptionBadge(tier: post.authorSubscriptionTier, size: 15)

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

            meatballMenu(post)
        }
    }

    // MARK: - Meatball menu

    private func meatballMenu(_ post: Post) -> some View {
        Menu {
            if isOwn(post: post) {
                Button("Delete post", role: .destructive) {
                    Task { await deletePost(post) }
                }
                Button("View post impressions") { showImpressions = true }
                Button(isPinned(post) ? "Unpin from profile" : "Pin to profile") {
                    Task { await togglePin(post) }
                }
                Button("Change who can reply") { showReplySettings = true }
            } else {
                Button("Not interested") {
                    store.remove(post.id)
                    ToastCenter.shared.show("Got it. We'll show you less of this.", systemImage: "eye.slash")
                }
                Button("Report post", role: .destructive) { showReportDialog = true }
                Button("Request fact check") {
                    ToastCenter.shared.show("Fact check requested. Our team will review.", systemImage: "checkmark.seal")
                }
                Button(isFollowing(post) ? "Unfollow @\(post.authorHandle)" : "Follow @\(post.authorHandle)") {
                    toggleFollow(post)
                }
                Button("Mute @\(post.authorHandle)") { muteAuthor(post) }
                Button("Block @\(post.authorHandle)", role: .destructive) { blockAuthor(post) }
            }
        } label: {
            Image(systemName: "ellipsis")
                .font(LokipsFont.sans(14, .bold))
                .foregroundStyle(.lokipsMuted)
                .frame(width: 28, height: 28)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    /// Web-parity report reasons — same list, sent to `POST /posts/:id/report`.
    @ViewBuilder
    private func reportButtons(_ post: Post) -> some View {
        let reasons: [(id: String, label: String)] = [
            ("spam", "Spam"),
            ("abuse", "Abuse & Harassment"),
            ("harmful", "Harmful or dangerous"),
            ("misleading", "Misleading information"),
            ("privacy", "Privacy violation"),
            ("ip", "Intellectual property"),
            ("adult", "Adult content"),
            ("hate", "Hate speech"),
            ("impersonation", "Impersonation"),
            ("other", "Something else"),
        ]
        ForEach(reasons, id: \.id) { reason in
            Button(reason.label) {
                Task {
                    do {
                        try await postService.report(post.id, reason: reason.id)
                        ToastCenter.shared.show("Report submitted. We'll review it.", systemImage: "flag")
                    } catch {
                        ToastCenter.shared.show("Couldn't submit report. Try again.", systemImage: "exclamationmark.triangle.fill", tint: .red)
                    }
                }
                store.remove(post.id)
            }
        }
    }

    @ViewBuilder
    private func replySettingsButtons(_ post: Post) -> some View {
        let options: [(ReplyPermission, String)] = [
            (.everyone, "Everyone"),
            (.following, "People you follow"),
            (.mentioned, "Only people you mention"),
        ]
        ForEach(options, id: \.0) { permission, label in
            Button(post.replySettings.permission == permission ? "\(label) ✓" : label) {
                Task {
                    _ = try? await postService.update(post.id, UpdatePostPayload(replyPermission: permission))
                }
                ToastCenter.shared.show("Replies set to: \(label)", systemImage: "bubble.left")
            }
        }
    }

    // MARK: - Body text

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
            // Web truncates the feed-card body at 140 chars with a blue
            // "Show more" / "Show less" toggle.
            let isLong = post.content.count > 140
            let shown = (isLong && !showFullText) ? String(post.content.prefix(140)) + "…" : post.content
            VStack(alignment: .leading, spacing: 2) {
                HashtagText(content: shown, onHashtag: onOpenHashtag, onMention: onOpenProfile)
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .fixedSize(horizontal: false, vertical: true)
                    .lineSpacing(3)
                if isLong {
                    Button { showFullText.toggle() } label: {
                        Text(showFullText ? "Show less" : "Show more")
                            .font(LokipsFont.sans(15, .medium))
                            .foregroundStyle(.lokipsBlue)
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

    // MARK: - Helpers

    private func isOwn(post: Post) -> Bool {
        authStore.user?.id == post.userId
    }

    /// Pinned state seeds from the server (`currentUser.pinnedPostId`), with a
    /// local override after a pin/unpin round-trip.
    private func isPinned(_ post: Post) -> Bool {
        pinnedOverride ?? (authStore.user?.pinnedPostId == post.id)
    }

    private func isFollowing(_ post: Post) -> Bool {
        followingOverride ?? (authStore.user?.followingList.contains(post.userId) ?? false)
    }

    private func deletePost(_ post: Post) async {
        do {
            try await postService.delete(post.id)
            store.remove(post.id)
            ToastCenter.shared.show("Post deleted", systemImage: "trash.fill")
        } catch {
            ToastCenter.shared.show("Couldn't delete post", systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    /// Server-side pin (users.pinned_post_id) — the profile lifts it to the top.
    private func togglePin(_ post: Post) async {
        let currentlyPinned = isPinned(post)
        do {
            if currentlyPinned {
                _ = try await postService.unpin(post.id)
            } else {
                _ = try await postService.pin(post.id)
            }
            pinnedOverride = !currentlyPinned
            ToastCenter.shared.show(
                currentlyPinned ? "Unpinned from profile" : "Pinned to your profile",
                systemImage: "pin"
            )
        } catch {
            ToastCenter.shared.show("Couldn't update pin", systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func toggleFollow(_ post: Post) {
        let wasFollowing = isFollowing(post)
        followingOverride = !wasFollowing
        ToastCenter.shared.show(
            wasFollowing ? "Unfollowed @\(post.authorHandle)" : "Following @\(post.authorHandle)",
            systemImage: wasFollowing ? "person.badge.minus" : "person.badge.plus"
        )
        Task {
            do {
                if wasFollowing { _ = try await FollowService().unfollow(post.userId) }
                else { _ = try await FollowService().follow(post.userId) }
            } catch {
                followingOverride = wasFollowing
            }
        }
    }

    /// Mute = BOTH the server (feeds exclude on every device) AND the local mirror.
    private func muteAuthor(_ post: Post) {
        Task { _ = try? await BlockService().mute(post.userId) }
        AccountBlockStore.mute(BlockedAccount(id: post.userId, name: post.authorName, username: post.authorHandle, avatar: post.authorAvatar))
        store.remove(post.id)
        ToastCenter.shared.show("You won't see posts from @\(post.authorHandle)", systemImage: "speaker.slash")
    }

    /// Block = BOTH the server AND the local mirror.
    private func blockAuthor(_ post: Post) {
        Task { _ = try? await BlockService().block(post.userId) }
        AccountBlockStore.block(BlockedAccount(id: post.userId, name: post.authorName, username: post.authorHandle, avatar: post.authorAvatar))
        store.remove(post.id)
        ToastCenter.shared.show("Blocked @\(post.authorHandle)", systemImage: "hand.raised")
    }
}

// MARK: - Impressions sheet

/// "Post Impressions" dialog — Impressions / Engagements / Likes / Reposts.
private struct ImpressionsSheet: View {
    let post: Post
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text("Post Impressions")
                    .font(LokipsFont.sans(18, .bold))
                    .foregroundStyle(.lokipsInk)
                Spacer()
                Button("Done") { dismiss() }
                    .font(LokipsFont.sans(15, .bold))
                    .foregroundStyle(.lokipsBlue)
            }
            .padding(.bottom, 18)

            VStack(spacing: 10) {
                statLine("Impressions", post.impressions)
                statLine("Engagements", post.likes + post.reposts + post.comments)
                statLine("Likes", post.likes)
                statLine("Reposts", post.reposts)
            }
            Spacer()
        }
        .padding(20)
        .background(Color.lokipsSurface)
    }

    private func statLine(_ label: String, _ value: Int) -> some View {
        HStack {
            Text(label).font(LokipsFont.sans(15)).foregroundStyle(.lokipsMuted)
            Spacer()
            Text(CompactNumber.format(value)).font(LokipsFont.sans(17, .bold)).foregroundStyle(.lokipsInk)
        }
    }
}

// MARK: - Reply composer sheet

/// Inline reply composer sheet — port of the web XReplyModal (comment icon →
/// reply box). `onDone(ok)` fires after the round-trip so the host can bump
/// the cached reply count.
private struct PostReplyComposerSheet: View {
    let post: Post
    var onDone: (Bool) -> Void = { _ in }

    @Environment(\.dismiss) private var dismiss
    @State private var text: String = ""
    @State private var submitting: Bool = false

    private var canReply: Bool {
        !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !submitting
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Replying to @\(post.authorHandle)")
                .font(LokipsFont.sans(13))
                .foregroundStyle(.lokipsMuted)

            TextField("Write a reply...", text: $text, axis: .vertical)
                .lineLimit(3...6)
                .font(LokipsFont.sans(15))
                .foregroundStyle(.lokipsInk)
                .padding(10)
                .background(Color.lokipsHover)
                .clipShape(RoundedRectangle(cornerRadius: 10))

            HStack {
                Spacer()
                Button {
                    submit()
                } label: {
                    Group {
                        if submitting {
                            ProgressView().tint(.white)
                        } else {
                            Text("Reply").font(LokipsFont.sans(15, .bold)).foregroundStyle(.white)
                        }
                    }
                    .padding(.horizontal, 20)
                    .padding(.vertical, 10)
                    .background(canReply ? Color.lokipsBlue : Color.lokipsBlueDisabled)
                    .clipShape(Capsule())
                }
                .disabled(!canReply)
            }
            Spacer()
        }
        .padding(16)
        .background(Color.lokipsBackground)
    }

    private func submit() {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, !submitting else { return }
        submitting = true
        Task {
            let ok: Bool
            do {
                _ = try await ReplyService().create(forPost: post.id, .init(content: trimmed))
                ok = true
            } catch {
                ok = false
            }
            submitting = false
            ToastCenter.shared.show(
                ok ? "Reply posted" : "Couldn't post reply",
                systemImage: ok ? "bubble.left.fill" : "exclamationmark.triangle.fill",
                tint: ok ? .primary : .red
            )
            onDone(ok)
            if ok { dismiss() }
        }
    }
}
