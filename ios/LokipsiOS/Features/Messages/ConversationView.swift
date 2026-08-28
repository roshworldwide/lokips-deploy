import SwiftUI
#if canImport(UIKit)
import PhotosUI
#endif

/// Thread view + composer. Bubbles right for own / left for other. Long-press
/// a bubble for the Copy / Reply / Delete action sheet; drag a bubble sideways
/// (~40 pt) to reply to that exact message; tap photo icon to attach.
///
/// Polling: we re-fetch the message list every 6 s while the view is open,
/// in addition to one immediate load on appear. Lets us see incoming
/// messages within ~6 s without push delivery. Polls never flip the loading
/// spinner — only the very first load does.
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

    // Header / relationship — seeded from the inbox cache, then overwritten by
    // the thread response's `participants` on every load (the authoritative
    // source; a brand-new chat has no inbox row yet).
    @State private var otherId: String?
    @State private var otherName: String?
    @State private var otherHandle: String?
    @State private var otherAvatar: String?
    @State private var otherTier: SubscriptionTier?
    @State private var isBlocked = false
    @State private var isMuted = false
    @State private var isFollowing = false
    /// The other participant's delivery watermark (epoch ms): my messages with
    /// createdAt <= this show the second (delivered) tick. Monotone — a stale
    /// poll can never demote "delivered" back to "sent".
    @State private var otherDeliveredAt: Int64 = 0

    // Pagination ("Load older messages").
    @State private var olderCursor: String?
    @State private var hasOlder = false
    @State private var loadingOlder = false

    @State private var draft: String = ""
    @State private var isSending = false
    /// Non-nil once the server rejected a send with 403 "Blocked" (they
    /// blocked me — only discoverable on send). Holds the server's human copy;
    /// shown as a persistent notice in the composer with sending disabled.
    /// The same notice also shows whenever `isBlocked` (I blocked them —
    /// known on open / after a menu block).
    @State private var blockedNotice: String?
    @State private var replyingTo: Message?
    /// Message whose long-press action sheet is open (nil = closed).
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

    // MARK: - Top bar

    /// Avatar + name (+ @handle) — tappable to open the profile. The name is
    /// seeded from the inbox cache / the pushed route so a brand-new chat never
    /// shows a placeholder, then confirmed by the thread's `participants`.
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

    /// View profile / Follow / Mute / Block — mirrors the Android overflow menu.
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

    // MARK: - Messages list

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

    // MARK: - Reply chip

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

    // MARK: - Composer

    /// Messaging is severed by a block in either direction: I blocked them
    /// (`isBlocked`) or a send bounced with the server's "Blocked" 403
    /// (`blockedNotice`). Matches the backend's `isBlockedEitherWay` rule.
    private var messagingBlocked: Bool { isBlocked || blockedNotice != nil }

    /// Server copy for a blocked thread (messages.routes.ts 403 "Blocked") —
    /// fallback when we know the state without having seen the 403 body.
    private static let blockedSendCopy = "You can no longer message this account"

    private var composer: some View {
        VStack(spacing: 6) {
            if messagingBlocked {
                // Persistent notice — a block ends the thread. Not a toast:
                // it stays until the block is lifted (Android/web parity).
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

    // MARK: - Loading

    private func openConversation() async {
        guard !hasInitialized else { return }
        hasInitialized = true
        // Seed the header from the inbox cache so it paints instantly. This is
        // empty for a brand-new chat — load() then fills it from the response's
        // `participants`, which is the authoritative source.
        if let other = inboxStore.conversations.first(where: { $0.id == conversationId })?
            .other(currentUserId: viewerId) {
            applyOther(other)
        }
        await load(initial: true)
        // Mark read locally + server.
        inboxStore.optimisticallyMarkRead(conversationId)
        try? await service.markRead(conversationId)
        await refreshRelationship()
        // Poll every 6 s for inbound while the view is on screen.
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

    /// Adopt a participant as "the other person" for the header + menu.
    private func applyOther(_ other: UserStub) {
        otherId = other.id
        otherName = other.name
        otherHandle = other.username
        otherAvatar = other.avatar
        otherTier = other.subscriptionTier
        isFollowing = authStore.user?.followingList.contains(other.id) ?? false
    }

    /// Block/mute state for the menu labels — the lists are small and cached
    /// server-side. Also refreshes the local AccountBlockStore mirrors.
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
        // Only show the spinner on the first load. The 6 s poll must not flip
        // isLoading, or an empty/new thread flashes the loading state each cycle.
        if initial { isLoading = messages.isEmpty }
        defer { if initial { isLoading = false } }
        do {
            // No cursor = newest page; the initial load captures the older-cursor
            // for pagination.
            let page = try await service.thread(in: conversationId, limit: 50)
            // The thread response names its participants — resolve the header
            // from it on EVERY load so a brand-new chat titles correctly right
            // away, and advance the delivery watermark (monotone).
            if let other = page.participants.first(where: { $0.id != viewerId }) {
                applyOther(other)
                otherDeliveredAt = max(otherDeliveredAt, other.lastDeliveredAt ?? 0)
            }
            // Merge by id; keep ascending order.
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
            // best-effort
        }
    }

    /// Fetch the next older page (cursor-based) and prepend it.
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
            // best-effort
        }
    }

    // MARK: - Delete

    /// Delete a message. `scope` is "me" (hide locally) or "everyone"
    /// (tombstone for both sides — sender only).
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

    // MARK: - Overflow-menu actions (block / mute / follow)

    /// Block or unblock the other participant. A fresh block ends the thread —
    /// pop back to the inbox.
    private func toggleBlock() async {
        guard let otherId else { return }
        let handle = otherHandle.map { "@\($0)" } ?? "user"
        let blocking = !isBlocked  // direction of this attempt
        do {
            // Server first — `isBlocked` and AccountBlockStore only change
            // after the server confirms, so a failed call can never leave a
            // blocked state (or list entry) the server didn't record.
            let nowBlocked: Bool
            if isBlocked {
                nowBlocked = try await blockService.unblock(otherId)
            } else {
                nowBlocked = try await blockService.block(otherId)
            }
            isBlocked = nowBlocked
            // Mirror server truth locally (web keeps the same lists on-device).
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
                // A fresh block severs the thread — composer notice (in case
                // this view is ever re-entered) + pop back to the inbox, same
                // as Android ("Blocked $handle" toast, then leave the screen).
                blockedNotice = Self.blockedSendCopy
                ToastCenter.shared.show("Blocked \(handle)")
                dismiss()
            } else {
                blockedNotice = nil
                ToastCenter.shared.show("Unblocked \(handle)")
            }
        } catch {
            // Never fail silently: the server rejected the change, and no
            // local state was touched above, so the UI still shows the truth.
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
        isFollowing = next  // optimistic
        do {
            let confirmed: Bool
            if next {
                confirmed = try await followService.follow(otherId)
            } else {
                confirmed = try await followService.unfollow(otherId)
            }
            isFollowing = confirmed
            await authStore.refreshMe(silently: true)
        } catch let err as APIError {
            isFollowing = !next  // rollback
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't update follow",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {
            isFollowing = !next
            ToastCenter.shared.show("Couldn't update follow",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    // MARK: - Sending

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

        // Optimistic append.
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
            // Bump this thread in the inbox — a refresh re-sorts server-side.
            await inboxStore.refresh()
        } catch let err as APIError {
            // Keep the bubble, marked failed — red "!" instead of ticks
            // (e.g. the recipient blocked me). WhatsApp-style, no rollback.
            if let idx = messages.firstIndex(where: { $0.id == tempId }) {
                messages[idx].sendFailed = true
            }
            if case .forbidden(let message, let code) = err, code == "Blocked" {
                // A block (either direction) severed this thread. Persist the
                // server's copy in the composer and disable sending — a
                // transient toast alone isn't enough (Android/web parity).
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

    // MARK: - Attachment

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

// MARK: - Message bubble

/// One message bubble. Right-aligned + tinted for own; left-aligned with
/// avatar for other (avatar only shown on first message of a streak from the
/// same sender). Owns its swipe-to-reply drag state.
private struct MessageBubbleView: View {
    let message: Message
    let previous: Message?
    let viewerId: String
    let otherName: String?
    let otherDeliveredAt: Int64
    let quotedFor: (String) -> Message?
    let onReply: (Message) -> Void
    let onLongPress: (Message) -> Void

    /// Sideways travel of the bubble while dragging. WhatsApp-style: release
    /// past ~40 pt to set this message as the composer's reply target.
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

    /// Horizontal drag → reply to this exact message. minimumDistance keeps
    /// vertical list scrolling responsive; travel is clamped like Android
    /// (±90) so the bubble never flies off.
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

    @ViewBuilder
    private func bubbleContent(isMine: Bool) -> some View {
        VStack(alignment: isMine ? .trailing : .leading, spacing: 4) {
            if let replyId = message.replyTo, let quoted = quotedFor(replyId) {
                quotedReplyChip(quoted)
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
                // "Delete for everyone" tombstone — both sides see this.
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
                // WhatsApp-style bubble: body text with the meta row (sent time
                // + status ticks for my messages) tucked into the lower-right.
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
                // Media/document-only message — meta row sits under the content.
                metaRow(isMine: isMine)
            }
        }
    }

    /// Sent time ("h:mm AM/PM") plus, for the viewer's own messages,
    /// WhatsApp-style status ticks: one grey = sent, two grey = delivered
    /// (the recipient's app has fetched it), two tinted = read.
    @ViewBuilder
    private func metaRow(isMine: Bool) -> some View {
        let onBubble = isMine ? Color.white.opacity(0.85) : Color.lokipsMuted
        HStack(spacing: 3) {
            Text(Self.bubbleTime(message.createdAt))
                .font(.system(size: 11))
                .foregroundStyle(onBubble)
            if isMine {
                if message.sendFailed {
                    // Delivery failed (e.g. blocked): red "!" instead of ticks.
                    Text("!")
                        .font(.system(size: 12, weight: .bold))
                        .foregroundStyle(.lokipsError)
                    Text("Failed")
                        .font(.system(size: 11, weight: .semibold))
                        .foregroundStyle(.lokipsError)
                } else {
                    let isPending = message.id.hasPrefix("tmp-")
                    if message.readAt != nil {
                        // Read tick tint mirrors Android (0x7FFFEF) — lokipsBlue
                        // would vanish against the blue bubble.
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

    /// Two overlapping checkmarks (SF Symbols has no double-check glyph).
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

    /// "3:42 PM" in the device's timezone.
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
