import SwiftUI
#if canImport(UIKit)
import PhotosUI
#endif

struct ConversationView: View {
    let conversationId: String
    var otherUserName: String?
    @Binding var path: NavigationPath

    @Environment(\.authStore) private var authStore
    @Environment(\.inboxStore) private var inboxStore
    @Environment(\.dismiss) private var dismiss

    @State private var messages: [Message] = []
    @State private var isLoading = false
    @State private var hasInitialized = false
    @State private var error: APIError?

    @State private var otherId: String?
    @State private var otherName: String?
    @State private var otherHandle: String?
    @State private var otherAvatar: String?
    @State private var otherTier: SubscriptionTier?
    @State private var isBlocked = false
    @State private var isMuted = false
    @State private var isFollowing = false
    @State private var otherDeliveredAt: Int64 = 0

    @State private var olderCursor: String?
    @State private var hasOlder = false
    @State private var loadingOlder = false

    @State private var draft: String = ""
    @State private var isSending = false
    @State private var blockedNotice: String?
    @State private var replyingTo: Message?
    @State private var actionTarget: Message?
    @State private var pickerItem: PhotosPickerItem?
    @State private var attachedImage: UIImage?
    @State private var uploadedMediaURL: String?
    @State private var uploadingAttachment = false

    @State private var pollTask: Task<Void, Never>?

    private let service = MessageService()
    private let uploads = UploadService()
    private let blockService = BlockService()
    private let followService = FollowService()

    private var viewerId: String { authStore.user?.id ?? "" }

    var body: some View {
        VStack(spacing: 0) {
            messagesList
            Divider()
            replyChip
            composer
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .principal) { headerTitle }
            ToolbarItem(placement: .topBarTrailing) { overflowMenu }
        }
        .task { await openConversation() }
        .onDisappear { stopPolling() }
        .onChange(of: pickerItem) { _, newValue in
            Task { await loadAttachment(newValue) }
        }
        .confirmationDialog("", isPresented: actionSheetShown, presenting: actionTarget) { target in
            Button("Copy") {
                UIPasteboard.general.string = target.body
            }
            Button("Reply") {
                replyingTo = target
            }
            Button("Delete for me") {
                Task { await deleteMessage(target, scope: "me") }
            }
            if target.isMine(currentUserId: viewerId) {
                Button("Delete for everyone", role: .destructive) {
                    Task { await deleteMessage(target, scope: "everyone") }
                }
            }
            Button("Cancel", role: .cancel) {}
        }
    }

    private var actionSheetShown: Binding<Bool> {
        Binding(
            get: { actionTarget != nil },
            set: { if !$0 { actionTarget = nil } }
        )
    }

    private var headerTitle: some View {
        HStack(spacing: 8) {
            UserAvatar(name: otherName ?? otherUserName ?? "?", imageURL: otherAvatar, size: 34)
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 4) {
                    Text(otherName ?? otherUserName ?? "Conversation")
                        .font(LokipsFont.sans(16, .semibold))
                        .foregroundStyle(.lokipsInk)
                        .lineLimit(1)
                    if let otherTier {
                        SubscriptionBadge(tier: otherTier, size: 14)
                    }
                }
                if let handle = otherHandle {
                    Text("@\(handle)")
                        .font(LokipsFont.sans(12))
                        .foregroundStyle(.lokipsMuted)
                        .lineLimit(1)
                }
            }
        }
        .contentShape(Rectangle())
        .onTapGesture { openProfile() }
    }

    private var overflowMenu: some View {
        Menu {
            Button {
                openProfile()
            } label: {
                Label("View profile", systemImage: "person.circle")
            }
            Button {
                Task { await toggleFollow() }
            } label: {
                Label(isFollowing ? "Unfollow" : "Follow", systemImage: "person.badge.plus")
            }
            Button {
                Task { await toggleMute() }
            } label: {
                Label(isMuted ? "Unmute" : "Mute", systemImage: "bell.slash")
            }
            Button(role: .destructive) {
                Task { await toggleBlock() }
            } label: {
                Label(isBlocked ? "Unblock" : "Block", systemImage: "nosign")
            }
        } label: {
            Image(systemName: "ellipsis")
                .foregroundStyle(.lokipsInk)
        }
    }

    private func openProfile() {
        guard let handle = otherHandle else { return }
        path.append(InboxView.Route.profile(handle))
    }

    private func shouldShowDate(message: Message, previous: Message?) -> Bool {
        guard let previous else { return true }
        let a = Date(timeIntervalSince1970: TimeInterval(message.createdAt) / 1000)
        let b = Date(timeIntervalSince1970: TimeInterval(previous.createdAt) / 1000)
        return !Calendar.current.isDate(a, inSameDayAs: b)
    }

    private func dateSeparator(_ ts: Int64) -> some View {
        let date = Date(timeIntervalSince1970: TimeInterval(ts) / 1000)
        let label: String = {
            if Calendar.current.isDateInToday(date) { return "Today" }
            if Calendar.current.isDateInYesterday(date) { return "Yesterday" }
            let f = DateFormatter(); f.dateFormat = "MMM d, yyyy"; return f.string(from: date)
        }()
        return Text(label)
            .font(LokipsFont.sans(12, .semibold)).foregroundStyle(.lokipsMuted)
            .padding(.horizontal, 12).padding(.vertical, 4)
            .background(Color.lokipsHover).clipShape(Capsule())
            .padding(.vertical, 6)
    }

    private var loadOlderButton: some View {
        Button {
            Task { await loadOlder() }
        } label: {
            HStack(spacing: 6) {
                if loadingOlder {
                    ProgressView().scaleEffect(0.7)
                }
                Text("Load older messages")
                    .font(LokipsFont.sans(13, .semibold))
                    .foregroundStyle(.lokipsMuted)
            }
            .padding(.horizontal, 18).padding(.vertical, 6)
            .background(Color.lokipsHover)
            .clipShape(Capsule())
        }
        .buttonStyle(.plain)
        .disabled(loadingOlder)
        .padding(.vertical, 8)
    }

    private var messagesList: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(spacing: 6) {
                    if isLoading && messages.isEmpty {
                        ProgressView().padding(40)
                    } else if messages.isEmpty {
                        VStack(spacing: 8) {
                            Text("✉️").font(.system(size: 40))
                            Text("Start a conversation with \(otherName ?? otherUserName ?? "them")")
                                .font(LokipsFont.sans(16, .semibold))
                                .foregroundStyle(.lokipsInk)
                            Text("Messages are private between you two.")
                                .font(LokipsFont.sans(14))
                                .foregroundStyle(.lokipsMuted)
                        }
                        .padding(.horizontal, 20)
                        .padding(.vertical, 60)
                    } else {
                        if hasOlder {
                            loadOlderButton
                        }
                        ForEach(Array(messages.enumerated()), id: \.element.id) { index, message in
                            let previous = index > 0 ? messages[index - 1] : nil
                            if shouldShowDate(message: message, previous: previous) {
                                dateSeparator(message.createdAt)
                            }
                            MessageBubbleView(
                                message: message,
                                previous: previous,
                                viewerId: viewerId,
                                otherName: otherName ?? otherUserName,
                                otherDeliveredAt: otherDeliveredAt,
                                quotedFor: { id in messages.first { $0.id == id } },
                                onReply: { replyingTo = $0 },
                                onLongPress: { actionTarget = $0 }
                            )
                            .id(message.id)
                        }
                        Color.clear.frame(height: 1).id("bottom-anchor")
                    }
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
            }
            .onChange(of: messages.count) { _, _ in
                withAnimation(.easeOut(duration: 0.2)) {
                    proxy.scrollTo("bottom-anchor", anchor: .bottom)
                }
            }
        }
    }

    @ViewBuilder
    private var replyChip: some View {
        if let target = replyingTo {
            HStack(alignment: .center, spacing: 8) {
                Image(systemName: "arrowshape.turn.up.left.fill")
                    .foregroundStyle(.lokipsBlue)
                VStack(alignment: .leading, spacing: 0) {
                    Text("Replying to \(target.isMine(currentUserId: viewerId) ? "yourself" : (otherName ?? otherUserName ?? "them"))")
                        .font(LokipsFont.sans(12, .semibold))
                    Text(target.preview)
                        .font(.system(size: 12))
                        .foregroundStyle(.lokipsMuted)
                        .lineLimit(1)
                }
                Spacer()
                Button { replyingTo = nil } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(.lokipsMuted)
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 16).padding(.vertical, 8)
            .background(.thinMaterial)
        }
    }

    private var messagingBlocked: Bool { isBlocked || blockedNotice != nil }

    private static let blockedSendCopy = "You can no longer message this account"

    private var composer: some View {
        VStack(spacing: 6) {
            if messagingBlocked {
                HStack(spacing: 6) {
                    Image(systemName: "nosign")
                        .font(.system(size: 12, weight: .semibold))
                    Text(blockedNotice ?? Self.blockedSendCopy)
                        .font(LokipsFont.sans(13, .semibold))
                        .multilineTextAlignment(.center)
                }
                .foregroundStyle(.lokipsMuted)
                .frame(maxWidth: .infinity)
                .padding(.horizontal, 16)
                .padding(.top, 10)
            }
            if let image = attachedImage {
                HStack {
                    ZStack(alignment: .topTrailing) {
                        Image(uiImage: image)
                            .resizable().scaledToFill()
                            .frame(width: 64, height: 64)
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                        Button {
                            attachedImage = nil
                            uploadedMediaURL = nil
                        } label: {
                            Image(systemName: "xmark.circle.fill")
                                .foregroundStyle(.black.opacity(0.7))
                                .background(Color.white.clipShape(Circle()))
                        }
                        .padding(2)
                    }
                    if uploadingAttachment {
                        ProgressView().padding(.leading, 8)
                    }
                    Spacer()
                }
                .padding(.horizontal, 12)
            }

            HStack(spacing: 8) {
                PhotosPicker(selection: $pickerItem, matching: .images, photoLibrary: .shared()) {
                    Image(systemName: "photo")
                        .font(.system(size: 18))
                        .foregroundStyle(.lokipsBlue)
                        .frame(width: 36, height: 36)
                }
                .disabled(messagingBlocked)

                TextField("Message", text: $draft, axis: .vertical)
                    .lineLimit(1...4)
                    .font(LokipsFont.sans(15))
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(Color.lokipsHover)
                    .clipShape(RoundedRectangle(cornerRadius: 20))
                    .disabled(messagingBlocked)

                Button { Task { await send() } } label: {
                    Image(systemName: "paperplane.fill")
                        .font(LokipsFont.sans(16))
                        .foregroundStyle(.white)
                        .frame(width: 36, height: 36)
                        .background(canSend && !messagingBlocked ? Color.lokipsBlue : Color.lokipsBorder)
                        .clipShape(Circle())
                }
                .disabled(!canSend || isSending || messagingBlocked)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .opacity(messagingBlocked ? 0.5 : 1)
        }
        .background(.thinMaterial)
    }

    private var canSend: Bool {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        return !text.isEmpty || uploadedMediaURL != nil
    }

    private func openConversation() async {
        guard !hasInitialized else { return }
        hasInitialized = true
        if let other = inboxStore.conversations.first(where: { $0.id == conversationId })?
            .other(currentUserId: viewerId) {
            applyOther(other)
        }
        await load(initial: true)
        inboxStore.optimisticallyMarkRead(conversationId)
        try? await service.markRead(conversationId)
        await refreshRelationship()
        pollTask = Task {
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 6_000_000_000)
                if Task.isCancelled { return }
                await load()
            }
        }
    }

    private func stopPolling() {
        pollTask?.cancel()
        pollTask = nil
    }

    private func applyOther(_ other: UserStub) {
        otherId = other.id
        otherName = other.name
        otherHandle = other.username
        otherAvatar = other.avatar
        otherTier = other.subscriptionTier
        isFollowing = authStore.user?.followingList.contains(other.id) ?? false
    }

    private func refreshRelationship() async {
        guard let otherId else { return }
        if let blocked = try? await blockService.blockedUsers() {
            isBlocked = blocked.contains { $0.id == otherId }
            AccountBlockStore.replaceBlocked(blocked.map(BlockedAccount.init))
        }
        if let muted = try? await blockService.mutedUsers() {
            isMuted = muted.contains { $0.id == otherId }
            AccountBlockStore.replaceMuted(muted.map(BlockedAccount.init))
        }
    }

    private func load(initial: Bool = false) async {
        if initial { isLoading = messages.isEmpty }
        defer { if initial { isLoading = false } }
        do {
            let page = try await service.thread(in: conversationId, limit: 50)
            if let other = page.participants.first(where: { $0.id != viewerId }) {
                applyOther(other)
                otherDeliveredAt = max(otherDeliveredAt, other.lastDeliveredAt ?? 0)
            }
            var byId = Dictionary(uniqueKeysWithValues: messages.map { ($0.id, $0) })
            for m in page.messages { byId[m.id] = m }
            messages = byId.values.sorted { $0.createdAt < $1.createdAt }
            if initial {
                olderCursor = page.nextCursor
                hasOlder = page.nextCursor != nil
            }
            error = nil
        } catch let err as APIError {
            error = err
        } catch {
        }
    }

    private func loadOlder() async {
        guard let cursor = olderCursor, !loadingOlder else { return }
        loadingOlder = true
        defer { loadingOlder = false }
        do {
            let page = try await service.thread(in: conversationId, cursor: cursor, limit: 50)
            var byId: [String: Message] = [:]
            for m in page.messages { byId[m.id] = m }
            for m in messages { byId[m.id] = m }
            messages = byId.values.sorted { $0.createdAt < $1.createdAt }
            olderCursor = page.nextCursor
            hasOlder = page.nextCursor != nil
        } catch {
        }
    }

    private func deleteMessage(_ message: Message, scope: String) async {
        actionTarget = nil
        do {
            try await service.deleteMessage(conversationId: conversationId, messageId: message.id, scope: scope)
            if scope == "everyone" {
                if let idx = messages.firstIndex(where: { $0.id == message.id }) {
                    messages[idx].body = ""
                    messages[idx].mediaUrl = nil
                    messages[idx].document = nil
                    messages[idx].deletedForEveryone = true
                }
            } else {
                messages.removeAll { $0.id == message.id }
            }
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't delete this message.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {
            ToastCenter.shared.show("Couldn't delete this message.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func toggleBlock() async {
        guard let otherId else { return }
        let handle = otherHandle.map { "@\($0)" } ?? "user"
        let blocking = !isBlocked
        do {
            let nowBlocked: Bool
            if isBlocked {
                nowBlocked = try await blockService.unblock(otherId)
            } else {
                nowBlocked = try await blockService.block(otherId)
            }
            isBlocked = nowBlocked
            if nowBlocked {
                AccountBlockStore.block(BlockedAccount(
                    id: otherId,
                    name: otherName ?? "",
                    username: otherHandle ?? "",
                    avatar: otherAvatar
                ))
            } else {
                AccountBlockStore.unblock(otherId)
            }
            await inboxStore.refresh()
            if nowBlocked {
                blockedNotice = Self.blockedSendCopy
                ToastCenter.shared.show("Blocked \(handle)")
                dismiss()
            } else {
                blockedNotice = nil
                ToastCenter.shared.show("Unblocked \(handle)")
            }
        } catch {
            ToastCenter.shared.show(
                "Couldn't \(blocking ? "block" : "unblock") \(handle) — try again.",
                systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func toggleMute() async {
        guard let otherId else { return }
        do {
            let nowMuted: Bool
            if isMuted {
                nowMuted = try await blockService.unmute(otherId)
            } else {
                nowMuted = try await blockService.mute(otherId)
            }
            isMuted = nowMuted
            if nowMuted {
                AccountBlockStore.mute(BlockedAccount(
                    id: otherId,
                    name: otherName ?? "",
                    username: otherHandle ?? "",
                    avatar: otherAvatar
                ))
            } else {
                AccountBlockStore.unmute(otherId)
            }
            ToastCenter.shared.show(nowMuted ? "Muted" : "Unmuted")
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't update mute",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {
            ToastCenter.shared.show("Couldn't update mute",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func toggleFollow() async {
        guard let otherId else { return }
        let next = !isFollowing
        isFollowing = next
        do {
            let result = next
                ? try await followService.follow(otherId)
                : try await followService.unfollow(otherId)
            isFollowing = result.isFollowing
            authStore.setFollowing(userId: otherId, following: result.isFollowing,
                                   requested: result.pending, followers: result.followers)
            if result.pending {
                ToastCenter.shared.show("Requested to follow \(otherHandle.map { "@\($0)" } ?? "them")",
                                        systemImage: "person.badge.clock")
            }
        } catch let err as APIError {
            isFollowing = !next
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't update follow",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {
            isFollowing = !next
            ToastCenter.shared.show("Couldn't update follow",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func send() async {
        guard canSend, !isSending, !messagingBlocked else { return }
        isSending = true
        defer { isSending = false }

        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        let payload = SendMessagePayload(
            body: text,
            mediaUrl: uploadedMediaURL,
            replyTo: replyingTo?.id
        )

        let tempId = "tmp-\(UUID().uuidString)"
        let optimistic = Message(
            id: tempId,
            conversationId: conversationId,
            senderId: viewerId,
            body: text,
            mediaUrl: uploadedMediaURL,
            document: nil,
            replyTo: replyingTo?.id,
            createdAt: Int64(Date().timeIntervalSince1970 * 1000),
            readAt: nil
        )
        messages.append(optimistic)
        draft = ""
        attachedImage = nil
        uploadedMediaURL = nil
        replyingTo = nil

        do {
            let real = try await service.send(in: conversationId, payload)
            if let idx = messages.firstIndex(where: { $0.id == tempId }) {
                messages[idx] = real
            }
            await inboxStore.refresh()
        } catch let err as APIError {
            if let idx = messages.firstIndex(where: { $0.id == tempId }) {
                messages[idx].sendFailed = true
            }
            if case .forbidden(let message, let code) = err, code == "Blocked" {
                blockedNotice = message.isEmpty ? Self.blockedSendCopy : message
            } else {
                ToastCenter.shared.show(err.errorDescription ?? "Send failed",
                                        systemImage: "exclamationmark.triangle.fill", tint: .red)
            }
        } catch {
            if let idx = messages.firstIndex(where: { $0.id == tempId }) {
                messages[idx].sendFailed = true
            }
            ToastCenter.shared.show("Send failed", systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func loadAttachment(_ item: PhotosPickerItem?) async {
        guard let item else { return }
        guard let data = try? await item.loadTransferable(type: Data.self),
              let image = UIImage(data: data) else { return }
        attachedImage = image
        uploadingAttachment = true
        defer { uploadingAttachment = false }
        do {
            let response = try await uploads.uploadImage(image)
            uploadedMediaURL = response.url
        } catch {
            ToastCenter.shared.show("Couldn't upload image", systemImage: "exclamationmark.triangle.fill", tint: .red)
            attachedImage = nil
        }
    }
}

private struct MessageBubbleView: View {
    let message: Message
    let previous: Message?
    let viewerId: String
    let otherName: String?
    let otherDeliveredAt: Int64
    let quotedFor: (String) -> Message?
    let onReply: (Message) -> Void
    let onLongPress: (Message) -> Void
    /// §3: tapping a share card opens the original post. Optional so existing
    /// call sites that don't route anywhere stay valid.
    var onOpenPost: ((String) -> Void)? = nil

    @State private var dragX: CGFloat = 0
    private let swipeTrigger: CGFloat = 40

    var body: some View {
        let isMine = message.isMine(currentUserId: viewerId)
        let isStreakStart = previous?.senderId != message.senderId

        HStack(alignment: .bottom, spacing: 6) {
            if !isMine {
                if isStreakStart {
                    UserAvatar(name: otherName ?? "?", imageURL: nil, size: 28)
                } else {
                    Color.clear.frame(width: 28, height: 28)
                }
            } else {
                Spacer(minLength: 32)
            }

            bubbleContent(isMine: isMine)
                .frame(maxWidth: 280, alignment: isMine ? .trailing : .leading)
                .offset(x: dragX)
                .gesture(swipeToReply)
                .onLongPressGesture { onLongPress(message) }

            if !isMine { Spacer(minLength: 32) }
        }
        .frame(maxWidth: .infinity, alignment: isMine ? .trailing : .leading)
    }

    private var swipeToReply: some Gesture {
        DragGesture(minimumDistance: 15)
            .onChanged { value in
                guard abs(value.translation.width) > abs(value.translation.height) else { return }
                dragX = min(max(value.translation.width, -90), 90)
            }
            .onEnded { _ in
                if abs(dragX) >= swipeTrigger { onReply(message) }
                withAnimation(.easeOut(duration: 0.15)) { dragX = 0 }
            }
    }

    /// §3: "Card height = media height. No extra caption block." The card is
    /// only the photo or video — the post's own text is deliberately not shown,
    /// and the sender's note is a separate bubble above. Overlays match the Send
    /// screen: handle pill lower-right, type badge upper-right.
    @ViewBuilder
    private var sharedPostCard: some View {
        if let post = message.sharedPost {
            ZStack {
                Color.black
                CachedImage(url: post.firstMediaURL) { phase in
                    switch phase {
                    // Fit, never fill — the media rule applies here too.
                    case .success(let img): img.resizable().scaledToFit()
                    default: Color.lokipsHover
                    }
                }
                // Play button only on video, per the spec.
                if post.isVideo {
                    Image(systemName: "play.fill")
                        .font(.system(size: 26))
                        .foregroundStyle(.white)
                        .shadow(radius: 4)
                }
            }
            .frame(width: 240, height: 260)
            .clipShape(RoundedRectangle(cornerRadius: 16))
            .overlay(alignment: .topTrailing) {
                Image(systemName: post.isVideo ? "video.fill" : "photo.fill")
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 24, height: 24)
                    .background(.black.opacity(0.6))
                    .clipShape(Circle())
                    .padding(6)
            }
            .overlay(alignment: .bottomTrailing) {
                if let author = post.author {
                    HStack(spacing: 4) {
                        CachedImage(url: author.avatar.flatMap(URL.init(string:))) { phase in
                            switch phase {
                            case .success(let img): img.resizable().scaledToFill()
                            default: Color.lokipsHover
                            }
                        }
                        .frame(width: 16, height: 16)
                        .clipShape(Circle())
                        Text("@\(author.username)")
                            .font(LokipsFont.sans(11, .semibold))
                            .foregroundStyle(.white)
                    }
                    .padding(.horizontal, 7)
                    .padding(.vertical, 3)
                    .background(.black.opacity(0.55))
                    .clipShape(Capsule())
                    .padding(6)
                }
            }
            .contentShape(Rectangle())
            // §3: "Tap card opens the original post."
            .onTapGesture { onOpenPost?(post.id) }
        } else {
            // `sharedPostId` set but no post: it was deleted after sharing.
            // Distinguishable from "never shared", which is why the id stays.
            Text("This post is no longer available")
                .font(LokipsFont.sans(13))
                .foregroundStyle(.lokipsMuted)
                .padding(12)
                .frame(width: 240)
                .background(Color.lokipsHover)
                .clipShape(RoundedRectangle(cornerRadius: 16))
        }
    }

    @ViewBuilder
    private func bubbleContent(isMine: Bool) -> some View {
        VStack(alignment: isMine ? .trailing : .leading, spacing: 4) {
            if let replyId = message.replyTo, let quoted = quotedFor(replyId) {
                quotedReplyChip(quoted)
            }

            // §3 inbox share card. Sits ABOVE any note, because the spec renders
            // the sender's note as a normal bubble above the card rather than as
            // a caption attached to it — `bubbleContent` emits the body last.
            if !message.deletedForEveryone, message.sharedPostId != nil {
                sharedPostCard
            }

            if !message.deletedForEveryone, let mediaUrl = message.mediaUrl, let url = URL(string: mediaUrl) {
                CachedImage(url: url) { phase in
                    switch phase {
                    case .empty: Color.lokipsHover
                    case .success(let img): img.resizable().scaledToFit()
                    case .failure: Color.lokipsHover
                    @unknown default: Color.lokipsHover
                    }
                }
                .frame(maxWidth: 240, maxHeight: 260)
                .clipShape(RoundedRectangle(cornerRadius: 16))
            }

            if let doc = message.document {
                HStack(spacing: 8) {
                    Image(systemName: "doc.fill").foregroundStyle(.lokipsBlue)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(doc.name).font(LokipsFont.sans(13, .semibold)).lineLimit(1)
                        Text(formatBytes(doc.size)).font(.system(size: 11)).foregroundStyle(.lokipsMuted)
                    }
                }
                .padding(10)
                .background(isMine ? Color.lokipsBlue.opacity(0.12) : Color.lokipsHover)
                .clipShape(RoundedRectangle(cornerRadius: 12))
            }

            if message.deletedForEveryone {
                VStack(alignment: .trailing, spacing: 2) {
                    Text("This message was deleted")
                        .font(LokipsFont.sans(14))
                        .italic()
                        .foregroundStyle(.lokipsMuted)
                    Text(Self.bubbleTime(message.createdAt))
                        .font(.system(size: 11))
                        .foregroundStyle(.lokipsMuted)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(Color.lokipsHover)
                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            } else if !message.body.isEmpty {
                VStack(alignment: .trailing, spacing: 2) {
                    Text(message.body)
                        .font(LokipsFont.sans(15))
                        .foregroundStyle(isMine ? Color.white : Color.lokipsInk)
                        .multilineTextAlignment(.leading)
                    metaRow(isMine: isMine)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(isMine ? Color.lokipsBlue : Color.lokipsHover)
                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            } else {
                metaRow(isMine: isMine)
            }
        }
    }

    @ViewBuilder
    private func metaRow(isMine: Bool) -> some View {
        let onBubble = isMine ? Color.white.opacity(0.85) : Color.lokipsMuted
        HStack(spacing: 3) {
            Text(Self.bubbleTime(message.createdAt))
                .font(.system(size: 11))
                .foregroundStyle(onBubble)
            if isMine {
                if message.sendFailed {
                    Text("!")
                        .font(.system(size: 12, weight: .bold))
                        .foregroundStyle(.lokipsError)
                    Text("Failed")
                        .font(.system(size: 11, weight: .semibold))
                        .foregroundStyle(.lokipsError)
                } else {
                    let isPending = message.id.hasPrefix("tmp-")
                    if message.readAt != nil {
                        doubleCheck.foregroundStyle(Color(hex: 0x7FFFEF))
                    } else if !isPending && message.createdAt <= otherDeliveredAt {
                        doubleCheck.foregroundStyle(onBubble)
                    } else {
                        Image(systemName: "checkmark")
                            .font(.system(size: 10, weight: .bold))
                            .foregroundStyle(onBubble)
                    }
                }
            }
        }
    }

    private var doubleCheck: some View {
        ZStack(alignment: .leading) {
            Image(systemName: "checkmark")
                .font(.system(size: 10, weight: .bold))
            Image(systemName: "checkmark")
                .font(.system(size: 10, weight: .bold))
                .offset(x: 4)
        }
        .padding(.trailing, 4)
    }

    private func quotedReplyChip(_ quoted: Message) -> some View {
        HStack(spacing: 6) {
            Rectangle().fill(Color.lokipsBlue).frame(width: 2)
            VStack(alignment: .leading, spacing: 1) {
                Text(quoted.senderId == viewerId ? "You" : (otherName ?? "Them"))
                    .font(LokipsFont.sans(11, .semibold))
                    .foregroundStyle(.lokipsMuted)
                Text(quoted.preview)
                    .font(.system(size: 12))
                    .foregroundStyle(.lokipsMuted)
                    .lineLimit(2)
            }
        }
        .padding(.leading, 6)
        .padding(.vertical, 2)
    }

    private static func bubbleTime(_ epochMs: Int64) -> String {
        let f = DateFormatter()
        f.dateFormat = "h:mm a"
        return f.string(from: Date(timeIntervalSince1970: TimeInterval(epochMs) / 1000))
    }

    private func formatBytes(_ b: Int) -> String {
        let f = ByteCountFormatter()
        f.allowedUnits = [.useKB, .useMB]
        f.countStyle = .file
        return f.string(fromByteCount: Int64(b))
    }
}
