import SwiftUI
#if canImport(UIKit)
import PhotosUI
#endif

/// Thread view + composer. Bubbles right for own / left for other. Long-press
/// a bubble to reply-to; tap photo icon to attach.
///
/// Polling: we re-fetch the message list every 6 s while the view is open,
/// in addition to one immediate load on appear. Lets us see incoming
/// messages within ~6 s without push delivery.
struct ConversationView: View {
    let conversationId: String
    var otherUserName: String?
    @Binding var path: NavigationPath

    @Environment(\.authStore) private var authStore
    @Environment(\.inboxStore) private var inboxStore

    @State private var messages: [Message] = []
    @State private var nextCursor: String?
    @State private var isLoading = false
    @State private var hasInitialized = false
    @State private var error: APIError?

    @State private var draft: String = ""
    @State private var isSending = false
    @State private var replyingTo: Message?
    @State private var pickerItem: PhotosPickerItem?
    @State private var attachedImage: UIImage?
    @State private var uploadedMediaURL: String?
    @State private var uploadingAttachment = false

    @State private var pollTask: Task<Void, Never>?

    private let service = MessageService()
    private let uploads = UploadService()

    private var viewerId: String { authStore.user?.id ?? "" }

    var body: some View {
        VStack(spacing: 0) {
            messagesList
            Divider()
            replyChip
            composer
        }
        .navigationTitle(otherUserName ?? "Conversation")
        .navigationBarTitleDisplayMode(.inline)
        .task { await openConversation() }
        .onDisappear { stopPolling() }
        .onChange(of: pickerItem) { _, newValue in
            Task { await loadAttachment(newValue) }
        }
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

    private var messagesList: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(spacing: 6) {
                    if isLoading && messages.isEmpty {
                        ProgressView().padding(40)
                    } else if messages.isEmpty {
                        Text("Say hi.")
                            .font(.system(size: 14))
                            .foregroundStyle(.lokipsMuted)
                            .padding(.top, 80)
                    } else {
                        ForEach(Array(messages.enumerated()), id: \.element.id) { index, message in
                            let previous = index > 0 ? messages[index - 1] : nil
                            if shouldShowDate(message: message, previous: previous) {
                                dateSeparator(message.createdAt)
                            }
                            bubble(for: message, previous: previous)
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

    /// One message bubble. Right-aligned + tinted for own; left-aligned
    /// with avatar for other (avatar only shown on first message of a
    /// streak from the same sender).
    @ViewBuilder
    private func bubble(for message: Message, previous: Message?) -> some View {
        let isMine = message.isMine(currentUserId: viewerId)
        let isStreakStart = previous?.senderId != message.senderId

        HStack(alignment: .bottom, spacing: 6) {
            if !isMine {
                if isStreakStart {
                    UserAvatar(name: otherUserName ?? "?", imageURL: nil, size: 28)
                } else {
                    Color.clear.frame(width: 28, height: 28)
                }
            } else {
                Spacer(minLength: 32)
            }

            VStack(alignment: isMine ? .trailing : .leading, spacing: 4) {
                if let replyId = message.replyTo, let quoted = messages.first(where: { $0.id == replyId }) {
                    quotedReplyChip(quoted)
                }

                if let mediaUrl = message.mediaUrl, let url = URL(string: mediaUrl) {
                    AsyncImage(url: url) { phase in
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

                if !message.body.isEmpty {
                    Text(message.body)
                        .font(LokipsFont.sans(15))
                        .foregroundStyle(isMine ? Color.white : Color.lokipsInk)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(isMine ? Color.lokipsBlue : Color.lokipsHover)
                        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                }
            }
            .contextMenu {
                Button("Reply", systemImage: "arrowshape.turn.up.left") {
                    replyingTo = message
                }
            }

            if !isMine { Spacer(minLength: 32) }
        }
        .frame(maxWidth: .infinity, alignment: isMine ? .trailing : .leading)
    }

    private func quotedReplyChip(_ quoted: Message) -> some View {
        HStack(spacing: 6) {
            Rectangle().fill(Color.lokipsBlue).frame(width: 2)
            VStack(alignment: .leading, spacing: 1) {
                Text(quoted.senderId == viewerId ? "You" : (otherUserName ?? "Them"))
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

    // MARK: - Reply chip

    @ViewBuilder
    private var replyChip: some View {
        if let target = replyingTo {
            HStack(alignment: .center, spacing: 8) {
                Image(systemName: "arrowshape.turn.up.left.fill")
                    .foregroundStyle(.lokipsBlue)
                VStack(alignment: .leading, spacing: 0) {
                    Text("Replying to \(target.isMine(currentUserId: viewerId) ? "yourself" : (otherUserName ?? "them"))")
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

    private var composer: some View {
        VStack(spacing: 6) {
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

                TextField("Message", text: $draft, axis: .vertical)
                    .lineLimit(1...4)
                    .font(LokipsFont.sans(15))
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(Color.lokipsHover)
                    .clipShape(RoundedRectangle(cornerRadius: 20))

                Button { Task { await send() } } label: {
                    Image(systemName: "paperplane.fill")
                        .font(LokipsFont.sans(16))
                        .foregroundStyle(.white)
                        .frame(width: 36, height: 36)
                        .background(canSend ? Color.lokipsBlue : Color.lokipsBorder)
                        .clipShape(Circle())
                }
                .disabled(!canSend || isSending)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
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
        await load()
        // Mark read locally + server.
        inboxStore.optimisticallyMarkRead(conversationId)
        try? await service.markRead(conversationId)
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

    private func load() async {
        isLoading = messages.isEmpty
        defer { isLoading = false }
        do {
            let (fetched, cursor) = try await service.messages(in: conversationId, limit: 50)
            // Merge by id; keep ascending order.
            var byId = Dictionary(uniqueKeysWithValues: messages.map { ($0.id, $0) })
            for m in fetched { byId[m.id] = m }
            messages = byId.values.sorted { $0.createdAt < $1.createdAt }
            nextCursor = cursor
        } catch let err as APIError {
            error = err
        } catch {
            // best-effort
        }
    }

    // MARK: - Sending

    private func send() async {
        guard canSend, !isSending else { return }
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
        let originalDraft = draft
        draft = ""
        let originalAttachment = attachedImage
        attachedImage = nil
        let originalUploadURL = uploadedMediaURL
        uploadedMediaURL = nil
        replyingTo = nil

        do {
            let real = try await service.send(in: conversationId, payload)
            if let idx = messages.firstIndex(where: { $0.id == tempId }) {
                messages[idx] = real
            }
            inboxStore.bumpToTop(
                conversationId,
                lastMessage: .init(body: real.body, senderId: real.senderId, createdAt: real.createdAt),
                lastMessageAt: real.createdAt
            )
        } catch {
            // Rollback.
            messages.removeAll { $0.id == tempId }
            draft = originalDraft
            attachedImage = originalAttachment
            uploadedMediaURL = originalUploadURL
            ToastCenter.shared.show("Couldn't send", systemImage: "exclamationmark.triangle.fill", tint: .red)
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

    // MARK: - Helpers

    private func formatBytes(_ b: Int) -> String {
        let f = ByteCountFormatter()
        f.allowedUnits = [.useKB, .useMB]
        f.countStyle = .file
        return f.string(fromByteCount: Int64(b))
    }
}

