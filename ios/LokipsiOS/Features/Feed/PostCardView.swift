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
    /// Locally-applied poll tally, so a vote updates this card immediately
    /// instead of waiting for the next feed fetch. nil = use the post's own.
    @State private var votedPoll: PostPoll?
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
                // The spec's post_viewed is "enters viewport >= 1s", which is
                // stricter than the server-side impression above: a fast
                // scroll past must not count.
                .trackImpression(.postViewed, id: postId, [
                    "post_id": .string(postId),
                    "author_id": .string(post.userId),
                ])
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

            if let poll = livePoll(post), poll.options.count >= 2 {
                PostPollView(poll: poll) { index in
                    Task { await vote(index, on: post) }
                }
                .padding(.horizontal, 12)
                .padding(.top, 12)
            }

            // x.com "Show this thread" — shown only when the card ITSELF
            // proves a thread exists: web-created heads carry their synthetic
            // `thread-…` threadId. A mobile-created head's threadId is nil
            // (indistinguishable from a plain post without a network call,
            // which a feed card must not make), so those get no card
            // affordance — their thread still renders on the detail page.
            // Continuations (isThreadHead == false) never show it; they are
            // filtered out of feeds anyway.
            if post.threadId != nil && post.isThreadHead {
                Button { onOpenDetail(post) } label: {
                    Text("Show this thread")
                        .font(LokipsFont.sans(15, .medium))
                        .foregroundStyle(.lokipsBlue)
                }
                .buttonStyle(.plain)
                .padding(.horizontal, 12)
                .padding(.top, 10)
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
            // X.com-style reply modal (web XReplyModal parity) — the quoted
            // post needs room, so this is a large sheet, not a 260pt strip.
            PostReplyComposerSheet(post: post) { ok in
                if ok { store.adjustComments(post.id, by: 1) }
            }
            .presentationDetents([.large])
            .presentationDragIndicator(.hidden)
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

    /// The tally to draw: the freshly-voted one when this session voted,
    /// otherwise whatever the post arrived with. `post` is looked up from the
    /// store inside `body`, so it is threaded through rather than stored.
    private func livePoll(_ post: Post) -> PostPoll? { votedPoll ?? post.poll }

    private func vote(_ index: Int, on post: Post) async {
        guard let poll = livePoll(post), poll.myVote != index else { return }
        // Optimistic: move the vote locally, then reconcile with the server's
        // authoritative tally (which also corrects for other people's votes).
        var optimistic = poll
        if let previous = optimistic.myVote, previous < optimistic.votes.count {
            optimistic.votes[previous] = max(0, optimistic.votes[previous] - 1)
            optimistic.totalVotes = max(0, optimistic.totalVotes - 1)
        }
        if index < optimistic.votes.count {
            optimistic.votes[index] += 1
            optimistic.totalVotes += 1
        }
        optimistic.myVote = index
        votedPoll = optimistic
        if let fresh = try? await postService.votePoll(post.id, optionIndex: index) {
            votedPoll = fresh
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

    /// Mute = BOTH the server (feeds exclude on every device) AND the local
    /// mirror. The mirror is applied optimistically (feed filters hide the
    /// author immediately) and UNDONE if the server call fails — previously a
    /// failed call still showed the success toast and destroyed the posts
    /// locally, i.e. mute silently didn't stick (client "not working" report).
    /// `store.remove` is destructive (no undo until a refetch), so it runs
    /// only AFTER the server confirms.
    private func muteAuthor(_ post: Post) {
        AccountBlockStore.mute(BlockedAccount(id: post.userId, name: post.authorName, username: post.authorHandle, avatar: post.authorAvatar))
        Task {
            do {
                _ = try await BlockService().mute(post.userId)
                store.remove(post.id)
                ToastCenter.shared.show("You won't see posts from @\(post.authorHandle)", systemImage: "speaker.slash")
            } catch {
                AccountBlockStore.unmute(post.userId)
                ToastCenter.shared.show(
                    "Couldn't mute @\(post.authorHandle) — try again.",
                    systemImage: "exclamationmark.triangle.fill",
                    tint: .red
                )
            }
        }
    }

    /// Block = BOTH the server AND the local mirror — same optimistic-with-
    /// rollback pattern as `muteAuthor`: never claim "Blocked" unless the
    /// server actually blocked.
    private func blockAuthor(_ post: Post) {
        AccountBlockStore.block(BlockedAccount(id: post.userId, name: post.authorName, username: post.authorHandle, avatar: post.authorAvatar))
        Task {
            do {
                _ = try await BlockService().block(post.userId)
                store.remove(post.id)
                ToastCenter.shared.show("Blocked @\(post.authorHandle)", systemImage: "hand.raised")
            } catch {
                AccountBlockStore.unblock(post.userId)
                ToastCenter.shared.show(
                    "Couldn't block @\(post.authorHandle) — try again.",
                    systemImage: "exclamationmark.triangle.fill",
                    tint: .red
                )
            }
        }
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

// MARK: - Reply composer sheet (web XReplyModal)

/// X.com-style reply modal — a faithful port of the web's desktop
/// `src/components/XReplyModal.tsx`, which is what the feed's reply icon opens
/// there. Anatomy (top → bottom, exactly as web):
///   ✕ header · the ORIGINAL post quoted (avatar + name + badge + @handle +
///   relative time, content, first media) with a vertical thread rail running
///   from the author's avatar down to YOUR avatar · a muted "Replying to
///   @handle" line (handle in blue) · the composer row ("Post your reply") ·
///   footer with the reply-audience line, the shared attachment toolbar, the
///   280-char progress ring and the blue "Reply" pill (disabled until there is
///   text or an attachment).
/// `onDone(ok)` fires after the round-trip so the host can bump the cached
/// reply count.
private struct PostReplyComposerSheet: View {
    let post: Post
    var onDone: (Bool) -> Void = { _ in }

    @Environment(\.dismiss) private var dismiss
    @Environment(\.authStore) private var authStore
    @State private var text: String = ""
    @State private var draft = ReplyDraft()
    @State private var submitting: Bool = false
    /// Web parity: the modal shows an audience selector; like the web's local
    /// `replyPermission` state it is presentational (the reply endpoint takes
    /// no audience field).
    @State private var replyPermission: ReplyPermission = .everyone
    @FocusState private var editorFocused: Bool

    /// Web XReplyModal `characterLimit`.
    private let characterLimit = 280
    private var remainingChars: Int { characterLimit - text.count }
    private var isOverLimit: Bool { remainingChars < 0 }
    private var charFraction: Double { Double(text.count) / Double(characterLimit) }

    /// Web `canSubmit`: text OR an attachment is a complete reply, within the
    /// limit, and nothing mid-flight.
    private var canReply: Bool {
        (!text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || draft.hasAny)
            && !isOverLimit && !submitting && !draft.uploading
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            Divider().overlay(Color.lokipsBorder)
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    quotedPost
                    composerRow
                }
                .padding(.horizontal, 16)
                .padding(.top, 16)
            }
            footer
        }
        .background(Color.lokipsBackground)
        .onAppear { editorFocused = true }
    }

    // MARK: Header — ✕ only (web: the Reply pill lives in the footer)

    private var header: some View {
        HStack {
            Button { dismiss() } label: {
                Image(systemName: "xmark")
                    .font(.system(size: 17, weight: .medium))
                    .foregroundStyle(.lokipsInk)
                    .frame(width: 32, height: 32)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Close")
            Spacer()
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
    }

    // MARK: Quoted original post + thread rail

    private var quotedPost: some View {
        HStack(alignment: .top, spacing: 12) {
            UserAvatar(name: post.authorName, imageURL: post.authorAvatar, size: 40)
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 6) {
                    Text(post.authorName)
                        .font(LokipsFont.sans(14, .semibold))
                        .foregroundStyle(.lokipsInk)
                        .lineLimit(1)
                    SubscriptionBadge(tier: post.authorSubscriptionTier, size: 14)
                    Text("@\(post.authorHandle)")
                        .font(LokipsFont.sans(12))
                        .foregroundStyle(.lokipsMuted)
                        .lineLimit(1)
                    Text("·")
                        .font(LokipsFont.sans(12))
                        .foregroundStyle(.lokipsMuted)
                    Text(RelativeTime.short(fromUnixMs: post.createdAt))
                        .font(LokipsFont.sans(12))
                        .foregroundStyle(.lokipsMuted)
                }

                if !post.content.isEmpty {
                    Text(post.content)
                        .font(LokipsFont.sans(15))
                        .foregroundStyle(.lokipsInk)
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }

                if let first = post.media.first {
                    quotedMedia(first)
                        .padding(.top, 4)
                }

                // Web: "Replying to <blue @handle>".
                (Text("Replying to ")
                    .foregroundStyle(Color.lokipsMuted)
                 + Text("@\(post.authorHandle)")
                    .foregroundStyle(Color.lokipsBlue))
                    .font(LokipsFont.sans(13))
                    .padding(.top, 4)
            }
            .padding(.bottom, 12) // web pb-3
            Spacer(minLength: 0)
        }
        .background(alignment: .topLeading) {
            // Thread connector (web `w-0.5 bg-border flex-1 my-1`): from just
            // under the author's 40pt avatar down to the composer row, centered
            // on the avatar column.
            Rectangle()
                .fill(Color.lokipsBorder)
                .frame(width: 2)
                .padding(.leading, 19)
                .padding(.top, 40 + 4)
                .padding(.bottom, 4)
        }
    }

    @ViewBuilder
    private func quotedMedia(_ urlString: String) -> some View {
        if post.mediaType == .video {
            ZStack {
                Color.black
                Image(systemName: "play.fill")
                    .font(.system(size: 28))
                    .foregroundStyle(.white)
            }
            .frame(maxWidth: .infinity)
            .frame(height: 140)
            .clipShape(RoundedRectangle(cornerRadius: 16))
            .accessibilityLabel("Post video")
        } else {
            CachedImage(url: URL(string: urlString)) { phase in
                switch phase {
                case .success(let img): img.resizable().scaledToFill()
                default: Color.lokipsHover
                }
            }
            .frame(maxWidth: .infinity)
            .frame(height: 140)
            .clipShape(RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsBorder, lineWidth: 1))
            .accessibilityLabel("Post media")
        }
    }

    // MARK: Composer row — your avatar + "Post your reply"

    private var composerRow: some View {
        HStack(alignment: .top, spacing: 12) {
            UserAvatar(
                name: authStore.user?.name ?? "You",
                imageURL: authStore.user?.avatar,
                size: 40
            )
            VStack(alignment: .leading, spacing: 8) {
                TextField("Post your reply", text: $text, axis: .vertical)
                    .lineLimit(3...12)
                    .font(LokipsFont.sans(15))
                    .foregroundStyle(.lokipsInk)
                    .focused($editorFocused)

                ReplyDraftPreviews(draft: $draft)
            }
        }
        .padding(.bottom, 16)
    }

    // MARK: Footer — audience line, toolbar, char ring, Reply pill

    private var footer: some View {
        VStack(alignment: .leading, spacing: 8) {
            Divider().overlay(Color.lokipsBorder)

            // Reply-audience line (web labels verbatim).
            Menu {
                Button("Everyone") { replyPermission = .everyone }
                Button("People you follow") { replyPermission = .following }
                Button("Only people you mention") { replyPermission = .mentioned }
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: "globe").font(.system(size: 14))
                    Text(permissionLabel).font(LokipsFont.sans(13, .medium))
                }
                .foregroundStyle(.lokipsBlue)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .padding(.horizontal, 16)
            .padding(.top, 8)

            HStack(spacing: 12) {
                // Shared attachment toolbar — image · video · code · emoji
                // (web ComposerToolbar equivalent).
                ReplyAttachToolbar(draft: $draft, onEmoji: { text += $0 })
                Spacer()
                if !text.isEmpty {
                    charRing
                }
                replyButton
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 10)
        }
        .background(Color.lokipsBackground)
    }

    private var permissionLabel: String {
        switch replyPermission {
        case .everyone:  return "Everyone can reply"
        case .following: return "People you follow can reply"
        default:         return "Only people you mention can reply"
        }
    }

    /// Circular character counter (web: blue → yellow at 80% → red over the
    /// limit, with the remaining count shown from 80%).
    private var charRing: some View {
        ZStack {
            Circle()
                .stroke(Color.lokipsMuted.opacity(0.2), lineWidth: 3)
            Circle()
                .trim(from: 0, to: min(charFraction, 1))
                .stroke(ringColor, style: StrokeStyle(lineWidth: 3, lineCap: .round))
                .rotationEffect(.degrees(-90))
            if charFraction >= 0.8 {
                Text("\(remainingChars)")
                    .font(LokipsFont.sans(10, .semibold))
                    .foregroundStyle(isOverLimit ? Color.lokipsError : Color.orange)
            }
        }
        .frame(width: 26, height: 26)
        .accessibilityLabel("Characters remaining")
        .accessibilityValue("\(remainingChars)")
    }

    private var ringColor: Color {
        if charFraction >= 1 { return .lokipsError }
        if charFraction >= 0.8 { return .yellow }
        return .lokipsBlue
    }

    private var replyButton: some View {
        Button {
            submit()
        } label: {
            HStack(spacing: 6) {
                if submitting || draft.uploading {
                    ProgressView().tint(.white).scaleEffect(0.8)
                }
                Text(submitting ? "Replying..." : (draft.uploading ? "Uploading…" : "Reply"))
                    .font(LokipsFont.sans(15, .bold))
                    .foregroundStyle(.white)
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 9)
            .background(canReply ? Color.lokipsBlue : Color.lokipsBlueDisabled)
            .clipShape(Capsule())
        }
        .buttonStyle(.plain)
        .disabled(!canReply)
    }

    // MARK: Submit

    private func submit() {
        guard canReply else { return }
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        // Attachments ride inside `content` (web format — ReplyContent.build).
        let content = draft.buildContent(text: trimmed)
        guard !content.isEmpty else { return }
        submitting = true
        Task {
            let ok: Bool
            do {
                _ = try await ReplyService().create(forPost: post.id, .init(content: content))
                // Inline reply from the card: always a top-level reply, so
                // parent_id is the post and is_reply_to_reply is false.
                await Analytics.shared.track(.replyCreated, [
                    "post_id": .string(post.id),
                    "parent_id": .string(post.id),
                    "is_reply_to_reply": .bool(false),
                ])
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

/// Poll on a feed card. Before voting: tappable option rows. After voting (or
/// on your own poll): each row becomes a filled bar showing its share, with the
/// viewer's pick ticked. Mirrors x.com's behaviour of revealing results only
/// once the viewer has committed a vote.
struct PostPollView: View {
    let poll: PostPoll
    let onVote: (Int) -> Void

    private var hasVoted: Bool { poll.myVote != nil }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(poll.options.indices, id: \.self) { i in
                Button {
                    if !hasVoted { onVote(i) }
                } label: {
                    ZStack(alignment: .leading) {
                        // Result fill — width proportional to this option's share.
                        GeometryReader { geo in
                            RoundedRectangle(cornerRadius: 10)
                                .fill(poll.myVote == i ? Color.lokipsBlue.opacity(0.22) : Color.lokipsHover)
                                .frame(width: hasVoted ? max(8, geo.size.width * poll.share(i)) : geo.size.width)
                        }
                        HStack(spacing: 8) {
                            Text(poll.options[i])
                                .font(LokipsFont.sans(14, poll.myVote == i ? .semibold : .regular))
                                .foregroundStyle(.lokipsInk)
                            if poll.myVote == i {
                                Image(systemName: "checkmark.circle.fill")
                                    .font(.system(size: 13))
                                    .foregroundStyle(Color.lokipsBlue)
                            }
                            Spacer(minLength: 8)
                            if hasVoted {
                                Text("\(Int((poll.share(i) * 100).rounded()))%")
                                    .font(LokipsFont.sans(13, .semibold))
                                    .foregroundStyle(.lokipsMuted)
                                    .monospacedDigit()
                            }
                        }
                        .padding(.horizontal, 12)
                    }
                    .frame(height: 40)
                    .background(Color.lokipsHover.opacity(hasVoted ? 0.45 : 0))
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                    .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.lokipsBorder, lineWidth: 1))
                }
                .buttonStyle(.plain)
                .disabled(hasVoted)
            }

            Text(poll.totalVotes == 1 ? "1 vote" : "\(poll.totalVotes) votes")
                .font(LokipsFont.sans(12))
                .foregroundStyle(.lokipsMuted)
        }
    }
}
