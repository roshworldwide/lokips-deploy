import SwiftUI

struct PostCardView: View {
    let postId: String
    var onOpenDetail: (Post) -> Void = { _ in }
    var onOpenProfile: (String) -> Void = { _ in }
    var onOpenHashtag: (String) -> Void = { _ in }
    var onOpenVideo: ((Post) -> Void)? = nil
    var inlinePlayer: FeedVideoPlayerController? = nil
    var showPinBadge: Bool = false

    @Environment(\.feedStore) private var store
    @Environment(\.authStore) private var authStore
    @State private var didLogImpression: Bool = false
    @State private var votedPoll: PostPoll?
    @State private var showFullText: Bool = false

    @State private var showReportDialog: Bool = false
    @State private var showImpressions: Bool = false
    @State private var showReplySettings: Bool = false
    @State private var pinnedOverride: Bool?
    @State private var followingOverride: Bool?

    private let postService = PostService()

    var body: some View {
        if let post = store.post(for: postId) {
            content(post)
                // Reported when actually on screen, not on onAppear: a lazy
                // stack builds rows several posts ahead of the viewport, and the
                // server leaves viewed posts out of later feeds.
                .onGeometryChange(for: Bool.self) { geo in
                    // The scroll view's visible bounds, in this card's coordinates.
                    guard let viewport = geo.bounds(of: .scrollView) else { return true }
                    let frame = CGRect(x: -viewport.minX, y: -viewport.minY,
                                       width: geo.size.width, height: geo.size.height)
                    return postIsOnScreen(frame: frame, viewport: viewport.size)
                } action: { onScreen in
                    guard onScreen, !didLogImpression else { return }
                    didLogImpression = true
                    Task { await store.recordImpression(postId) }
                }
                .trackImpression(.postViewed, id: postId, [
                    "post_id": .string(postId),
                    "author_id": .string(post.userId),
                ])
        } else {
            EmptyView()
        }
    }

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

            header(post)
                .padding(.horizontal, 12)
                .padding(.top, 10)

            bodyText(post)
                .padding(.horizontal, 12)
                .padding(.top, 2)

            if !post.media.isEmpty {
                let isVideo = post.isVideoPost
                PostMediaGallery(
                    media: post.media,
                    isVideo: isVideo,
                    onVideoTap: isVideo ? { onOpenVideo?(post) } : nil,
                    inlinePlayer: isVideo ? inlinePlayer : nil,
                    mediaMeta: post.mediaMeta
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

            PostActionsBar(post: post, onReplyTap: { openReplyComposer(post) })
                .padding(.horizontal, 12)
                .padding(.top, 16)
                .padding(.bottom, 8)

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
    }

    /// The app's one reply composer (`ReplyComposerPresenter`), not a sheet
    /// of this card's own: the card is a row the feed rebuilds.
    private func openReplyComposer(_ post: Post) {
        let store = store
        ReplyComposerPresenter.shared.present(ReplyComposerTarget(post: post)) { content in
            do {
                _ = try await ReplyService().create(forPost: post.id, .init(content: content))
                await Analytics.shared.track(.replyCreated, [
                    "post_id": .string(post.id),
                    "parent_id": .string(post.id),
                    "is_reply_to_reply": .bool(false),
                ])
                store.adjustComments(post.id, by: 1)
                return true
            } catch {
                return false
            }
        }
    }

    private func header(_ post: Post) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Button { onOpenProfile(post.authorHandle) } label: {
                UserAvatar(
                    name: post.authorName,
                    imageURL: post.authorAvatar
                )
            }
            .buttonStyle(.plain)

            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 4) {
                    Button { onOpenProfile(post.authorHandle) } label: {
                        NameWithBadges(text: post.authorName,
                                       isVerified: post.authorIsVerified,
                                       plan: post.authorSubscriptionTier,
                                       nameFont: .lokips(15, .bold))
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

            meatballMenu(post)
        }
    }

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
                    ToastCenter.shared.show("Got it. This post is hidden.", systemImage: "eye.slash")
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
        .accessibilityIdentifier("post-menu")
    }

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

    private func livePoll(_ post: Post) -> PostPoll? { votedPoll ?? post.poll }

    private func vote(_ index: Int, on post: Post) async {
        guard let poll = livePoll(post), poll.myVote != index else { return }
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

    @ViewBuilder
    private func bodyText(_ post: Post) -> some View {
        let segments = parseContentSegments(post.content)
        if segments.contains(where: { $0.isCode }) {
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
            let isLong = Self.isLongText(post.content)
            let shown = showFullText ? post.content : Self.collapsedText(post.content)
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

    /// Text posts show this many characters before "Show more" (Blank 70: up from 140).
    nonisolated static let collapsedCharacterLimit = 260

    nonisolated static func isLongText(_ content: String) -> Bool {
        content.count > collapsedCharacterLimit
    }

    nonisolated static func collapsedText(_ content: String) -> String {
        isLongText(content) ? String(content.prefix(collapsedCharacterLimit)) + "…" : content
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

    private func isOwn(post: Post) -> Bool {
        authStore.user?.id == post.userId
    }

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
                let result = wasFollowing
                    ? try await FollowService().unfollow(post.userId)
                    : try await FollowService().follow(post.userId)
                authStore.setFollowing(userId: post.userId, following: result.isFollowing,
                                       requested: result.pending, followers: result.followers)
                // The session's list has it now, and keeps up with a change made
                // anywhere else; an override here would freeze this card.
                followingOverride = nil
                if result.pending {
                    ToastCenter.shared.show("Requested to follow @\(post.authorHandle)", systemImage: "person.badge.clock")
                }
            } catch {
                followingOverride = wasFollowing
            }
        }
    }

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

/// A post counts as seen when at least half of it is inside the scroll
/// viewport (`frame` is relative to it) — or, for a post taller than the
/// viewport, when it fills half of it.
func postIsOnScreen(frame: CGRect, viewport: CGSize) -> Bool {
    guard frame.height > 0, viewport.height > 0 else { return false }
    let visible = max(0, min(frame.maxY, viewport.height) - max(frame.minY, 0))
    return visible >= frame.height * 0.5 || visible >= viewport.height * 0.5
}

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

/// What the reply composer is replying TO — a post in the feed, or a reply on
/// the detail screen. Both surfaces must show the SAME popup, so the sheet
/// takes this neutral description instead of a `Post`.
///
/// `id` is the entity being replied to, which also drives `.sheet(item:)`.
struct ReplyComposerTarget: Identifiable, Equatable {
    let id: String
    let authorName: String
    let authorHandle: String
    let authorAvatar: String?
    let authorTier: SubscriptionTier
    let createdAt: Int64
    let content: String
    /// What the feed shows of it: every photo, or the video.
    let media: [String]
    let isVideo: Bool

    init(post: Post) {
        id = post.id
        authorName = post.authorName
        authorHandle = post.authorHandle
        authorAvatar = post.authorAvatar
        authorTier = post.authorSubscriptionTier
        createdAt = post.createdAt
        content = post.content
        media = post.media
        // As everywhere else: a video from before `mediaType` existed counts.
        isVideo = post.isVideoPost
    }

    init(reply: Reply) {
        id = reply.id
        authorName = reply.authorName
        authorHandle = reply.authorHandle
        authorAvatar = reply.authorAvatar
        authorTier = reply.authorSubscriptionTier ?? .free
        createdAt = reply.createdAt
        // A reply carries its attachments inline in the content string, so the
        // raw text holds image/video URLs and ``` fences. Quoting it verbatim
        // printed that markup at the user; parse it the way the reply row does
        // so the quoted card shows the prose and a real thumbnail, matching
        // what quoting a post looks like.
        let parsed = ReplyContent.parse(reply.content)
        content = parsed.text.trimmingCharacters(in: .whitespacesAndNewlines)
        if parsed.images.isEmpty, let video = parsed.videos.first {
            media = [video]
            isVideo = true
        } else {
            media = parsed.images
            isVideo = false
        }
    }
}

/// The reply popup, presented once for the whole app by `MainTabView`
/// (`ReplyComposerPresenter`). Presentation only — the caller owns how the
/// reply is actually posted, via `onSubmit`, so the feed can fire its own
/// service call while the detail screen routes through its optimistic insert.
///
/// Laid out as one clean full-height sheet (Blank 74): the replied-to post
/// scrolls; "Replying to @handle" sits right over the field, in its column;
/// the Reply bar is pinned to the bottom, so it rides on top of the keyboard;
/// and the keyboard rises once the sheet is up, not mid-slide.
struct PostReplyComposerSheet: View {
    let target: ReplyComposerTarget
    /// Returns true when the reply was accepted. The sheet dismisses on true.
    var onSubmit: @MainActor (String) async -> Bool

    @Environment(\.dismiss) private var dismiss
    @Environment(\.authStore) private var authStore
    @State private var text: String = ""
    @State private var draft = ReplyDraft()
    @State private var submitting: Bool = false
    @State private var replyPermission: ReplyPermission = .everyone
    @FocusState private var editorFocused: Bool

    private let characterLimit = 280
    private var remainingChars: Int { characterLimit - text.count }
    private var isOverLimit: Bool { remainingChars < 0 }
    private var charFraction: Double { Double(text.count) / Double(characterLimit) }

    private var canReply: Bool {
        (!text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || draft.hasAny)
            && !isOverLimit && !submitting && !draft.uploading
    }

    private static let fieldAnchor = "reply-composer-field"
    /// Where the field is and where the Reply bar starts, on screen. The
    /// keyboard pushes the bar up, over the field when the post is tall.
    @State private var fieldFrame: CGRect = .zero
    @State private var barTop: CGFloat = .infinity

    /// Brings the field into sight when the line being typed on is under the
    /// bar: the first line while the reply fits the field's three, the last
    /// once it's longer. Not otherwise, so the post isn't scrolled away for
    /// nothing.
    private func revealField(_ proxy: ScrollViewProxy) {
        let threeLines: CGFloat = 60
        let typingLineBottom = fieldFrame.height > threeLines ? fieldFrame.maxY : fieldFrame.minY + 22
        guard editorFocused, typingLineBottom > barTop - 4 else { return }
        withAnimation(.easeOut(duration: 0.2)) {
            proxy.scrollTo(Self.fieldAnchor, anchor: .bottom)
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            Divider().overlay(Color.lokipsBorder)
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 0) {
                        quotedPost
                        composerRow.id(Self.fieldAnchor)
                    }
                    .padding(.horizontal, 16)
                    .padding(.top, 16)
                }
                .scrollDismissesKeyboard(.interactively)
                // Pinned to the bottom: on top of the keyboard while it's up,
                // with the post scrolling under it.
                .safeAreaInset(edge: .bottom, spacing: 0) { footer }
                // With a tall post the field can end up under the keyboard:
                // once the keyboard is up, and as the reply grows, bring the
                // field into sight — only then, so the post isn't scrolled
                // away for nothing.
                .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardDidShowNotification)) { _ in
                    revealField(proxy)
                }
                .onChange(of: text) { _, _ in revealField(proxy) }
            }
        }
        .background(Color.lokipsBackground.ignoresSafeArea())
        .presentationDetents([.large])
        .presentationDragIndicator(.hidden)
        // Opaque, so nothing of the screen underneath shows through it.
        .presentationBackground(Color.lokipsBackground)
        .task {
            // The keyboard comes up once the sheet has finished sliding up.
            // Focusing on appear raised it mid-slide, and the sheet and the
            // keyboard fought over the layout: the composer jumped and landed
            // at a different place from one opening to the next.
            try? await Task.sleep(for: .milliseconds(450))
            editorFocused = true
        }
    }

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

    private var quotedPost: some View {
        HStack(alignment: .top, spacing: 12) {
            UserAvatar(name: target.authorName, imageURL: target.authorAvatar, size: 40)
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 6) {
                    Text(target.authorName)
                        .font(LokipsFont.sans(14, .semibold))
                        .foregroundStyle(.lokipsInk)
                        .lineLimit(1)
                    SubscriptionBadge(tier: target.authorTier, size: 14)
                    Text("@\(target.authorHandle)")
                        .font(LokipsFont.sans(12))
                        .foregroundStyle(.lokipsMuted)
                        .lineLimit(1)
                    Text("·")
                        .font(LokipsFont.sans(12))
                        .foregroundStyle(.lokipsMuted)
                    Text(RelativeTime.short(fromUnixMs: target.createdAt))
                        .font(LokipsFont.sans(12))
                        .foregroundStyle(.lokipsMuted)
                }

                if !target.content.isEmpty {
                    Text(target.content)
                        .font(LokipsFont.sans(15))
                        .foregroundStyle(.lokipsInk)
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }

                if !target.media.isEmpty {
                    // As the feed shows it: the photos, or the video, playable.
                    ReplyQuotedMedia(media: target.media, isVideo: target.isVideo)
                        .padding(.top, 6)
                        .accessibilityElement(children: .contain)
                        .accessibilityIdentifier("reply-composer-media")
                }
            }
            .padding(.bottom, 16)
            Spacer(minLength: 0)
        }
        .background(alignment: .topLeading) {
            Rectangle()
                .fill(Color.lokipsBorder)
                .frame(width: 2)
                .padding(.leading, 19)
                .padding(.top, 40 + 4)
                .padding(.bottom, 4)
        }
    }

    private var composerRow: some View {
        HStack(alignment: .top, spacing: 12) {
            UserAvatar(
                name: authStore.user?.name ?? "You",
                imageURL: authStore.user?.avatar,
                size: 40
            )
            VStack(alignment: .leading, spacing: 6) {
                // Right over the field and in its column, so the two line up
                // (it used to close the quoted post, a column of its own).
                Text("Replying to \(Text("@\(target.authorHandle)").foregroundStyle(Color.lokipsBlue))")
                    .foregroundStyle(Color.lokipsMuted)
                    .font(LokipsFont.sans(13))
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .accessibilityIdentifier("reply-composer-replying-to")

                TextField("Post your reply", text: $text, axis: .vertical)
                    .lineLimit(3...12)
                    .font(LokipsFont.sans(15))
                    .foregroundStyle(.lokipsInk)
                    .focused($editorFocused)
                    .accessibilityIdentifier("reply-composer-field")
                    .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { fieldFrame = $0 }

                ReplyDraftPreviews(draft: $draft)
            }
        }
        .padding(.bottom, 16)
    }

    private var footer: some View {
        VStack(alignment: .leading, spacing: 8) {
            Divider().overlay(Color.lokipsBorder)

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
        .onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).minY } action: { barTop = $0 }
    }

    private var permissionLabel: String {
        switch replyPermission {
        case .everyone:  return "Everyone can reply"
        case .following: return "People you follow can reply"
        default:         return "Only people you mention can reply"
        }
    }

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
        .accessibilityIdentifier("reply-composer-send")
    }

    private func submit() {
        guard canReply else { return }
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        let content = draft.buildContent(text: trimmed)
        guard !content.isEmpty else { return }
        submitting = true
        Task {
            // The caller decides how this is posted: the feed hits the reply
            // service directly, the detail screen routes through its optimistic
            // insert so the thread and its counters update in place.
            let ok = await onSubmit(content)
            submitting = false
            ToastCenter.shared.show(
                ok ? "Reply posted" : "Couldn't post reply",
                systemImage: ok ? "bubble.left.fill" : "exclamationmark.triangle.fill",
                tint: ok ? .primary : .red
            )
            if ok { dismiss() }
        }
    }
}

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
