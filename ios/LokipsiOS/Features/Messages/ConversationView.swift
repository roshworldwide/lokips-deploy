import QuickLook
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
    @Environment(\.scenePhase) private var scenePhase

    @State private var messages: [Message] = []
    @State private var isLoading = false
    @State private var hasInitialized = false
    /// The first page (and its older-messages cursor) has arrived.
    @State private var loadedFirstPage = false
    /// `messages` came from `ThreadPrefetch`; the first load replaces them.
    @State private var seededFromPrefetch = false
    @State private var error: APIError?

    @State private var otherId: String?
    @State private var otherName: String?
    @State private var otherHandle: String?
    @State private var otherAvatar: String?
    @State private var otherTier: SubscriptionTier?
    @State private var otherVerified = false
    @State private var isBlocked = false
    @State private var isMuted = false
    @State private var isFollowing = false
    @State private var otherDeliveredAt: Int64 = 0

    @State private var olderCursor: String?
    /// The message that was first on screen when an older page was asked for:
    /// the list goes back to it once the page is in, so loading older
    /// messages adds them above instead of moving what was being read.
    @State private var keepInView: String?
    /// The user has dragged the list themselves, so stop pinning it to the
    /// bottom — they are reading history and must not be yanked back down.
    @State private var userMovedList = false
    @State private var hasOlder = false
    @State private var loadingOlder = false

    @State private var draft: String = ""
    @State private var isSending = false
    @State private var blockedNotice: String?
    /// The server refused a send for who the other person is (C4).
    @State private var messageBlock: MessageBlock?
    @State private var replyingTo: Message?
    @State private var actionTarget: Message?
    @State private var pickerItem: PhotosPickerItem?
    @State private var attachedImage: UIImage?
    @State private var uploadedMediaURL: String?
    @State private var uploadingAttachment = false
    /// A chat photo opened full screen (Blank 67 B8).
    @State private var viewerItem: ImageViewerItem?

    // MARK: Composer v2 (behind `messages_composer_v2`)

    @Environment(\.messageUploadQueue) private var uploadQueue
    @State private var recorder = VoiceRecorder()
    @State private var plusSheetShown = false
    @State private var cameraShown = false
    @State private var photoPickerShown = false
    @State private var videoPickerShown = false
    @State private var pickedItems: [PhotosPickerItem] = []
    @State private var pendingAttachments: [PendingAttachment] = []
    @State private var attachmentPreviewShown = false
    @State private var pollComposerShown = false
    @State private var fileImporterShown = false
    @State private var quickLookURL: URL?
    /// The line shown over the bar for a couple of seconds (A7, A3).
    @State private var composerHint: String?
    @State private var micDeniedShown = false
    @State private var endPollTarget: Message?

    // A drop mention card (A2.3): opening the drop, and resharing it.
    @Environment(\.dropsSession) private var dropsSession
    @State private var dropRoute: DropViewerRoute?
    @State private var reshareTarget: ReshareTarget?

    // The long-press overlay (A2), behind `messages_actions_v2`.
    @State private var actionsFor: MessageActionsTarget?
    @State private var reactionTasks: [String: Task<Void, Never>] = [:]

    // MARK: Message requests and typing (A3, A7)

    /// The request flags as the thread last said; until the first page, the
    /// inbox row's.
    @State private var threadPendingRequest: Bool?
    @State private var threadIncomingRequest: Bool?
    @State private var answeringRequest = false
    @State private var declineConfirmShown = false
    /// What the other person is doing right now, from the thread's `activity`.
    @State private var otherActivity: ChatActivity.State?
    @State private var activityReporter: ChatActivityReporter?

    private let service = MessageService()
    private let composerService = MessageComposerService()
    private let reactionsService = ReactionsService()
    private let uploads = UploadService()
    private let blockService = BlockService()
    private let followService = FollowService()

    private var viewerId: String { authStore.user?.id ?? "" }

    /// "To {first name}" and the pending-request hint use the first name.
    private var otherFirstName: String {
        let full = otherName ?? otherUserName ?? "them"
        return full.split(separator: " ").first.map(String.init) ?? full
    }

    private var composerV2: Bool { MessagesFeatureFlags.composerV2 }

    private var inboxRow: Conversation? {
        inboxStore.conversations.first(where: { $0.id == conversationId })
    }

    /// Until a message request is accepted, only text can be sent (A3): true
    /// while the other person has neither accepted, replied nor followed
    /// back. The server enforces it too.
    private var isPendingRequest: Bool {
        threadPendingRequest ?? inboxRow?.pendingRequest ?? false
    }

    /// Someone sent the viewer a request: Accept / Decline replace the bar.
    private var isIncomingRequest: Bool {
        threadIncomingRequest ?? inboxRow?.incomingRequest ?? false
    }

    /// Typing and recording are shared only once both people are talking —
    /// not while either side of a request is unanswered.
    private var sharesActivity: Bool { !isPendingRequest && !isIncomingRequest && !messagingBlocked }

    /// What the chat actually draws: the loaded messages, plus anything still
    /// uploading (its bubble is on screen the moment it is created) and
    /// anything the queue has had confirmed since the last fetch.
    private var visibleMessages: [Message] {
        guard composerV2 else { return messages }
        var byId = Dictionary(messages.map { ($0.id, $0) }, uniquingKeysWith: { _, b in b })
        for message in uploadQueue.confirmed(for: conversationId) { byId[message.id] = message }
        for item in uploadQueue.outgoing(for: conversationId) {
            let message = item.optimisticMessage
            byId[message.id] = message
        }
        return byId.values.sorted { $0.createdAt < $1.createdAt }
    }

    /// The thread's voice messages in order, so one finishing plays the next
    /// unplayed one.
    private var voiceMessages: [Message] {
        visibleMessages.filter { $0.kind == .voice && $0.voice != nil }
    }

    var body: some View {
        VStack(spacing: 0) {
            messagesList
            Divider()
            replyChip
            composerHintLine
            composer
        }
        .navigationBarTitleDisplayMode(.inline)
        // The overlay is hosted here, on the root, so its blur covers the
        // header and the message bar too (B2).
        .overlayPreferenceValue(SelectedBubbleKey.self) { anchor in
            if let target = actionsFor, let anchor,
               let message = visibleMessages.first(where: { $0.id == target.messageId }) {
                GeometryReader { proxy in
                    MessageActionsOverlay(
                        bubbleRect: proxy[anchor],
                        isMine: message.isMine(currentUserId: viewerId),
                        items: actionItems(for: message),
                        reactions: canReact(message) ? message.reactions : nil,
                        onReact: { emoji in react(to: message, emoji: emoji) },
                        onClose: { actionsFor = nil },
                        bubble: { liftedBubble(message) }
                    )
                }
                .ignoresSafeArea()
            }
        }
        .sensoryFeedback(.impact(weight: .medium), trigger: actionsFor)
        .modifier(ComposerV2Modifiers(
            isOn: composerV2,
            conversationId: conversationId,
            otherFirstName: otherFirstName,
            plusSheetShown: $plusSheetShown,
            cameraShown: $cameraShown,
            photoPickerShown: $photoPickerShown,
            videoPickerShown: $videoPickerShown,
            pickedItems: $pickedItems,
            pendingAttachments: $pendingAttachments,
            attachmentPreviewShown: $attachmentPreviewShown,
            pollComposerShown: $pollComposerShown,
            fileImporterShown: $fileImporterShown,
            quickLookURL: $quickLookURL,
            micDeniedShown: $micDeniedShown,
            onOption: { handleAttachmentOption($0) },
            onPicked: { await loadPickedItems($0) },
            onSendAttachments: { caption in
                let items = pendingAttachments
                pendingAttachments = []
                attachmentPreviewShown = false
                sendAttachments(items, caption: caption)
            },
            onCancelAttachments: { discardPendingAttachments() },
            // Straight from the camera — one item, never through
            // `pendingAttachments`, so nothing depends on a state write being
            // readable in the same call.
            onCameraCapture: { attachment, caption in
                sendAttachments([attachment], caption: caption)
            },
            onPoll: { draft in Task { await sendPoll(draft) } },
            onFile: { result in handlePickedFile(result) }
        ))
        .fullScreenCover(item: $dropRoute) { item in
            ViewerView(store: item.store, route: item.route,
                       onOpenProfile: { userId in
                           dropRoute = nil
                           openProfileById(userId)
                       },
                       onDropIn: { _ in },
                       startDropId: item.dropId,
                       singlePerson: true)
        }
        .fullScreenCover(item: $reshareTarget) { target in
            if let store = dropsSession.store {
                DropReshareComposer(store: store, dropId: target.id)
            }
        }
        .confirmationDialog(MessagesCopy.endPollConfirm, isPresented: endPollShown,
                            titleVisibility: .visible, presenting: endPollTarget) { target in
            Button(MessagesCopy.endPoll, role: .destructive) { Task { await endPoll(target) } }
            Button(MessagesCopy.cancel, role: .cancel) {}
        }
        .messageBlockAlert($messageBlock)
        // A photo, video, voice note or file the server refused the same way:
        // the queue has already dropped it, so only the alert is left to show.
        // `initial`: it may have been refused while this chat wasn't open.
        .onChange(of: uploadQueue.refusal?.id, initial: true) { _, _ in
            guard let refusal = uploadQueue.refusal, refusal.conversationId == conversationId else { return }
            uploadQueue.clearRefusal()
            showRefusal(refusal.error)
        }
        .toolbar {
            ToolbarItem(placement: .principal) { headerTitle }
            ToolbarItem(placement: .topBarTrailing) { overflowMenu }
        }
        // Restarted whenever the chat comes back on screen and whenever the
        // app comes back to the foreground (Blank 70) — see runConversation.
        .task(id: scenePhase == .active) { await runConversation(active: scenePhase == .active) }
        .onReceive(NotificationCenter.default.publisher(for: .lokipsMessagePushReceived)) { note in
            // A push for this chat arrived while the app is open: fetch it now
            // rather than at the next check.
            guard note.userInfo?["conversationId"] as? String == conversationId else { return }
            Task { if await load() { await markRead() } }
        }
        .onChange(of: pickerItem) { _, newValue in
            Task { await loadAttachment(newValue) }
        }
        // Voice keeps playing while the chat scrolls, and stops when it
        // closes (A7).
        .onDisappear {
            VoicePlayer.shared.stop()
            activityReporter?.stop()
        }
        .onChange(of: draft) { _, text in
            guard sharesActivity else { return }
            reporter.draftChanged(isEmpty: text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
        .onChange(of: recorder.isActive) { _, isRecording in
            guard sharesActivity else { return }
            reporter.recordingChanged(isRecording)
        }
        .onChange(of: sharesActivity) { _, shares in
            if !shares { activityReporter?.stop() }
        }
        .confirmationDialog(MessagesCopy.declineConfirm, isPresented: $declineConfirmShown, titleVisibility: .visible) {
            Button(MessagesCopy.decline, role: .destructive) { Task { await answerRequest(accept: false) } }
            Button(MessagesCopy.cancel, role: .cancel) {}
        } message: {
            Text(MessagesCopy.requestBody(firstName: otherFirstName))
        }
        .onAppear { VoicePlayer.shared.useAccount(viewerId) }
        // An interruption must never lose a recording: it becomes a locked,
        // paused draft.
        .onChange(of: scenePhase) { _, phase in
            if phase != .active { recorder.interrupt() }
        }
        .onChange(of: recorder.wasInterrupted) { _, interrupted in
            if interrupted { showHint(MessagesCopy.voiceInterrupted) }
        }
        .fullScreenCover(item: $viewerItem) { item in
            ImageViewer(url: item.url)
        }
        // Today's action sheet, unchanged, for anyone without the flag.
        .confirmationDialog("", isPresented: legacySheetShown, presenting: actionTarget) { target in
            Button("Copy") {
                // A share without a note has no words to copy: its post's link.
                if target.body.isEmpty, let postId = target.sharedPostId {
                    UIPasteboard.general.string = ShareLinks.post(postId).absoluteString
                } else {
                    UIPasteboard.general.string = target.body
                }
            }
            Button("Reply") {
                replyingTo = target
            }
            if composerV2, uploadQueue.item(forMessageId: target.id) != nil {
                Button(MessagesCopy.cancel, role: .destructive) {
                    uploadQueue.cancel(String(target.id.dropFirst(4)))
                }
            }
            if composerV2, target.kind == .poll, target.poll?.closed == false,
               target.isMine(currentUserId: viewerId) {
                Button(MessagesCopy.endPoll) { endPollTarget = target }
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

    private var legacySheetShown: Binding<Bool> {
        Binding(
            get: { actionTarget != nil && !MessagesFeatureFlags.actionsV2 },
            set: { if !$0 { actionTarget = nil } }
        )
    }

    private var endPollShown: Binding<Bool> {
        Binding(
            get: { endPollTarget != nil },
            set: { if !$0 { endPollTarget = nil } }
        )
    }

    /// The A14 lines that appear over the bar for two seconds.
    @ViewBuilder
    private var composerHintLine: some View {
        if let composerHint {
            Text(composerHint)
                .font(LokipsFont.sans(13))
                .foregroundStyle(.lokipsMuted)
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
                .padding(.horizontal, 16)
                .padding(.vertical, 6)
                .transition(.opacity)
                .accessibilityIdentifier("composer-hint")
        }
    }

    private func showHint(_ text: String) {
        withAnimation { composerHint = text }
        Task {
            try? await Task.sleep(for: .seconds(2))
            withAnimation { if composerHint == text { composerHint = nil } }
        }
    }

    private var headerTitle: some View {
        HStack(spacing: 8) {
            UserAvatar(name: otherName ?? otherUserName ?? "?", imageURL: otherAvatar, size: 34)
            VStack(alignment: .leading, spacing: 0) {
                NameWithBadges(
                    text: otherName ?? otherUserName ?? "Conversation",
                    isVerified: otherVerified,
                    plan: otherTier ?? .free,
                    nameFont: .lokips(16, .semibold)
                )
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

    /// A share card's tap, the same on the sender's and the receiver's side
    /// (Blank 67 B1 / S13): a clip opens the Clips player at THAT clip, playing,
    /// with the usual stream after it (the latch `NavigationPath.openClip`
    /// uses); anything else opens the post's page. This stack registers both
    /// destinations (InboxView).
    private func openSharedPost(_ post: Message.SharedPost) {
        if post.isVideo {
            NotificationCenter.default.post(name: .lokipsOpenVideos, object: nil, userInfo: ["postId": post.id])
            path.append(MoreRoute.videos)
        } else {
            path.append(FeedTabView.Route.post(post.id))
        }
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
                // A plain stack, not a lazy one: every loaded message is built,
                // and its photo or clip still starts loading, as soon as the
                // chat opens. Lazily, rows outside the first screen were built
                // only as they scrolled in — the messages above the latest
                // showed blank until they loaded, and when the keyboard
                // shrank the list the rows moving into view went blank for a
                // moment (2026-10-24). A chat holds pages of 50, so this stays
                // small.
                let rows = visibleMessages
                VStack(spacing: 6) {
                    if hasOlder {
                        loadOlderButton
                    }
                    ForEach(Array(rows.enumerated()), id: \.element.id) { index, message in
                        let previous = index > 0 ? rows[index - 1] : nil
                        if shouldShowDate(message: message, previous: previous) {
                            dateSeparator(message.createdAt)
                        }
                        MessageBubbleView(
                            message: message,
                            previous: previous,
                            viewerId: viewerId,
                            otherName: otherName ?? otherUserName,
                            otherDeliveredAt: otherDeliveredAt,
                            conversationId: conversationId,
                            composerV2: composerV2,
                            voiceThread: voiceMessages,
                            uploadProgress: uploadQueue.item(forMessageId: message.id)?.progress,
                            quotedFor: { id in rows.first { $0.id == id } },
                            onReply: { replyingTo = $0 },
                            onLongPress: { openActions(for: $0, source: "long_press") },
                            onOpenPost: { openSharedPost($0) },
                            onOpenImage: { viewerItem = ImageViewerItem(url: $0) },
                            onRetry: { uploadQueue.retry(String($0.id.dropFirst(4))) },
                            onOpenFile: { quickLookURL = $0 },
                            onOpenDrop: { info in Task { await openDrop(info) } },
                            onReshareDrop: { info in
                                DropsTracking.reshareStarted(dropId: info.dropId)
                                reshareTarget = ReshareTarget(id: info.dropId)
                            },
                            isPendingRequest: isPendingRequest || isIncomingRequest,
                            onTapReactionPill: { openActions(for: $0, source: "reaction_pill") },
                            actionsFor: actionsFor?.messageId,
                            actionItems: { actionItems(for: $0) },
                            actionsV2: MessagesFeatureFlags.actionsV2
                        )
                        .id(message.id)
                    }
                    activityLine
                    Color.clear.frame(height: 1).id("bottom-anchor")
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
            }
            // A chat opens at its latest messages and stays there while the
            // photos and shared cards above them take their size (client
            // 2026-10-08: it opened at the top of the page and scrolled down to
            // them a moment later, every time, and didn't stay there).
            .defaultScrollAnchor(.bottom)
            // iOS 18 can keep that anchor as the content grows, which is
            // exactly what a chat full of images does while it loads. On
            // iOS 17 `pinToBottom` below does the same job by hand.
            .modifier(BottomAnchorOnGrowth())
            // Every arrival at the chat starts pinned: the first open, and
            // coming back from a profile, a photo or another tab.
            .onAppear {
                userMovedList = false
                Task { await pinToBottom(proxy) }
            }
            // The first page replacing the prefetched one changes every row's
            // height, so pin again once it is in.
            .onChange(of: loadedFirstPage) { _, loaded in
                guard loaded else { return }
                Task { await pinToBottom(proxy) }
            }
            // A drag of their own means they are reading, not waiting.
            .simultaneousGesture(
                DragGesture(minimumDistance: 12).onChanged { _ in userMovedList = true }
            )
            .overlay {
                if visibleMessages.isEmpty {
                    if isLoading {
                        ProgressView()
                    } else {
                        VStack(spacing: 8) {
                            Text("✉️").font(.system(size: 40))
                            Text("Start a conversation with \(otherName ?? otherUserName ?? "them")")
                                .font(LokipsFont.sans(16, .semibold))
                                .foregroundStyle(.lokipsInk)
                            Text("Messages are private between you two.")
                                .font(LokipsFont.sans(14))
                                .foregroundStyle(.lokipsMuted)
                        }
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 20)
                    }
                }
            }
            // An older page came in above: back to the message that was at the
            // top, so what was being read stays put.
            .onChange(of: visibleMessages.first?.id) { _, _ in
                guard let id = keepInView else { return }
                keepInView = nil
                proxy.scrollTo(id, anchor: .top)
            }
            // A new latest message (one arriving, one sent): bring it into
            // view. The first page lands there without a visible scroll, and
            // an older page loading above never moves the list.
            .onChange(of: visibleMessages.last?.id) { previous, latest in
                guard latest != nil else { return }
                if previous == nil {
                    proxy.scrollTo("bottom-anchor", anchor: .bottom)
                } else {
                    withAnimation(.easeOut(duration: 0.2)) {
                        proxy.scrollTo("bottom-anchor", anchor: .bottom)
                    }
                }
            }
        }
    }

    /// Puts the newest message at the bottom of the screen.
    ///
    /// Once is not enough. A chat's rows only reach their real height after
    /// their photos, shared cards and voice waveforms have loaded, and the
    /// typing line can appear under the last one — so a single `scrollTo`
    /// lands on the layout as it was a moment ago and leaves the newest
    /// messages above the fold, which is exactly what made a chat open a few
    /// messages short of the latest. Pinning again as the content settles
    /// costs nothing and ends on the real bottom.
    ///
    /// It stops the moment the user drags the list themselves.
    @MainActor
    private func pinToBottom(_ proxy: ScrollViewProxy) async {
        for delay in [Duration.zero, .milliseconds(120), .milliseconds(450)] {
            if delay > .zero { try? await Task.sleep(for: delay) }
            guard !userMovedList else { return }
            proxy.scrollTo("bottom-anchor", anchor: .bottom)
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

    /// "Priya is typing…" / "is recording…" under the last message (A7).
    @ViewBuilder
    private var activityLine: some View {
        if let otherActivity {
            Text(otherActivity == .recording
                 ? MessagesCopy.recordingStatus(firstName: otherFirstName)
                 : MessagesCopy.typingStatus(firstName: otherFirstName))
                .font(LokipsFont.sans(13))
                .foregroundStyle(.lokipsMuted)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 4)
                .padding(.top, 2)
                .transition(.opacity)
                .accessibilityIdentifier("typing-status")
        }
    }

    /// In place of the bar while someone's message request waits for an
    /// answer (A3): who it is from, what each choice does, and the two buttons.
    private var requestPanel: some View {
        VStack(spacing: 12) {
            VStack(spacing: 4) {
                Text(MessagesCopy.requestTitle(name: otherName ?? otherUserName ?? otherFirstName))
                    .font(LokipsFont.sans(15, .semibold))
                    .foregroundStyle(.lokipsInk)
                Text(MessagesCopy.requestBody(firstName: otherFirstName))
                    .font(LokipsFont.sans(13))
                    .foregroundStyle(.lokipsMuted)
            }
            .multilineTextAlignment(.center)
            HStack(spacing: 12) {
                Button(MessagesCopy.decline) { declineConfirmShown = true }
                    .buttonStyle(LokipsPillButtonStyle(kind: .outline, height: 40))
                    .accessibilityIdentifier("request-decline")
                Button(MessagesCopy.accept) { Task { await answerRequest(accept: true) } }
                    .buttonStyle(LokipsPillButtonStyle(kind: .filled, height: 40))
                    .accessibilityIdentifier("request-accept")
            }
            .disabled(answeringRequest)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
        .frame(maxWidth: .infinity)
        .background(.thinMaterial)
    }

    /// The new bar (A3) when the flag is on, today's bar when it isn't — or
    /// Accept / Decline while a request to the viewer is unanswered.
    @ViewBuilder
    private var composer: some View {
        if isIncomingRequest {
            requestPanel
        } else if composerV2 {
            VStack(spacing: 6) {
                if messagingBlocked { blockedNoticeRow }
                MessageComposerBar(
                    draft: $draft,
                    isPendingRequest: isPendingRequest,
                    otherFirstName: otherFirstName,
                    isSendEnabled: canSend && !isSending && !messagingBlocked,
                    recorder: recorder,
                    onPlus: {
                        MessagesTracking.plusOpened(conversationId: conversationId)
                        plusSheetShown = true
                    },
                    onCamera: { cameraShown = true },
                    onSend: { Task { await send() } },
                    onVoice: { sendVoice($0) },
                    onVoiceDiscarded: { showHint($0) },
                    onMicPermissionDenied: { micDeniedShown = true }
                )
                .disabled(messagingBlocked)
                .opacity(messagingBlocked ? 0.5 : 1)
            }
            .background(.thinMaterial)
        } else {
            legacyComposer
        }
    }

    private var blockedNoticeRow: some View {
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

    /// The bar as it was before composer v2 — what a person with the flag off
    /// still sees.
    private var legacyComposer: some View {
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

    /// How often an open chat checks for new messages while it's on screen.
    nonisolated static let livePollInterval: Duration = .seconds(2)

    /// Keeps the chat live (Blank 70: received messages showed only after
    /// going back to the inbox, refreshing or switching tabs). It runs for as
    /// long as the chat is on screen: SwiftUI cancels it when the chat
    /// disappears — a profile or post pushed over it, the photo viewer, another
    /// tab — and starts it again when the chat comes back, and again when the
    /// app returns to the foreground. Each start catches up at once; then,
    /// while the app is active, it checks every `livePollInterval` and marks
    /// what arrives as read, since it's on screen. (It used to poll from a
    /// one-shot task every 6 s that stopped on the first disappear and never
    /// restarted.)
    private func runConversation(active: Bool) async {
        if !hasInitialized {
            hasInitialized = true
            if let other = inboxStore.conversations.first(where: { $0.id == conversationId })?
                .other(currentUserId: viewerId) {
                applyOther(other)
            }
            // Fetched ahead from the inbox: on screen at once, then the
            // chat's own load below replaces it.
            if let cached = ThreadPrefetch.page(viewerId: viewerId, conversationId: conversationId) {
                messages = cached.messages
                olderCursor = cached.nextCursor
                hasOlder = cached.nextCursor != nil
                if let other = cached.participants.first(where: { $0.id != viewerId }) { applyOther(other) }
                seededFromPrefetch = true
            }
            await load(initial: true)
            await markRead()
            await refreshRelationship()
        } else if await load(initial: !loadedFirstPage) {
            await markRead()
        }
        guard active else { return }
        while !Task.isCancelled {
            try? await Task.sleep(for: Self.livePollInterval)
            if Task.isCancelled { return }
            if await load() { await markRead() }
        }
    }

    private var reporter: ChatActivityReporter {
        if let activityReporter { return activityReporter }
        let made = ChatActivityReporter(conversationId: conversationId, service: service)
        activityReporter = made
        return made
    }

    /// Accept: the bar appears and the sender can send more than text.
    /// Decline: back to the inbox, which no longer lists the chat.
    private func answerRequest(accept: Bool) async {
        guard !answeringRequest else { return }
        answeringRequest = true
        defer { answeringRequest = false }
        do {
            if accept {
                try await service.acceptRequest(conversationId)
                withAnimation { threadIncomingRequest = false }
                await inboxStore.refresh()
            } else {
                try await service.declineRequest(conversationId)
                await inboxStore.refresh()
                dismiss()
            }
        } catch {
            showHint(MessagesCopy.requestFailed)
        }
    }

    private func markRead() async {
        inboxStore.optimisticallyMarkRead(conversationId)
        try? await service.markRead(conversationId)
    }

    private func applyOther(_ other: UserStub) {
        otherId = other.id
        otherName = other.name
        otherHandle = other.username
        otherAvatar = other.avatar
        otherTier = other.subscriptionTier
        otherVerified = other.verified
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

    /// Fetches the newest page and merges it in. True when it brought a
    /// message from the other person that wasn't on screen yet.
    @discardableResult
    private func load(initial: Bool = false) async -> Bool {
        if initial { isLoading = messages.isEmpty }
        defer { if initial { isLoading = false } }
        do {
            let page = try await service.thread(in: conversationId, limit: 50)
            if let other = page.participants.first(where: { $0.id != viewerId }) {
                applyOther(other)
                otherDeliveredAt = max(otherDeliveredAt, other.lastDeliveredAt ?? 0)
            }
            if let pending = page.pendingRequest { threadPendingRequest = pending }
            if let incoming = page.incomingRequest { threadIncomingRequest = incoming }
            let activity = page.activity.first(where: { $0.userId != viewerId })?.state
            if activity != otherActivity { withAnimation(.easeInOut(duration: 0.2)) { otherActivity = activity } }
            // A prefetched page is replaced, not merged into: a message deleted
            // since it was fetched must not linger.
            let replacePrefetch = initial && seededFromPrefetch
            seededFromPrefetch = false
            var byId = replacePrefetch ? [:] : Dictionary(uniqueKeysWithValues: messages.map { ($0.id, $0) })
            let arrived = page.messages.contains { byId[$0.id] == nil && !$0.isMine(currentUserId: viewerId) }
            for m in page.messages {
                byId[m.id] = m
                // The queue's copy has done its job once the thread has it.
                uploadQueue.forget(sentMessageId: m.id)
            }
            messages = byId.values.sorted { $0.createdAt < $1.createdAt }
            if initial {
                olderCursor = page.nextCursor
                hasOlder = page.nextCursor != nil
                loadedFirstPage = true
                ThreadPrefetch.store(
                    .init(messages: page.messages, nextCursor: page.nextCursor, participants: page.participants),
                    viewerId: viewerId, conversationId: conversationId
                )
            }
            error = nil
            return arrived
        } catch let err as APIError {
            error = err
        } catch {
        }
        return false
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
            let firstBefore = messages.first?.id
            messages = byId.values.sorted { $0.createdAt < $1.createdAt }
            // Only when older messages did arrive above.
            keepInView = messages.first?.id != firstBefore ? firstBefore : nil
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
                    messages[idx].sharedPostId = nil
                    messages[idx].sharedPost = nil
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
            if MessageBlock.isRefusal(err) {
                // No failed bubble for a message that can never go (B5).
                messages.removeAll { $0.id == tempId }
                showRefusal(err)
                return
            }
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

    /// The Can't message alert for a refused send (C4).
    private func showRefusal(_ error: Error) {
        guard let block = MessageBlock.refusal(error, handle: otherHandle ?? "") else { return }
        messageBlock = block
        block.track(.server)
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
    /// Composer v2 — the new bubbles are built only when the flag is on, so
    /// a chat with it off is exactly the view it was.
    var conversationId: String = ""
    var composerV2: Bool = false
    /// The chat's voice messages in order, so one ending plays the next.
    var voiceThread: [Message] = []
    /// Set while this message's bytes are still going up.
    var uploadProgress: Double?
    let quotedFor: (String) -> Message?
    let onReply: (Message) -> Void
    let onLongPress: (Message) -> Void
    /// A share card's tap: the clip in the Clips player, or the post's page.
    var onOpenPost: ((Message.SharedPost) -> Void)? = nil
    /// A chat photo's tap: full screen.
    var onOpenImage: ((URL) -> Void)? = nil
    /// "Not sent. Tap to retry." (A10).
    var onRetry: ((Message) -> Void)? = nil
    /// A downloaded file, ready for the system viewer.
    var onOpenFile: ((URL) -> Void)? = nil
    /// A drop mention card was tapped, or its "Add to your drop".
    var onOpenDrop: ((DropMentionInfo) -> Void)? = nil
    var onReshareDrop: ((DropMentionInfo) -> Void)? = nil
    /// A request that hasn't been accepted: the card shows its label only.
    var isPendingRequest: Bool = false
    /// Tapping the reaction pill opens the same overlay (A4).
    var onTapReactionPill: ((Message) -> Void)? = nil
    /// The message the overlay has lifted: this one hides itself, so no
    /// blurred ghost shows behind the copy drawn above the blur (B2).
    var actionsFor: String? = nil
    /// The actions this message would offer, for VoiceOver's rotor (B7).
    var actionItems: ((Message) -> [MessageActionItem])? = nil
    var actionsV2: Bool = false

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
                // The pill straddles the bubble's bottom edge, on its outer
                // side, and the space below keeps it off the next message.
                .overlay(alignment: isMine ? .bottomTrailing : .bottomLeading) {
                    if !message.reactions.isEmpty {
                        ReactionPill(reactions: message.reactions)
                            .offset(x: isMine ? -10 : 10, y: 12)
                            .onTapGesture { onTapReactionPill?(message) }
                            .transition(.scale(scale: 0.5).combined(with: .opacity))
                    }
                }
                .padding(.bottom, message.reactions.isEmpty ? 0 : 14)
                .animation(.spring(response: 0.3, dampingFraction: 0.75),
                           value: message.reactions)
                .offset(x: dragX)
                .gesture(swipeToReply)
                .onLongPressGesture(minimumDuration: actionsV2 ? 0.4 : 0.5) {
                    onLongPress(message)
                }
                // Only the lifted one publishes its bounds, and only it
                // disappears from the list while the overlay holds it.
                .anchorPreference(key: SelectedBubbleKey.self, value: .bounds) { anchor in
                    message.id == actionsFor ? anchor : nil
                }
                .opacity(message.id == actionsFor ? 0 : 1)
                .accessibilityActions {
                    ForEach(actionItems?(message) ?? []) { item in
                        Button(item.label) { item.run() }
                    }
                }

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

    /// What one message draws, top to bottom.
    ///
    /// A share (Blank 67 S9–S12, P-j): the sender's note first, as a normal
    /// bubble in the sender's colour, then the card — only the media, sized to
    /// it — then the time and ticks under the card. The card used to come first,
    /// which put the note under it, reading as a caption.
    @ViewBuilder
    private func bubbleContent(isMine: Bool) -> some View {
        VStack(alignment: isMine ? .trailing : .leading, spacing: 4) {
            if let replyId = message.replyTo, let quoted = quotedFor(replyId) {
                quotedReplyChip(quoted)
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
            } else if composerV2 && message.needsNewerApp {
                UnsupportedMessageRow(message: message)
                metaRow(isMine: isMine, onBubble: false)
            } else if composerV2 && message.kind == .voice && message.voice != nil {
                VoiceMessageBubble(
                    message: message, isMine: isMine,
                    thread: voiceThread, player: VoicePlayer.shared
                )
                sendingRow(isMine: isMine)
            } else if composerV2 && message.kind == .poll && message.poll != nil {
                PollCard(message: message, conversationId: conversationId, isMine: isMine)
                sendingRow(isMine: isMine)
            } else if message.kind == .dropMention && message.dropMention != nil {
                // Never behind a flag: a card that arrived always shows.
                DropMentionCard(
                    message: message,
                    isMine: isMine,
                    onOpenDrop: { onOpenDrop?($0) },
                    onReshare: { onReshareDrop?($0) },
                    isPendingRequest: isPendingRequest
                )
                metaRow(isMine: isMine, onBubble: false)
            } else if composerV2 && message.kind == .file && message.file != nil {
                FileMessageBubble(
                    message: message, isMine: isMine, conversationId: conversationId,
                    onOpen: { onOpenFile?($0) }
                )
                if !message.body.isEmpty { textBubble(isMine: isMine, withMeta: false) }
                sendingRow(isMine: isMine)
            } else if message.sharedPostId != nil {
                if !message.body.isEmpty {
                    textBubble(isMine: isMine, withMeta: false)
                }
                SharedPostCard(post: message.sharedPost) { onOpenPost?($0) }
                metaRow(isMine: isMine, onBubble: false)
            } else {
                if let url = message.photoURL {
                    photo(url, isMine: isMine)
                    if composerV2, uploadProgress != nil || message.sendFailed {
                        // The time and ticks come from the row below, so this
                        // one only carries the progress and the retry line.
                        sendingRow(isMine: isMine, withMeta: false)
                    }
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

                if !message.body.isEmpty {
                    textBubble(isMine: isMine, withMeta: true)
                } else {
                    metaRow(isMine: isMine, onBubble: false)
                }
            }
        }
    }

    /// Under a voice, file or poll bubble: the time and ticks, a progress
    /// ring while the bytes go up, and the retry line when the send failed.
    @ViewBuilder
    private func sendingRow(isMine: Bool, withMeta: Bool = true) -> some View {
        VStack(alignment: isMine ? .trailing : .leading, spacing: 2) {
            if let uploadProgress, uploadProgress < 1, !message.sendFailed {
                ProgressView(value: uploadProgress)
                    .frame(width: 120)
                    .tint(.lokipsBlue)
                    .accessibilityLabel("Sending, \(Int(uploadProgress * 100)) percent")
            }
            if message.sendFailed {
                Button { onRetry?(message) } label: {
                    Text(MessagesCopy.notSent)
                        .font(LokipsFont.sans(12, .semibold))
                        .foregroundStyle(.lokipsError)
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("message-retry")
            }
            if withMeta { metaRow(isMine: isMine, onBubble: false) }
        }
    }

    private func textBubble(isMine: Bool, withMeta: Bool) -> some View {
        VStack(alignment: .trailing, spacing: 2) {
            Text(message.body)
                .font(LokipsFont.sans(15))
                .foregroundStyle(isMine ? Color.white : Color.lokipsInk)
                .multilineTextAlignment(.leading)
            if withMeta {
                metaRow(isMine: isMine)
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(isMine ? Color.lokipsBlue : Color.lokipsHover)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    /// A photo sent in the chat: a tap opens it full screen (B8). A long press
    /// still reaches the bubble's menu.
    ///
    /// Rounded on the photo itself, at the bubble's side: the box below is
    /// 240 wide whatever the photo's shape, so rounding the box left a tall
    /// photo square-cornered and floating in its middle.
    private func photo(_ url: URL, isMine: Bool) -> some View {
        CachedImage(url: url) { phase in
            switch phase {
            case .success(let img):
                img.resizable().scaledToFit()
                    .clipShape(RoundedRectangle(cornerRadius: 16))
            default:
                RoundedRectangle(cornerRadius: 16).fill(Color.lokipsHover)
            }
        }
        .frame(maxWidth: 240, maxHeight: 260, alignment: isMine ? .trailing : .leading)
        .contentShape(Rectangle())
        .onTapGesture { onOpenImage?(url) }
        .accessibilityElement()
        .accessibilityLabel("Photo")
        .accessibilityHint("Opens it full screen")
        .accessibilityAddTraits([.isImage, .isButton])
        .accessibilityIdentifier("chat-photo")
    }

    /// Time and ticks. `onBubble`: inside the sender's blue bubble; false under
    /// a photo or a share card, on the page itself.
    @ViewBuilder
    private func metaRow(isMine: Bool, onBubble: Bool = true) -> some View {
        let tint = isMine && onBubble ? Color.white.opacity(0.85) : Color.lokipsMuted
        HStack(spacing: 3) {
            Text(Self.bubbleTime(message.createdAt))
                .font(.system(size: 11))
                .foregroundStyle(tint)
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
                        doubleCheck.foregroundStyle(onBubble ? Color(hex: 0x7FFFEF) : Color.lokipsBlue)
                    } else if !isPending && message.createdAt <= otherDeliveredAt {
                        doubleCheck.foregroundStyle(tint)
                    } else {
                        Image(systemName: "checkmark")
                            .font(.system(size: 10, weight: .bold))
                            .foregroundStyle(tint)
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

// MARK: - Composer v2

extension ConversationView {

    /// A row in the plus sheet (A4).
    fileprivate func handleAttachmentOption(_ option: AttachmentSheet.Option) {
        MessagesTracking.optionTapped(
            conversationId: conversationId, option: option, enabled: option.isEnabled
        )
        guard option.isEnabled else { return }
        switch option {
        case .photo: photoPickerShown = true
        case .video: videoPickerShown = true
        case .file: fileImporterShown = true
        case .poll: pollComposerShown = true
        case .gif: break
        }
    }

    /// What the system picker handed back: photos are resized and stripped of
    /// their metadata here, videos are checked against the A6 limits before
    /// anything is uploaded.
    fileprivate func loadPickedItems(_ items: [PhotosPickerItem]) async {
        guard !items.isEmpty else { return }
        var loaded: [PendingAttachment] = []
        for item in items.prefix(MessagesConstants.pickerMaxItems) {
            let isVideo = item.supportedContentTypes.contains { $0.conforms(to: .movie) }
            guard let data = try? await item.loadTransferable(type: Data.self) else { continue }
            if isVideo {
                guard let url = try? OutgoingMessageFiles.write(data, suggestedName: "video.mp4") else { continue }
                let seconds = await CapturedMedia.duration(of: url)
                if let refusal = CapturedMedia.refusal(forVideoAt: url, duration: seconds) {
                    OutgoingMessageFiles.remove(url)
                    showHint(refusal)
                    continue
                }
                var attachment = PendingAttachment(kind: .video, url: url, durationSec: seconds)
                attachment.preview = await CapturedMedia.thumbnail(for: url)
                loaded.append(attachment)
            } else {
                guard let jpeg = CapturedMedia.photoJPEG(from: data),
                      let url = try? OutgoingMessageFiles.write(jpeg, suggestedName: "photo.jpg")
                else { continue }
                loaded.append(PendingAttachment(kind: .photo, url: url, preview: UIImage(data: jpeg)))
            }
        }
        pickedItems = []
        guard !loaded.isEmpty else { return }
        pendingAttachments = loaded
        attachmentPreviewShown = true
    }

    /// Each item is sent as its own message, in the order picked; the caption
    /// goes with the first (A6).
    fileprivate func sendAttachments(_ items: [PendingAttachment], caption: String) {
        for (index, attachment) in items.enumerated() {
            let kind: MessageKind = attachment.isVideo ? .video : .image
            let name = attachment.isVideo ? "video.mp4" : "photo.jpg"
            uploadQueue.enqueue(.init(
                clientId: UUID().uuidString,
                conversationId: conversationId,
                senderId: viewerId,
                kind: kind,
                fileURL: attachment.url,
                contentType: attachment.isVideo ? "video/mp4" : "image/jpeg",
                name: name,
                sizeBytes: OutgoingMessageFiles.size(of: attachment.url),
                text: index == 0 ? String(caption.prefix(MessagesConstants.captionMax)) : "",
                replyTo: index == 0 ? replyingTo?.id : nil,
                state: .uploading
            ))
        }
        replyingTo = nil
    }

    fileprivate func discardPendingAttachments() {
        for attachment in pendingAttachments { OutgoingMessageFiles.remove(attachment.url) }
        pendingAttachments = []
        attachmentPreviewShown = false
    }

    /// The document picker's answer (A8): the type and the size are checked
    /// again here, because some providers report broad types.
    fileprivate func handlePickedFile(_ result: Result<[URL], any Error>) {
        guard case .success(let urls) = result, let picked = urls.first else { return }
        do {
            let file = try FileAttachments.take(picked)
            if let refusal = FileAttachments.refusal(name: file.name, sizeBytes: file.sizeBytes) {
                OutgoingMessageFiles.remove(file.url)
                showHint(refusal)
                return
            }
            uploadQueue.enqueue(.init(
                clientId: UUID().uuidString,
                conversationId: conversationId,
                senderId: viewerId,
                kind: .file,
                fileURL: file.url,
                contentType: FileAttachments.mimeType(for: file.name),
                name: file.name,
                sizeBytes: file.sizeBytes,
                replyTo: replyingTo?.id,
                state: .uploading
            ))
            replyingTo = nil
        } catch {
            showHint(MessagesCopy.fileCouldNotOpen)
        }
    }

    /// A finished recording goes straight into the queue, with the waveform
    /// the device measured.
    fileprivate func sendVoice(_ recording: VoiceRecorder.Recording) {
        let voice = VoiceInfo(
            status: "ready",
            durationSec: recording.durationSec,
            waveform: recording.waveform
        )
        var item = MessageUploadQueue.Item(
            clientId: UUID().uuidString,
            conversationId: conversationId,
            senderId: viewerId,
            kind: .voice,
            fileURL: recording.url,
            contentType: "audio/mp4",
            name: "voice.m4a",
            sizeBytes: OutgoingMessageFiles.size(of: recording.url),
            replyTo: replyingTo?.id
        )
        item.voice = voice
        item.state = .uploading
        uploadQueue.enqueue(item)
        replyingTo = nil
    }

    /// A poll has no bytes, so it goes straight to the send endpoint — with a
    /// `clientId`, so a retry can never make two.
    fileprivate func sendPoll(_ draft: PollComposerView.Draft) async {
        let clientId = UUID().uuidString
        var body = MessageComposerService.SendBody(
            clientId: clientId,
            type: MessageKind.poll.wireValue,
            poll: .init(question: draft.question, options: draft.options, multiple: draft.multiple),
            replyTo: replyingTo?.id
        )
        body.body = ""
        let optimistic = Message.optimistic(
            clientId: clientId,
            conversationId: conversationId,
            senderId: viewerId,
            kind: .poll,
            replyTo: replyingTo?.id,
            poll: PollInfo(
                question: draft.question,
                multiple: draft.multiple,
                options: draft.options.map { PollInfo.Option(id: UUID().uuidString, text: $0) }
            )
        )
        messages.append(optimistic)
        replyingTo = nil
        do {
            let real = try await composerService.send(conversationId: conversationId, body)
            if let index = messages.firstIndex(where: { $0.id == optimistic.id }) {
                messages[index] = real
            }
            await inboxStore.refresh()
        } catch {
            if MessageBlock.isRefusal(error) {
                messages.removeAll { $0.id == optimistic.id }
                showRefusal(error)
                return
            }
            if let index = messages.firstIndex(where: { $0.id == optimistic.id }) {
                messages[index].sendFailed = true
            }
            ToastCenter.shared.show("Couldn't send this poll.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    /// End poll, from the sender's long-press menu (A9).
    fileprivate func endPoll(_ message: Message) async {
        endPollTarget = nil
        do {
            let poll = try await composerService.closePoll(
                conversationId: conversationId, messageId: message.id
            )
            if let index = messages.firstIndex(where: { $0.id == message.id }) {
                messages[index].poll = poll
            }
        } catch {
            ToastCenter.shared.show("Couldn't end this poll.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }
}

/// Every sheet, picker and importer the new bar opens, in one modifier, so
/// `ConversationView.body` stays readable and none of it is built at all when
/// the flag is off.
private struct ComposerV2Modifiers: ViewModifier {
    let isOn: Bool
    let conversationId: String
    let otherFirstName: String

    @Binding var plusSheetShown: Bool
    @Binding var cameraShown: Bool
    @Binding var photoPickerShown: Bool
    @Binding var videoPickerShown: Bool
    @Binding var pickedItems: [PhotosPickerItem]
    @Binding var pendingAttachments: [PendingAttachment]
    @Binding var attachmentPreviewShown: Bool
    @Binding var pollComposerShown: Bool
    @Binding var fileImporterShown: Bool
    @Binding var quickLookURL: URL?
    @Binding var micDeniedShown: Bool

    let onOption: (AttachmentSheet.Option) -> Void
    let onPicked: ([PhotosPickerItem]) async -> Void
    let onSendAttachments: (String) -> Void
    let onCancelAttachments: () -> Void
    let onCameraCapture: (PendingAttachment, String) -> Void
    let onPoll: (PollComposerView.Draft) -> Void
    let onFile: (Result<[URL], any Error>) -> Void

    func body(content: Content) -> some View {
        if isOn {
            content
                .sheet(isPresented: $plusSheetShown) {
                    AttachmentSheet(onPick: onOption)
                }
                .fullScreenCover(isPresented: $cameraShown) {
                    CameraView(
                        conversationId: conversationId,
                        recipientFirstName: otherFirstName,
                        onSend: onCameraCapture,
                        onOpenLibrary: {
                            cameraShown = false
                            photoPickerShown = true
                        }
                    )
                }
                .photosPicker(isPresented: $photoPickerShown, selection: $pickedItems,
                              maxSelectionCount: MessagesConstants.pickerMaxItems,
                              matching: .images, photoLibrary: .shared())
                .photosPicker(isPresented: $videoPickerShown, selection: $pickedItems,
                              maxSelectionCount: MessagesConstants.pickerMaxItems,
                              matching: .videos, photoLibrary: .shared())
                .onChange(of: pickedItems) { _, items in
                    Task { await onPicked(items) }
                }
                .fullScreenCover(isPresented: $attachmentPreviewShown) {
                    PickedMediaPreviewView(
                        attachments: $pendingAttachments,
                        recipientFirstName: otherFirstName,
                        onSend: onSendAttachments,
                        onCancel: onCancelAttachments
                    )
                }
                .sheet(isPresented: $pollComposerShown) {
                    PollComposerView(onSend: onPoll)
                }
                .fileImporter(isPresented: $fileImporterShown,
                              allowedContentTypes: FileAttachments.allowedContentTypes,
                              allowsMultipleSelection: false,
                              onCompletion: onFile)
                .quickLookPreview($quickLookURL)
                .alert(MessagesCopy.micOff, isPresented: $micDeniedShown) {
                    Button(MessagesCopy.openSettings) {
                        guard let url = URL(string: UIApplication.openSettingsURLString) else { return }
                        UIApplication.shared.open(url)
                    }
                    Button(MessagesCopy.notNow, role: .cancel) {}
                }
        } else {
            content
        }
    }
}

// MARK: - Drop mentions in the chat

/// A drop the chat is about to show, with the store that holds it.
struct DropViewerRoute: Identifiable {
    let store: DropsStore
    let route: DropRoute
    let dropId: String
    var id: String { "\(route.id)|\(dropId)" }
}

/// The drop being reshared. A wrapper rather than a retroactive
/// `Identifiable` on `String`: that conformance is app-wide, and it would
/// quietly make every bare `ForEach` over a `[String]` compile and key
/// itself on the strings' own values.
struct ReshareTarget: Identifiable {
    let id: String
}

extension ConversationView {

    /// Tapping a mention card opens the Drops viewer on that drop (A2.3).
    ///
    /// The drop is looked up first: a mentioned person is allowed to open it
    /// even when they couldn't otherwise see that author's drops, and it may
    /// have expired since the card arrived.
    fileprivate func openDrop(_ info: DropMentionInfo) async {
        guard let store = dropsSession.store else { return }
        guard let found = await store.ensureDrop(id: info.dropId), found.available else {
            DropsTracking.mentionCardOpened(dropId: info.dropId, available: false)
            ToastCenter.shared.show("This drop is no longer available.")
            return
        }
        DropsTracking.mentionCardOpened(dropId: info.dropId, available: true)
        DropsTracking.ringOpened(source: "message_card")
        dropRoute = DropViewerRoute(store: store, route: found.route, dropId: info.dropId)
    }

    /// The viewer's "by @handle" and the mention chip both open a profile.
    /// The chat already knows how to push one, by handle.
    fileprivate func openProfileById(_ userId: String) {
        guard let handle = LokipsDropsAPI.handle(forUserId: userId) else { return }
        path.append(InboxView.Route.profile(handle))
    }
}

// MARK: - Long-press actions and reactions

extension ConversationView {

    /// Opens the overlay, or today's action sheet when the flag is off.
    ///
    /// The keyboard goes first, or the overlay would open behind it.
    fileprivate func openActions(for message: Message, source: String) {
        guard MessagesFeatureFlags.actionsV2 else {
            actionTarget = message
            return
        }
        // One at a time: a long press while it is open does nothing.
        guard actionsFor == nil else { return }
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder),
                                        to: nil, from: nil, for: nil)
        actionsFor = MessageActionsTarget(messageId: message.id, source: source)
        Task {
            await Analytics.shared.track(.messageActionsOpened, [
                "conversation_id": .string(conversationId),
                "source": .string(source),
                "message_type": .string(message.kind.wireValue),
                "is_mine": .bool(message.isMine(currentUserId: viewerId)),
            ])
        }
    }

    /// Exactly the actions today's sheet would show for this message, in
    /// A5's order: Reply, Copy, anything another feature added, then the
    /// deletes below the divider.
    ///
    /// Both the overlay's menu and VoiceOver's rotor read this one list, and
    /// every closure calls the same method the sheet's button calls — the
    /// behaviour, the confirmations and the toasts are not duplicated.
    fileprivate func actionItems(for message: Message) -> [MessageActionItem] {
        var items: [MessageActionItem] = [
            MessageActionItem(id: "reply", label: "Reply", symbol: "arrowshape.turn.up.left") {
                selected("reply")
                replyingTo = message
            },
            MessageActionItem(id: "copy", label: "Copy", symbol: "doc.on.doc") {
                selected("copy")
                copyMessage(message)
            },
        ]
        if composerV2, uploadQueue.item(forMessageId: message.id) != nil {
            items.append(MessageActionItem(id: "cancel", label: MessagesCopy.cancel,
                                           symbol: "xmark.circle", tone: .destructive) {
                selected("cancel")
                uploadQueue.cancel(String(message.id.dropFirst(4)))
            })
        }
        if composerV2, message.kind == .poll, message.poll?.closed == false,
           message.isMine(currentUserId: viewerId) {
            items.append(MessageActionItem(id: "end_poll", label: MessagesCopy.endPoll,
                                           symbol: "stop.circle") {
                selected("end_poll")
                endPollTarget = message
            })
        }
        items.append(MessageActionItem(id: "delete_for_me", label: "Delete for me",
                                       symbol: "trash", tone: .destructive,
                                       belowDivider: true) {
            selected("delete_for_me")
            Task { await deleteMessage(message, scope: "me") }
        })
        if message.isMine(currentUserId: viewerId) {
            items.append(MessageActionItem(id: "delete_for_everyone", label: "Delete for everyone",
                                           symbol: "trash", tone: .destructive,
                                           belowDivider: true) {
                selected("delete_for_everyone")
                Task { await deleteMessage(message, scope: "everyone") }
            })
        }
        return items
    }

    private func selected(_ action: String) {
        Task {
            await Analytics.shared.track(.messageActionSelected, [
                "conversation_id": .string(conversationId),
                "action": .string(action),
            ])
        }
    }

    /// The one copy rule, shared by the sheet and the menu: a share with no
    /// words of its own copies the post's link instead.
    fileprivate func copyMessage(_ message: Message) {
        if message.body.isEmpty, let postId = message.sharedPostId {
            UIPasteboard.general.string = ShareLinks.post(postId).absoluteString
        } else {
            UIPasteboard.general.string = message.body
        }
    }

    /// The bar is hidden on anything that can't carry a reaction yet (A4):
    /// a pending request either way, and a message still going up or failed.
    fileprivate func canReact(_ message: Message) -> Bool {
        guard MessagesFeatureFlags.reactions else { return false }
        guard !isPendingRequest, !isIncomingRequest else { return false }
        guard !message.isPending, !message.sendFailed else { return false }
        return !message.deletedForEveryone
    }

    /// The same bubble view the list draws, for the overlay to lift.
    @ViewBuilder
    fileprivate func liftedBubble(_ message: Message) -> some View {
        MessageBubbleView(
            message: message,
            previous: nil,
            viewerId: viewerId,
            otherName: otherName ?? otherUserName,
            otherDeliveredAt: otherDeliveredAt,
            conversationId: conversationId,
            composerV2: composerV2,
            voiceThread: voiceMessages,
            uploadProgress: uploadQueue.item(forMessageId: message.id)?.progress,
            quotedFor: { id in visibleMessages.first { $0.id == id } },
            onReply: { _ in },
            onLongPress: { _ in },
            onOpenPost: { _ in },
            onOpenImage: { _ in }
        )
    }

    /// Tapping an emoji (A4): the pill moves at once, the server settles it,
    /// and a failure puts it back with the toast.
    fileprivate func react(to message: Message, emoji: String) {
        let previous = message.reactions
        let next = previous.togglingMine(emoji)
        apply(reactions: next, to: message.id)
        actionsFor = nil

        // The last tap wins: a change already in flight for this message is
        // cancelled rather than allowed to answer late and overwrite it.
        reactionTasks[message.id]?.cancel()
        let removing = next.mine == nil
        reactionTasks[message.id] = Task {
            do {
                let settled = removing
                    ? try await reactionsService.clear(conversationId: conversationId,
                                                       messageId: message.id)
                    : try await reactionsService.set(conversationId: conversationId,
                                                     messageId: message.id, emoji: emoji)
                guard !Task.isCancelled else { return }
                apply(reactions: settled, to: message.id)
            } catch {
                guard !Task.isCancelled else { return }
                apply(reactions: previous, to: message.id)
                ToastCenter.shared.show("Couldn't add your reaction. Try again.",
                                        systemImage: "exclamationmark.triangle.fill", tint: .red)
            }
        }
    }

    private func apply(reactions: [MessageReaction], to messageId: String) {
        guard let index = messages.firstIndex(where: { $0.id == messageId }) else { return }
        messages[index].reactions = reactions
    }
}
