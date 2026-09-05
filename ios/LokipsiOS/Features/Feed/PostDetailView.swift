import SwiftUI
#if canImport(UIKit)
import PhotosUI
#endif

/// Pushes a reply open as its own detail page (pure X.com threading). Declared
/// as its own route type (not a `FeedTabView.Route` case) and registered by
/// `PostDetailView` itself, so reply threads open on EVERY stack that can show
/// a post (Feed, Search, Notifications, Profile) without touching those hosts.
struct ReplyThreadRoute: Hashable {
    let postId: String
    let replyId: String
}

/// Full post + replies — pure X.com reply model (one level per screen).
///
/// - No `focusReplyId`: the post with its DIRECT replies.
/// - `focusReplyId` set: the same post header on top, the focused reply
///   rendered like a post under it, and the reply's DIRECT children below.
///   Going deeper is always a tap that opens the next reply as its own page —
///   no "Show replies", no nesting rails.
struct PostDetailView: View {
    let postId: String
    /// Set = show this reply as the "post" (X-style reply thread view).
    var focusReplyId: String? = nil
    @Binding var path: NavigationPath

    @Environment(\.feedStore) private var store
    @Environment(\.authStore) private var authStore
    @Environment(\.scenePhase) private var scenePhase

    // Post load.
    @State private var fallbackPost: Post?  // Backup if not in feed cache
    @State private var notFound = false
    @State private var loadError: String?
    /// Full-post view only: the post's FULL thread, head first (GET
    /// /posts/:id/thread) — empty when the post isn't part of one. Client
    /// 2026-08-18, issue 4: threads existed in the data but the post page
    /// never rendered them.
    @State private var threadPosts: [Post] = []
    // Replies (ONE level: children of `focusReplyId`, or the post's direct replies).
    @State private var replies: [Reply] = []
    @State private var focusedReply: Reply?
    /// The conversation ABOVE the focused reply, oldest first — the chain of
    /// ancestor replies between the root post and the focused one. The post
    /// itself is rendered separately.
    @State private var ancestors: [Reply] = []
    @State private var isLoadingReplies = false
    @State private var isLoadingMoreReplies = false
    @State private var hasMoreReplies = false
    @State private var repliesCursor: String?
    @State private var repliesError: String?
    // Composer.
    @State private var replyText: String = ""
    @State private var bottomDraft = ReplyDraft()
    @State private var isSubmitting = false
    @State private var pendingReplyIds: Set<String> = []
    @State private var failedReplyIds: Set<String> = []

    /// Detail hero video autoplays (feed parity) through its own controller.
    @State private var heroVideoController = FeedVideoPlayerController()

    private let postService = PostService()
    private let replyService = ReplyService()

    var body: some View {
        VStack(spacing: 0) {
            Divider().overlay(Color.lokipsBorder)
            content
        }
        .background(Color.lokipsBackground.ignoresSafeArea())
        .navigationTitle("Post")
        .navigationBarTitleDisplayMode(.inline)
        .navigationDestination(for: ReplyThreadRoute.self) { route in
            // An empty replyId opens the post itself (the root ancestor row).
            PostDetailView(
                postId: route.postId,
                focusReplyId: route.replyId.isEmpty ? nil : route.replyId,
                path: $path
            )
        }
        .task(id: focusReplyId) { await loadAll() }
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .background, .inactive: heroVideoController.pause()
            case .active: heroVideoController.resume()
            @unknown default: break
            }
        }
        .onDisappear { heroVideoController.release() }
    }

    @ViewBuilder
    private var content: some View {
        if let p = visiblePost {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    if focusReplyId == nil {
                        // Full-post view: the POST is the hero, with the rest
                        // of its thread (if any) connected DIRECTLY under it,
                        // x.com style; the stats row + actions — and then the
                        // replies — follow the LAST thread segment.
                        postHero(p)
                        let continuations = threadContinuations
                        ForEach(Array(continuations.enumerated()), id: \.element.id) { index, segment in
                            threadSegmentRow(
                                segment,
                                isFirst: index == 0,
                                isLast: index == continuations.count - 1
                            )
                        }
                        postEngagement(p)
                    } else {
                        // REPLY-AS-POST view (X model): the focused REPLY is
                        // the hero, with the conversation that led to it above
                        // as tappable context. Previously the original post
                        // stayed the hero and the reply was just another row,
                        // so a reply-to-a-reply had nowhere to live.
                        ancestorRow(
                            name: p.authorName,
                            handle: p.authorHandle,
                            avatar: p.authorAvatar,
                            content: p.content
                        ) {
                            path.append(ReplyThreadRoute(postId: postId, replyId: ""))
                        }
                        ForEach(ancestors) { anc in
                            ancestorRow(
                                name: anc.authorName,
                                handle: anc.authorHandle,
                                avatar: anc.authorAvatar,
                                content: anc.content
                            ) {
                                path.append(ReplyThreadRoute(postId: postId, replyId: anc.id))
                            }
                        }
                        if let focused = focusedReply {
                            ReplyHeroView(
                                reply: focused,
                                onOpenProfile: { handle in path.append(FeedTabView.Route.profile(handle)) },
                                onOpenHashtag: { tag in path.append(FeedTabView.Route.hashtag(tag)) },
                                onLike: { toggleReplyLike(focused.id) },
                                onRepost: { toggleReplyRepost(focused.id) },
                                onSave: { toggleReplySave(focused.id) }
                            )
                        }
                    }
                    repliesSection(p)
                }
            }
            replyComposer(p)
        } else if notFound {
            VStack {
                Spacer()
                Text("This post doesn't exist or has been deleted.")
                    .font(LokipsFont.sans(15))
                    .foregroundStyle(.lokipsMuted)
                    .multilineTextAlignment(.center)
                    .padding(24)
                Spacer()
            }
            .frame(maxWidth: .infinity)
        } else if let loadError {
            VStack {
                Spacer()
                FeedErrorView(message: loadError, onRetry: { Task { await loadAll() } })
                    .padding(16)
                Spacer()
            }
        } else {
            VStack {
                Spacer()
                ProgressView().tint(.lokipsBlue)
                Spacer()
            }
            .frame(maxWidth: .infinity)
        }
    }

    private var visiblePost: Post? {
        store.post(for: postId) ?? fallbackPost
    }

    private var currentUserId: String? { authStore.user?.id }

    // MARK: - Header

    /// The hero half of the post header: author row, content, media,
    /// timestamp + views, reply-audience pill. Thread segments (when the post
    /// has a thread) slot in right after this; `postEngagement` follows them.
    private func postHero(_ p: Post) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 12) {
                Button { path.append(FeedTabView.Route.profile(p.authorHandle)) } label: {
                    UserAvatar(
                        name: p.authorName,
                        imageURL: p.authorAvatar,
                        size: 48,
                        ringColor: workRingColor(openToWork: p.authorOpenToWork, isHiring: p.authorIsHiring)
                    )
                }
                .buttonStyle(.plain)

                VStack(alignment: .leading, spacing: 0) {
                    HStack(spacing: 4) {
                        Text(p.authorName)
                            .font(LokipsFont.sans(18, .bold))
                            .foregroundStyle(.lokipsInk)
                            .lineLimit(1)
                        SubscriptionBadge(tier: p.authorSubscriptionTier, size: 16)
                    }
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
                fontSize: 16
            )
            .padding(.horizontal, 16)

            if !p.media.isEmpty {
                // Feed parity on the detail page: the video AUTOPLAYS (mute
                // toggle lower-right, inside PostMediaGallery) and tapping it
                // opens the reels player; back returns here.
                let isVideo = p.mediaType == .video
                PostMediaGallery(
                    media: p.media,
                    isVideo: isVideo,
                    onVideoTap: isVideo ? {
                        // VideosView consumes .lokipsOpenVideos (startPostId).
                        NotificationCenter.default.post(
                            name: .lokipsOpenVideos, object: nil, userInfo: ["postId": p.id]
                        )
                        path.append(MoreRoute.videos)
                    } : nil,
                    inlinePlayer: isVideo ? heroVideoController : nil
                )
            }

            // Timestamp + views.
            HStack(spacing: 16) {
                Text(RelativeTime.fullDateTime(fromUnixMs: p.createdAt))
                    .font(LokipsFont.sans(14))
                    .foregroundStyle(.lokipsMuted)
                HStack(spacing: 4) {
                    Image(systemName: "eye").font(.system(size: 13))
                    Text("\(CompactNumber.format(p.impressions)) views").font(LokipsFont.sans(14))
                }
                .foregroundStyle(.lokipsMuted)
            }
            .padding(.horizontal, 16)

            // Reply-audience pill (web "Everyone can reply").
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
        }
        // Preserves the old intra-header spacing at the hero/engagement seam
        // (and breathes before the first thread segment when one follows).
        .padding(.bottom, 10)
    }

    /// The engagement half of the post header: stats row + actions bar. Kept
    /// separate from `postHero` so thread segments can render between them.
    private func postEngagement(_ p: Post) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Divider().overlay(Color.lokipsBorder).padding(.horizontal, 16).padding(.vertical, 4)

            // Engagement stats — order matches web: Reposts, Likes, Replies.
            HStack(spacing: 24) {
                stat(label: p.reposts == 1 ? "Repost" : "Reposts", value: p.reposts)
                stat(label: p.likes == 1 ? "Like" : "Likes", value: p.likes)
                // Wire field stays `comments`; the LABEL is "Replies" — a
                // response to a post is a reply in this product.
                stat(label: p.comments == 1 ? "Reply" : "Replies", value: p.comments)
                Spacer()
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)

            Divider().overlay(Color.lokipsBorder)
            PostActionsBar(post: p, showImpressions: false)
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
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

    // MARK: - Thread segments (full-post view)

    /// The thread members rendered UNDER the hero: everything after the viewed
    /// post in thread order. On the head's page that is every continuation;
    /// opening a mid-thread member shows the remainder of the thread below it.
    private var threadContinuations: [Post] {
        guard let idx = threadPosts.firstIndex(where: { $0.id == postId }) else { return [] }
        return Array(threadPosts.dropFirst(idx + 1))
    }

    /// One continuation of the post's thread — a connected x.com-style segment:
    /// rail-linked avatar, author row (same author as the head), rich content
    /// (code blocks via the shared renderer, media via the existing gallery),
    /// timestamp. Tapping opens that post's own detail page.
    private func threadSegmentRow(_ segment: Post, isFirst: Bool, isLast: Bool) -> some View {
        HStack(alignment: .top, spacing: 12) {
            UserAvatar(name: segment.authorName, imageURL: segment.authorAvatar, size: 40)
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 4) {
                    Text(segment.authorName)
                        .font(LokipsFont.sans(15, .semibold))
                        .foregroundStyle(.lokipsInk)
                        .lineLimit(1)
                    SubscriptionBadge(tier: segment.authorSubscriptionTier, size: 14)
                    Text("@\(segment.authorHandle)")
                        .font(LokipsFont.sans(14))
                        .foregroundStyle(.lokipsMuted)
                        .lineLimit(1)
                    Text("·").foregroundStyle(.lokipsMuted)
                    Text(RelativeTime.short(fromUnixMs: segment.createdAt))
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsMuted)
                    // Authors see their own still-scheduled continuations.
                    if segment.isScheduled {
                        Text("· scheduled")
                            .font(LokipsFont.sans(12, .semibold))
                            .foregroundStyle(.lokipsBlue)
                    }
                }
                // Prose, hashtags/mentions and fenced ```code``` blocks through
                // the same rich renderer the reply rows use.
                ReplyRichContentView(
                    content: segment.content,
                    onOpenHashtag: { tag in path.append(FeedTabView.Route.hashtag(tag)) },
                    onOpenProfile: { handle in path.append(FeedTabView.Route.profile(handle)) },
                    fontSize: 16
                )
                if !segment.media.isEmpty {
                    // The gallery carries its own 16pt horizontal padding —
                    // cancel it so media aligns with the segment's text column.
                    PostMediaGallery(media: segment.media, isVideo: segment.mediaType == .video)
                        .padding(.horizontal, -16)
                }
            }
            .padding(.bottom, 12)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 16)
        .padding(.top, 6)
        // Rail down from this avatar toward the next segment's (same geometry
        // as `ancestorRow`: avatar column centered at x = 16 + 20).
        .background(alignment: .topLeading) {
            if !isLast {
                Rectangle()
                    .fill(Color.lokipsBorder)
                    .frame(width: 2)
                    .padding(.leading, 35)
                    .padding(.top, 6 + 40 + 4)
            }
        }
        // Rail up to the previous segment's avatar, closing the row gap.
        .background(alignment: .topLeading) {
            if !isFirst {
                Rectangle()
                    .fill(Color.lokipsBorder)
                    .frame(width: 2, height: 6)
                    .padding(.leading, 35)
            }
        }
        .contentShape(Rectangle())
        .onTapGesture {
            // ReplyThreadRoute is registered by PostDetailView itself, so this
            // works on every stack; an empty replyId opens the post itself.
            path.append(ReplyThreadRoute(postId: segment.id, replyId: ""))
        }
    }

    // MARK: - Ancestor strip (reply-as-post view)

    /// One compact row of the conversation ABOVE the focused reply (the root
    /// post or an ancestor reply). Tapping it opens that node as the hero.
    /// A rail runs from the avatar down to the next node so the context above
    /// the hero reads as the same conversation, not a footnote.
    private func ancestorRow(
        name: String,
        handle: String,
        avatar: String?,
        content: String,
        onTap: @escaping () -> Void
    ) -> some View {
        Button(action: onTap) {
            HStack(alignment: .top, spacing: 12) {
                UserAvatar(name: name, imageURL: avatar, size: 40)
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 4) {
                        Text(name)
                            .font(LokipsFont.sans(15, .semibold))
                            .foregroundStyle(.lokipsInk)
                            .lineLimit(1)
                        Text("@\(handle)")
                            .font(LokipsFont.sans(15))
                            .foregroundStyle(.lokipsMuted)
                            .lineLimit(1)
                    }
                    // Context snippet: the PARSED prose, never the raw content
                    // — a media reply's embedded upload URL used to print as
                    // text here (client 2026-08-16, issue 9). Attachments
                    // collapse to compact markers.
                    Text(ancestorSnippet(from: content))
                        .font(LokipsFont.sans(15))
                        .foregroundStyle(.lokipsInk)
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.bottom, 12)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 16)
            .padding(.top, 12)
            .background(alignment: .topLeading) {
                // Thread rail: from just under the avatar to the row's bottom
                // edge, centered on the avatar (x = 16 + 20).
                Rectangle()
                    .fill(Color.lokipsBorder)
                    .frame(width: 2)
                    .padding(.leading, 35)
                    .padding(.top, 12 + 40 + 4)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    /// One-line-style context text for an ancestor row: the parsed prose with
    /// any attachments reduced to compact markers instead of raw URLs/fences.
    private func ancestorSnippet(from content: String) -> String {
        let parsed = ReplyContent.parse(content)
        var parts: [String] = []
        let prose = parsed.text.trimmingCharacters(in: .whitespacesAndNewlines)
        if !prose.isEmpty { parts.append(prose) }
        if !parsed.images.isEmpty { parts.append("📷 Photo") }
        if !parsed.videos.isEmpty { parts.append("🎬 Video") }
        if !parsed.codeSnippets.isEmpty { parts.append("💻 Code") }
        // Unparseable/plain content round-trips unchanged (parse is tolerant).
        return parts.isEmpty ? content : parts.joined(separator: "  ")
    }

    // MARK: - Replies (one level, X.com model)

    @ViewBuilder
    private func repliesSection(_ p: Post) -> some View {
        if isLoadingReplies && replies.isEmpty {
            ProgressView().tint(.lokipsBlue).padding(20).frame(maxWidth: .infinity)
        } else if let repliesError, replies.isEmpty {
            FeedErrorView(message: repliesError, onRetry: { Task { await loadReplies() } })
                .padding(16)
        } else if replies.isEmpty {
            EmptyStateView(
                systemImage: "bubble.left",
                title: "Be the first to reply.",
                message: nil
            )
        } else {
            ForEach(replies) { reply in
                replyRow(reply, post: p, isFocused: false)
            }
            if hasMoreReplies {
                loadMoreRepliesRow
            }
        }
    }

    private var loadMoreRepliesRow: some View {
        HStack {
            Spacer()
            if isLoadingMoreReplies {
                ProgressView().tint(.lokipsBlue)
            } else {
                Button {
                    Task { await loadMoreReplies() }
                } label: {
                    Text("Load more replies")
                        .font(LokipsFont.sans(14, .semibold))
                        .foregroundStyle(.lokipsInk)
                        .padding(.horizontal, 20)
                        .padding(.vertical, 9)
                        .background(Color.lokipsHover)
                        .clipShape(Capsule())
                }
                .buttonStyle(.plain)
            }
            Spacer()
        }
        .padding(.vertical, 12)
    }

    private func replyRow(_ reply: Reply, post: Post, isFocused: Bool) -> some View {
        ReplyRowView(
            reply: reply,
            isPending: pendingReplyIds.contains(reply.id),
            isFailed: failedReplyIds.contains(reply.id),
            isAuthor: reply.userId == post.userId,
            canDelete: currentUserId != nil &&
                (currentUserId == reply.userId || currentUserId == post.userId),
            isFocused: isFocused,
            onOpenProfile: { handle in path.append(FeedTabView.Route.profile(handle)) },
            onOpenHashtag: { tag in path.append(FeedTabView.Route.hashtag(tag)) },
            onLike: { toggleReplyLike(reply.id) },
            onRepost: { toggleReplyRepost(reply.id) },
            onSave: { toggleReplySave(reply.id) },
            onDelete: { deleteReply(reply.id) },
            onSubmitNested: { content in submitReply(content: content, parentReplyId: reply.id) },
            onOpenThread: isFocused ? nil : {
                path.append(ReplyThreadRoute(postId: postId, replyId: reply.id))
            }
        )
    }

    // MARK: - Loading

    private func loadAll() async {
        loadError = nil
        notFound = false
        if store.post(for: postId) == nil {
            do {
                let p = try await postService.fetch(postId)
                fallbackPost = p
                store.cache([p])
            } catch let err as APIError {
                if case .notFound = err {
                    notFound = true
                } else {
                    loadError = err.errorDescription ?? "Failed to load post."
                }
                return
            } catch {
                loadError = "Failed to load post."
                return
            }
        }
        startHeroVideoIfNeeded()
        await loadThread()
        await loadReplies()
    }

    /// Full-post view only: fetch the post's thread (best-effort — a failure
    /// just renders no thread, and the endpoint returns `[]` for a non-thread
    /// post). Members are cached so tapping a segment opens instantly.
    private func loadThread() async {
        guard focusReplyId == nil else {
            threadPosts = []
            return
        }
        let fetched = (try? await postService.thread(of: postId)) ?? []
        threadPosts = fetched
        if !fetched.isEmpty { store.cache(fetched) }
    }

    private func startHeroVideoIfNeeded() {
        // Only the full-post view mounts `postHeader` (and therefore the only
        // PostMediaGallery that hosts this controller). In the reply-as-post
        // view Android never even constructs the player, so nothing plays;
        // without this guard AVPlayer would happily emit the post's audio at
        // full volume, looping, with no visible surface and no mute toggle.
        guard focusReplyId == nil else { heroVideoController.release(); return }
        guard let p = visiblePost, p.mediaType == .video,
              let first = p.media.first, let url = URL(string: first) else { return }
        heroVideoController.setActive(url: url)
    }

    private func loadReplies() async {
        isLoadingReplies = true
        repliesError = nil
        // Reply-as-post view: fetch the focused reply itself so deep links work
        // even when it's nested levels below anything previously loaded.
        if let focusReplyId {
            if let focused = try? await replyService.fetch(focusReplyId) {
                focusedReply = focused
                // Walk up the parent chain so the reply-as-post view can show
                // the conversation that led here (X parity). Depth is small; a
                // broken link just shortens the context.
                var chain: [Reply] = []
                var cursor = focused.parentReplyId
                var hops = 0
                while let parentId = cursor, hops < 20 {
                    hops += 1
                    guard let parent = try? await replyService.fetch(parentId) else { break }
                    chain.insert(parent, at: 0)
                    cursor = parent.parentReplyId
                }
                ancestors = chain
            }
        } else {
            focusedReply = nil
            ancestors = []
        }
        do {
            let (items, nextCursor) = try await replyService.replies(for: postId, parent: focusReplyId)
            replies = items
            repliesCursor = nextCursor
            hasMoreReplies = nextCursor != nil
            isLoadingReplies = false
        } catch let err as APIError {
            isLoadingReplies = false
            repliesError = err.errorDescription ?? "Failed to load replies."
        } catch {
            isLoadingReplies = false
            repliesError = "Failed to load replies."
        }
    }

    private func loadMoreReplies() async {
        guard !isLoadingMoreReplies, hasMoreReplies, let cursor = repliesCursor else { return }
        isLoadingMoreReplies = true
        defer { isLoadingMoreReplies = false }
        do {
            let (items, nextCursor) = try await replyService.replies(for: postId, parent: focusReplyId, cursor: cursor)
            replies += items
            repliesCursor = nextCursor
            hasMoreReplies = nextCursor != nil
        } catch {
            // best-effort
        }
    }

    // MARK: - Submit

    /// Post a reply. `parentReplyId` threads it under another reply. A reply
    /// belongs in the visible list only when it targets this screen's container
    /// (`focusReplyId` / nil); replying to some other reply instead bumps that
    /// reply's own count on its row.
    private func submitReply(content: String, parentReplyId: String?) {
        let trimmed = content.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        let me = authStore.user
        let tempId = "temp-\(Int(Date().timeIntervalSince1970 * 1000))"
        let optimistic = Reply(
            id: tempId,
            postId: postId,
            parentReplyId: parentReplyId,
            userId: me?.id ?? "",
            authorName: me?.name ?? "You",
            authorHandle: me?.username ?? "you",
            authorAvatar: me?.avatar,
            content: trimmed,
            mentionedUsers: [],
            isHidden: false,
            hiddenBy: nil,
            timestamp: "",
            createdAt: Int64(Date().timeIntervalSince1970 * 1000),
            likes: 0,
            reposts: 0
        )
        let belongsHere = parentReplyId == focusReplyId
        if belongsHere {
            replies.append(optimistic)
            pendingReplyIds.insert(tempId)
        } else if let parentReplyId {
            // Nested reply: bump its parent's count instead of appearing in the
            // wrong list.
            bumpRepliesCount(parentReplyId, by: 1)
        }
        // Replying INSIDE a reply-as-post view: the hero's own counter moves.
        if belongsHere, let parentReplyId {
            bumpRepliesCount(parentReplyId, by: 1)
        }
        // The POST counts every reply at any depth — move it immediately
        // (optimistic), and roll back on failure.
        store.adjustComments(postId, by: 1)
        isSubmitting = true
        Task {
            do {
                let created = try await replyService.create(
                    forPost: postId,
                    .init(content: trimmed, parentReplyId: parentReplyId)
                )
                replies = replies.map { $0.id == tempId ? created : $0 }
                pendingReplyIds.remove(tempId)
                isSubmitting = false
                await Analytics.shared.track(.replyCreated, [
                    "post_id": .string(postId),
                    "parent_id": .string(parentReplyId ?? postId),
                    "is_reply_to_reply": .bool(parentReplyId != nil),
                ])
            } catch {
                pendingReplyIds.remove(tempId)
                failedReplyIds.insert(tempId)
                isSubmitting = false
                // Roll back the optimistic count bumps.
                if let parentReplyId {
                    bumpRepliesCount(parentReplyId, by: -1)
                }
                store.adjustComments(postId, by: -1)
            }
        }
    }

    // MARK: - Reply mutations (optimistic, server-backed)

    /// A reply shows up in THREE places on this screen: the listed `replies`,
    /// the `focusedReply` hero when a reply is opened as a post, and the
    /// `ancestors` strip above it. Every toggle goes through here so tapping
    /// like on the hero or an ancestor works too.
    private func findReply(_ id: String) -> Reply? {
        replies.first(where: { $0.id == id })
            ?? (focusedReply?.id == id ? focusedReply : nil)
            ?? ancestors.first(where: { $0.id == id })
    }

    /// Apply `transform` to that reply wherever it appears on screen.
    private func updateReply(_ id: String, _ transform: (inout Reply) -> Void) {
        if let i = replies.firstIndex(where: { $0.id == id }) {
            transform(&replies[i])
        }
        if focusedReply?.id == id, var focused = focusedReply {
            transform(&focused)
            focusedReply = focused
        }
        if let i = ancestors.firstIndex(where: { $0.id == id }) {
            transform(&ancestors[i])
        }
    }

    private func restoreReply(_ original: Reply) {
        updateReply(original.id) { $0 = original }
    }

    private func bumpRepliesCount(_ id: String, by delta: Int) {
        updateReply(id) { $0.repliesCount = max(0, $0.repliesCount + delta) }
    }

    private func toggleReplyLike(_ id: String) {
        guard !id.hasPrefix("temp-"), let current = findReply(id) else { return }
        updateReply(id) {
            $0.isLiked = !current.isLiked
            $0.likes = max(0, current.likes + (current.isLiked ? -1 : 1))
        }
        Task {
            do {
                let isLiked = try await replyService.toggleLike(id)
                updateReply(id) { $0.isLiked = isLiked }
            } catch {
                restoreReply(current)
            }
        }
    }

    /// Repost a reply — backend-backed (`POST /replies/:id/repost`), optimistic.
    private func toggleReplyRepost(_ id: String) {
        guard !id.hasPrefix("temp-"), let current = findReply(id) else { return }
        updateReply(id) {
            $0.isReposted = !current.isReposted
            $0.reposts = max(0, current.reposts + (current.isReposted ? -1 : 1))
        }
        Task {
            do {
                let isReposted = try await replyService.toggleRepost(id)
                updateReply(id) { $0.isReposted = isReposted }
            } catch {
                restoreReply(current)
            }
        }
    }

    /// Save a reply — backend-backed (`POST /replies/:id/save`, single toggle).
    private func toggleReplySave(_ id: String) {
        guard !id.hasPrefix("temp-"), let current = findReply(id) else { return }
        updateReply(id) {
            $0.isSaved = !current.isSaved
            $0.saves = max(0, current.saves + (current.isSaved ? -1 : 1))
        }
        Task {
            do {
                let isSaved = try await replyService.toggleSave(id)
                updateReply(id) { $0.isSaved = isSaved }
            } catch {
                restoreReply(current)
            }
        }
    }

    private func deleteReply(_ id: String) {
        let before = replies
        replies.removeAll { $0.id == id }
        guard !id.hasPrefix("temp-") else { return }
        Task {
            do {
                try await replyService.delete(id)
            } catch {
                replies = before
            }
        }
    }

    // MARK: - Bottom composer

    private var canReply: Bool {
        (!replyText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || bottomDraft.hasAny)
            && !bottomDraft.uploading && !isSubmitting
    }

    private func replyComposer(_ p: Post) -> some View {
        // In a focused thread the bottom composer replies to the focused reply.
        let replyToHandle = focusReplyId != nil
            ? (focusedReply?.authorHandle ?? p.authorHandle)
            : p.authorHandle

        return VStack(alignment: .leading, spacing: 0) {
            Divider().overlay(Color.lokipsBorder)
            HStack(alignment: .top, spacing: 12) {
                UserAvatar(name: authStore.user?.name ?? "?", imageURL: authStore.user?.avatar, size: 40)
                VStack(alignment: .leading, spacing: 8) {
                    TextField("Reply to @\(replyToHandle)", text: $replyText, axis: .vertical)
                        .lineLimit(1...4)
                        .font(LokipsFont.sans(14))
                        .foregroundStyle(.lokipsInk)

                    ReplyDraftPreviews(draft: $bottomDraft)

                    HStack {
                        ReplyAttachToolbar(draft: $bottomDraft, onEmoji: { replyText += $0 })
                        Spacer()
                        Button {
                            submitReply(
                                content: bottomDraft.buildContent(text: replyText),
                                parentReplyId: focusReplyId
                            )
                            replyText = ""
                            bottomDraft.clear()
                        } label: {
                            Text("Reply")
                                .font(LokipsFont.sans(14, .bold))
                                .foregroundStyle(.white)
                                .padding(.horizontal, 18)
                                .padding(.vertical, 8)
                                .background(canReply ? Color.lokipsBlue : Color.lokipsBlueDisabled)
                                .clipShape(Capsule())
                        }
                        .buttonStyle(.plain)
                        .disabled(!canReply)
                    }
                    .padding(.bottom, 10)
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 8)
        }
        .background(Color.lokipsSurface)
    }
}

// MARK: - Reply hero (reply-as-post view)

/// A REPLY RENDERED AS A POST — the hero of the reply-as-post view (X model).
/// Same anatomy as the post header: large avatar, name/handle, body, timestamp,
/// an engagement row and an action bar — because a reply IS a post.
private struct ReplyHeroView: View {
    let reply: Reply
    var onOpenProfile: (String) -> Void
    var onOpenHashtag: (String) -> Void
    var onLike: () -> Void
    var onRepost: () -> Void
    var onSave: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 12) {
                Button { onOpenProfile(reply.authorHandle) } label: {
                    UserAvatar(name: reply.authorName, imageURL: reply.authorAvatar, size: 48)
                }
                .buttonStyle(.plain)
                VStack(alignment: .leading, spacing: 0) {
                    HStack(spacing: 4) {
                        Text(reply.authorName)
                            .font(LokipsFont.sans(16, .bold))
                            .foregroundStyle(.lokipsInk)
                            .lineLimit(1)
                            .onTapGesture { onOpenProfile(reply.authorHandle) }
                        if let tier = reply.authorSubscriptionTier {
                            SubscriptionBadge(tier: tier, size: 14)
                        }
                    }
                    Text("@\(reply.authorHandle)")
                        .font(LokipsFont.sans(14))
                        .foregroundStyle(.lokipsMuted)
                        .lineLimit(1)
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 16)

            // Rich rendering (ReplyContent.parse) — a media reply's embedded
            // upload URL renders as the image/video/code block itself, exactly
            // like reply rows. Rendering `reply.content` raw here showed the
            // storage URL as text (client 2026-08-16, issue 9).
            ReplyRichContentView(
                content: reply.content,
                onOpenHashtag: onOpenHashtag,
                onOpenProfile: onOpenProfile,
                fontSize: 16
            )
            .padding(.horizontal, 16)
            .padding(.top, 12)

            Text(RelativeTime.absolute(fromUnixMs: reply.createdAt))
                .font(LokipsFont.sans(13))
                .foregroundStyle(.lokipsMuted)
                .padding(.horizontal, 16)
                .padding(.top, 12)

            Divider().overlay(Color.lokipsBorder).padding(.top, 12)
            HStack(spacing: 20) {
                heroStat(reply.reposts == 1 ? "Repost" : "Reposts", reply.reposts)
                heroStat(reply.likes == 1 ? "Like" : "Likes", reply.likes)
                heroStat(reply.repliesCount == 1 ? "Reply" : "Replies", reply.repliesCount)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            Divider().overlay(Color.lokipsBorder)

            // Identical atoms, order and sizing to PostActionsBar — reply,
            // repost, like, share, save, each WITH its count (the reply bar
            // used to be three bare icons with no numbers).
            HStack(spacing: 0) {
                heroAction(icon: "bubble.left", label: "Reply", count: reply.repliesCount, tint: .lokipsMuted) {}
                Spacer(minLength: 0)
                heroAction(
                    icon: "arrow.2.squarepath",
                    label: "Repost",
                    count: reply.reposts,
                    tint: reply.isReposted ? .lokipsSuccess : .lokipsMuted,
                    action: onRepost
                )
                Spacer(minLength: 0)
                heroAction(
                    icon: reply.isLiked ? "heart.fill" : "heart",
                    label: "Like",
                    count: reply.likes,
                    tint: reply.isLiked ? .lokipsLike : .lokipsMuted,
                    action: onLike
                )
                Spacer(minLength: 0)
                // Share the canonical thread URL, not the raw content (which
                // for a media reply is a storage URL — issue 9).
                ShareLink(
                    item: ShareLinks.replyThread(postId: reply.postId, replyId: reply.id),
                    subject: Text("Reply by @\(reply.authorHandle) on Lokips")
                ) {
                    heroLabel(icon: "square.and.arrow.up", count: nil, tint: .lokipsMuted)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Share")
                Spacer(minLength: 0)
                heroAction(
                    icon: reply.isSaved ? "bookmark.fill" : "bookmark",
                    label: "Save",
                    count: nil,
                    tint: reply.isSaved ? .lokipsBlue : .lokipsMuted,
                    action: onSave
                )
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            Divider().overlay(Color.lokipsBorder)
        }
        .padding(.top, 12)
    }

    private func heroStat(_ label: String, _ value: Int) -> some View {
        HStack(spacing: 4) {
            Text(CompactNumber.format(value)).font(LokipsFont.sans(14, .bold)).foregroundStyle(.lokipsInk)
            Text(label).font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
        }
    }

    private func heroAction(
        icon: String,
        label: String,
        count: Int?,
        tint: Color,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            heroLabel(icon: icon, count: count, tint: tint)
        }
        .buttonStyle(.plain)
        // The explicit label replaces the merged child text, so the count comes
        // back as the element's value ("Like, 12").
        .accessibilityLabel(label)
        .accessibilityValue(count.map { CompactNumber.format($0) } ?? "")
    }

    private func heroLabel(icon: String, count: Int?, tint: Color) -> some View {
        HStack(spacing: 4) {
            Image(systemName: icon).font(.system(size: 18)).foregroundStyle(tint)
            if let count {
                Text(CompactNumber.format(count)).font(LokipsFont.sans(13)).foregroundStyle(tint)
            }
        }
        .padding(.vertical, 8)
        .padding(.horizontal, 6)
        .contentShape(Rectangle())
    }
}

// MARK: - Reply row

/// One flat, single-level reply row (pure X.com model — no nesting rails).
/// Going deeper into the conversation = tapping the row, which opens this
/// reply as its own post. Full first-class action bar: reply · repost · like ·
/// share · save · (delete).
private struct ReplyRowView: View {
    let reply: Reply
    let isPending: Bool
    let isFailed: Bool
    let isAuthor: Bool
    let canDelete: Bool
    /// True when this reply IS the one opened as a post (header row).
    let isFocused: Bool
    var onOpenProfile: (String) -> Void
    var onOpenHashtag: (String) -> Void
    var onLike: () -> Void
    var onRepost: () -> Void
    var onSave: () -> Void
    var onDelete: () -> Void
    /// Receives the FULL content (prose + fenced code + media URLs, web format).
    var onSubmitNested: (String) -> Void
    /// Opens this reply as its own thread (X.com behaviour); nil = disabled.
    var onOpenThread: (() -> Void)?

    @State private var showReplyBox = false
    @State private var nestedText = ""
    @State private var nestedDraft = ReplyDraft()

    /// Any reply can be replied to at any depth — every reply is an
    /// independent post (X.com threading).
    private var canReplyHere: Bool { !isPending && !isFailed }
    private var canOpenThread: Bool { onOpenThread != nil && !isPending && !isFailed && !isFocused }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top, spacing: 12) {
                UserAvatar(name: reply.authorName, imageURL: reply.authorAvatar, size: 36)
                VStack(alignment: .leading, spacing: 4) {
                    headerLine
                    ReplyRichContentView(
                        content: reply.content,
                        onOpenHashtag: onOpenHashtag,
                        onOpenProfile: onOpenProfile
                    )
                    actionBar
                    // No "View N replies" link: the whole row already opens
                    // this reply as its own post, and its reply count sits in
                    // the action row above (client 2026-08-10).
                    if showReplyBox {
                        nestedReplyBox
                    }
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .contentShape(Rectangle())
            .onTapGesture {
                if canOpenThread { onOpenThread?() }
            }
            Divider().overlay(Color.lokipsBorder).padding(.leading, 16)
        }
    }

    private var headerLine: some View {
        HStack(spacing: 4) {
            Text(reply.authorName)
                .font(LokipsFont.sans(14, .semibold))
                .foregroundStyle(.lokipsInk)
                .lineLimit(1)
            if let tier = reply.authorSubscriptionTier {
                SubscriptionBadge(tier: tier, size: 12)
            }
            if isAuthor {
                Text("Author")
                    .font(LokipsFont.sans(10, .semibold))
                    .foregroundStyle(.lokipsMuted)
                    .padding(.horizontal, 6)
                    .background(Color.lokipsHover)
                    .clipShape(RoundedRectangle(cornerRadius: 4))
            }
            Text("@\(reply.authorHandle)")
                .font(LokipsFont.sans(12))
                .foregroundStyle(.lokipsMuted)
                .lineLimit(1)
            Text("·").foregroundStyle(.lokipsMuted)
            Text(RelativeTime.short(fromUnixMs: reply.createdAt))
                .font(LokipsFont.sans(12))
                .foregroundStyle(.lokipsMuted)
            if isPending {
                Text("· sending…").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            }
            if isFailed {
                Text("· failed").font(LokipsFont.sans(12)).foregroundStyle(.lokipsError)
            }
        }
    }

    /// Mirrors the post's own PostActionsBar (web UniversalPostActions):
    /// comment · repost · like · share · save · (delete). Compact icons + counts.
    private var actionBar: some View {
        HStack(spacing: 0) {
            // Comment — this reply's OWN direct-reply count (a reply is a full
            // post); toggles the inline composer.
            replyAction(
                icon: "bubble.left",
                label: "Reply",
                count: reply.repliesCount,
                tint: .lokipsMuted,
                enabled: canReplyHere
            ) { showReplyBox.toggle() }
            Spacer(minLength: 0)
            // Repost — backend-backed (POST /replies/:id/repost).
            replyAction(
                icon: "arrow.2.squarepath",
                label: "Repost",
                count: reply.reposts,
                tint: reply.isReposted ? .lokipsSuccess : .lokipsMuted,
                enabled: !isPending,
                action: onRepost
            )
            Spacer(minLength: 0)
            // Like — backend-backed (POST /replies/:id/like).
            replyAction(
                icon: reply.isLiked ? "heart.fill" : "heart",
                label: "Like",
                count: reply.likes,
                tint: reply.isLiked ? .lokipsLike : .lokipsMuted,
                enabled: !isPending,
                action: onLike
            )
            Spacer(minLength: 0)
            // Share — native share sheet with the canonical thread URL
            // (ShareLinks; the old hash-route link dumped recipients on the
            // generic social feed).
            ShareLink(
                item: ShareLinks.replyThread(postId: reply.postId, replyId: reply.id),
                subject: Text("Reply by @\(reply.authorHandle) on Lokips")
            ) {
                Image(systemName: "square.and.arrow.up")
                    .font(.system(size: 14))
                    .foregroundStyle(.lokipsMuted)
                    .padding(4)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Share")
            Spacer(minLength: 0)
            // Save / bookmark — backend-backed (POST /replies/:id/save).
            replyAction(
                icon: reply.isSaved ? "bookmark.fill" : "bookmark",
                label: "Save",
                count: nil,
                tint: reply.isSaved ? .lokipsBlue : .lokipsMuted,
                enabled: !isPending,
                action: onSave
            )
            // Delete — reply owner or post author only.
            if canDelete && !isPending {
                Spacer(minLength: 0)
                replyAction(icon: "trash", label: "Delete", count: nil, tint: .lokipsMuted, action: onDelete)
            }
        }
        .padding(.top, 6)
        .padding(.trailing, 8)
    }

    private func replyAction(
        icon: String,
        label: String,
        count: Int?,
        tint: Color,
        enabled: Bool = true,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            HStack(spacing: 4) {
                Image(systemName: icon).font(.system(size: 14)).foregroundStyle(tint)
                if let count {
                    Text(CompactNumber.format(count)).font(LokipsFont.sans(12)).foregroundStyle(tint)
                }
            }
            .padding(4)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
        .accessibilityLabel(label)
        .accessibilityValue(count.map { CompactNumber.format($0) } ?? "")
    }

    private var nestedReplyBox: some View {
        VStack(alignment: .leading, spacing: 8) {
            TextField("Reply to \(reply.authorName)…", text: $nestedText, axis: .vertical)
                .lineLimit(1...4)
                .font(LokipsFont.sans(14))
                .foregroundStyle(.lokipsInk)
                .padding(10)
                .background(Color.lokipsHover)
                .clipShape(RoundedRectangle(cornerRadius: 10))

            ReplyDraftPreviews(draft: $nestedDraft)

            HStack {
                ReplyAttachToolbar(draft: $nestedDraft, onEmoji: { nestedText += $0 })
                Spacer()
                HStack(spacing: 8) {
                    Button {
                        nestedDraft.clear()
                        nestedText = ""
                        showReplyBox = false
                    } label: {
                        Text("Cancel")
                            .font(LokipsFont.sans(13, .medium))
                            .foregroundStyle(.lokipsMuted)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 6)
                    }
                    .buttonStyle(.plain)
                    Button {
                        onSubmitNested(nestedDraft.buildContent(text: nestedText))
                        nestedDraft.clear()
                        nestedText = ""
                        showReplyBox = false
                    } label: {
                        Text("Reply")
                            .font(LokipsFont.sans(13, .bold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 6)
                            .background(canSubmitNested ? Color.lokipsBlue : Color.lokipsBlueDisabled)
                            .clipShape(Capsule())
                    }
                    .buttonStyle(.plain)
                    .disabled(!canSubmitNested)
                }
            }
        }
        .padding(.top, 12)
    }

    private var canSubmitNested: Bool {
        (!nestedText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || nestedDraft.hasAny)
            && !nestedDraft.uploading
    }
}

// MARK: - Rich reply content

/// Renders a reply's content in the web's rich format: fenced code → monospace
/// blocks, image URLs → inline images, video URLs → tappable dark placeholders,
/// remaining prose → the usual hashtag/mention text. Unparseable content simply
/// renders as text (`ReplyContent.parse` is tolerant).
private struct ReplyRichContentView: View {
    let content: String
    var onOpenHashtag: (String) -> Void
    var onOpenProfile: (String) -> Void
    /// Prose size — 14 in reply rows, 16 when a reply is the hero.
    var fontSize: CGFloat = 14

    @Environment(\.openURL) private var openURL

    var body: some View {
        let parsed = ReplyContent.parse(content)
        if !parsed.hasAttachments {
            HashtagText(content: content, onHashtag: onOpenHashtag, onMention: onOpenProfile, fontSize: fontSize)
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)
                .fixedSize(horizontal: false, vertical: true)
        } else {
            VStack(alignment: .leading, spacing: 8) {
                if !parsed.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    HashtagText(content: parsed.text, onHashtag: onOpenHashtag, onMention: onOpenProfile, fontSize: fontSize)
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
                ForEach(Array(parsed.codeSnippets.enumerated()), id: \.offset) { _, snippet in
                    VStack(alignment: .leading, spacing: 4) {
                        if !snippet.language.isEmpty && snippet.language != "text" {
                            Text(snippet.language.uppercased())
                                .font(LokipsFont.sans(10, .semibold))
                                .foregroundStyle(.lokipsMuted)
                        }
                        ScrollView(.horizontal, showsIndicators: false) {
                            Text(snippet.code)
                                .font(.system(.caption, design: .monospaced))
                                .foregroundStyle(.lokipsInk)
                                .textSelection(.enabled)
                        }
                    }
                    .padding(10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.lokipsHover)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                }
                ForEach(parsed.images, id: \.self) { urlString in
                    CachedImage(url: URL(string: urlString)) { phase in
                        // `scaledToFit` = Android's ContentScale.FillWidth:
                        // scaled to the row width with its natural height, only
                        // CAPPED at 280 — not cropped to it.
                        switch phase {
                        case .success(let img): img.resizable().scaledToFit()
                        default: Color.lokipsHover
                        }
                    }
                    .frame(maxWidth: .infinity, maxHeight: 280)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                }
                ForEach(parsed.videos, id: \.self) { urlString in
                    Button {
                        if let url = URL(string: urlString) { openURL(url) }
                    } label: {
                        ZStack {
                            Color.black
                            Image(systemName: "play.fill")
                                .font(.system(size: 40))
                                .foregroundStyle(.white)
                        }
                        .aspectRatio(16 / 9, contentMode: .fit)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Play video")
                }
            }
        }
    }
}

// MARK: - Draft attachments (web-format — see Utilities/ReplyContent)

/// Per-composer attachment draft: one image, one video, any number of code
/// snippets. Encoded INTO the reply `content` via `ReplyContent.build`.
struct ReplyDraft {
    var imageURL: String?
    var videoURL: String?
    var uploading = false
    var error: String?
    var codeSnippets: [ReplyContent.CodeSnippet] = []

    var hasAny: Bool { imageURL != nil || videoURL != nil || !codeSnippets.isEmpty }

    /// Prose + fenced code + media URLs joined by blank lines — the web's exact format.
    func buildContent(text: String) -> String {
        ReplyContent.build(
            text: text,
            images: [imageURL].compactMap { $0 },
            videos: [videoURL].compactMap { $0 },
            codeSnippets: codeSnippets
        )
    }

    mutating func clear() {
        imageURL = nil
        videoURL = nil
        uploading = false
        error = nil
        codeSnippets = []
    }
}

/// Attach toolbar — image · video · code snippet · emoji. Images are resized
/// (≤2048px long edge, JPEG .85) before upload; videos get the 50 MB pre-check.
/// Internal (not file-private): PostCardView's XReplyModal-style sheet reuses
/// it, mirroring the web's shared ComposerToolbar.
struct ReplyAttachToolbar: View {
    @Binding var draft: ReplyDraft
    var onEmoji: (String) -> Void

    @State private var imageItem: PhotosPickerItem?
    @State private var videoItem: PhotosPickerItem?
    @State private var showCode = false
    @State private var codeLang = "swift"
    @State private var codeText = ""

    /// Keep in sync with the backend multipart fileSize cap.
    private let maxVideoBytes = 50 * 1024 * 1024

    var body: some View {
        HStack(spacing: 2) {
            PhotosPicker(selection: $imageItem, matching: .images, photoLibrary: .shared()) {
                toolbarIcon("photo", label: "Attach image", enabled: !draft.uploading)
            }
            .disabled(draft.uploading)
            PhotosPicker(selection: $videoItem, matching: .videos, photoLibrary: .shared()) {
                toolbarIcon("video", label: "Attach video", enabled: !draft.uploading)
            }
            .disabled(draft.uploading)
            Button { showCode = true } label: {
                toolbarIcon("chevron.left.forwardslash.chevron.right", label: "Insert code snippet")
            }
            .buttonStyle(.plain)
            Menu {
                ForEach(lokipsCommonEmojis, id: \.self) { e in
                    Button(e) { onEmoji(e) }
                }
            } label: {
                toolbarIcon("face.smiling", label: "Insert emoji")
            }
            if draft.uploading {
                ProgressView().tint(.lokipsBlue).scaleEffect(0.7).padding(.leading, 4)
            }
        }
        .onChange(of: imageItem) { _, item in
            Task { await uploadPickedImage(item) }
        }
        .onChange(of: videoItem) { _, item in
            Task { await uploadPickedVideo(item) }
        }
        .sheet(isPresented: $showCode) {
            CodeEditorSheet(language: $codeLang, code: $codeText) {
                draft.codeSnippets.append(.init(language: codeLang, code: codeText))
                codeText = ""
            }
        }
    }

    /// Tints by its OWN `enabled` flag, not by `draft.uploading` — only the two
    /// pickers are disabled during an upload, so greying the code/emoji icons
    /// too made them look dead while they still worked (Android parity).
    private func toolbarIcon(_ name: String, label: String, enabled: Bool = true) -> some View {
        Image(systemName: name)
            .font(.system(size: 16))
            .foregroundStyle(enabled ? Color.lokipsBlue : Color.lokipsMuted)
            .padding(6)
            .contentShape(Rectangle())
            .accessibilityLabel(label)
    }

    private func uploadPickedImage(_ item: PhotosPickerItem?) async {
        guard let item else { return }
        imageItem = nil
        draft.uploading = true
        draft.error = nil
        defer { draft.uploading = false }
        guard let data = try? await item.loadTransferable(type: Data.self),
              let image = UIImage(data: data) else {
            draft.error = "Couldn't read image"
            return
        }
        do {
            // Downscale ≤2048px long edge + JPEG 0.85 happens inside uploadImage.
            let resp = try await UploadService().uploadImage(image)
            draft.imageURL = resp.url
        } catch let err as APIError {
            draft.error = err.errorDescription ?? "Upload failed"
        } catch {
            draft.error = "Upload failed"
        }
    }

    private func uploadPickedVideo(_ item: PhotosPickerItem?) async {
        guard let item else { return }
        videoItem = nil
        draft.uploading = true
        draft.error = nil
        defer { draft.uploading = false }
        guard let data = try? await item.loadTransferable(type: Data.self) else {
            draft.error = "Couldn't read video"
            return
        }
        // Reject oversize videos up front instead of uploading for minutes only
        // to have the server truncate + reject them.
        guard data.count <= maxVideoBytes else {
            draft.error = "Video is too large (max \(maxVideoBytes / (1024 * 1024)) MB)."
            return
        }
        do {
            let resp = try await UploadService().upload(data: data, filename: "clip.mp4", mime: "video/mp4")
            draft.videoURL = resp.url
        } catch let err as APIError {
            draft.error = err.errorDescription ?? "Video upload failed."
        } catch {
            draft.error = "Video upload failed."
        }
    }
}

/// Draft previews — attached image/video thumbnails, code chips, upload error.
/// Internal (not file-private): shared with PostCardView's reply modal, like
/// the web's ComposerAttachments.
struct ReplyDraftPreviews: View {
    @Binding var draft: ReplyDraft

    var body: some View {
        if draft.imageURL != nil || draft.videoURL != nil || !draft.codeSnippets.isEmpty || draft.error != nil {
            VStack(alignment: .leading, spacing: 8) {
                if let imageURL = draft.imageURL {
                    ZStack(alignment: .topTrailing) {
                        CachedImage(url: URL(string: imageURL)) { phase in
                            switch phase {
                            case .success(let img): img.resizable().scaledToFill()
                            default: Color.lokipsHover
                            }
                        }
                        .frame(width: 96, height: 96)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                        removeBadge { draft.imageURL = nil }
                    }
                }
                if draft.videoURL != nil {
                    ZStack(alignment: .topTrailing) {
                        ZStack {
                            Color.black
                            Image(systemName: "play.fill")
                                .font(.system(size: 32))
                                .foregroundStyle(.white)
                                .accessibilityLabel("Attached video")
                        }
                        .frame(maxWidth: .infinity, minHeight: 72)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                        removeBadge { draft.videoURL = nil }
                    }
                }
                ForEach(Array(draft.codeSnippets.enumerated()), id: \.offset) { index, snippet in
                    HStack(spacing: 8) {
                        Image(systemName: "chevron.left.forwardslash.chevron.right")
                            .font(.system(size: 12))
                            .foregroundStyle(.lokipsMuted)
                        Text(snippet.language.isEmpty ? "code" : snippet.language)
                            .font(.system(.caption, design: .monospaced))
                            .foregroundStyle(.lokipsInk)
                        Button {
                            draft.codeSnippets.remove(at: index)
                        } label: {
                            Image(systemName: "xmark")
                                .font(.system(size: 11))
                                .foregroundStyle(.lokipsMuted)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Remove snippet")
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(Color.lokipsHover)
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                }
                if let error = draft.error {
                    Text(error).font(LokipsFont.sans(12)).foregroundStyle(.lokipsError)
                }
            }
        }
    }

    private func removeBadge(_ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: "xmark")
                .font(.system(size: 10, weight: .bold))
                .foregroundStyle(.white)
                .padding(4)
                .background(.black.opacity(0.6))
                .clipShape(Circle())
        }
        .buttonStyle(.plain)
        .padding(4)
        .accessibilityLabel("Remove")
    }
}
