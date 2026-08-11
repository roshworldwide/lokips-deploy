import SwiftUI
#if canImport(UIKit)
import PhotosUI
#endif

/// Shared with the reply composers in PostDetailView.
let lokipsCommonEmojis = ["😀","😂","🥰","😎","🤔","👍","🙏","🔥","🎉","❤️","💯","🚀","✨","👀","😅","🤯","💪","🙌","👏","😍"]

struct ComposePostView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.feedStore) private var feedStore
    @Environment(\.authStore) private var authStore

    /// If set, the post is scoped to this club. Backend filters club posts
    /// out of the main feeds, so we skip the feedStore.prepend in this case.
    var clubId: String?

    /// Optional callback fired after a successful post. Used by ClubDetailView
    /// to insert the new post into its local list without round-tripping
    /// through the global FeedStore.
    var onPosted: ((Post) -> Void)?

    /// An additional post chained onto the head — mirrors web `threadPosts`.
    private struct ThreadPost: Identifiable {
        let id = UUID()
        var content: String = ""
    }

    @State private var text: String = ""
    @State private var isSubmitting: Bool = false
    @State private var attachedImage: UIImage?
    @State private var uploadingImage: Bool = false
    @State private var uploadedImageURL: String?
    @State private var pickerItem: PhotosPickerItem?
    @State private var videoPickerItem: PhotosPickerItem?
    @State private var uploadedVideoURL: String?
    @State private var uploadingVideo: Bool = false
    @State private var error: String?
    @State private var replyPermission: ReplyPermission = .everyone
    @State private var showCodeEditor = false
    @State private var codeText = ""
    @State private var codeLang = "swift"

    // Schedule (sent as `scheduledAt` epoch-millis UTC) / location (client-only).
    @State private var scheduledAt: Int64?
    @State private var showSchedule = false
    @State private var location: String?
    @State private var showLocationAlert = false
    @State private var locationDraft = ""

    // Thread posts — up to 10 total per thread (head + 9).
    @State private var threadPosts: [ThreadPost] = []
    private let maxThreadPosts = 9

    private let postService = PostService()
    private let uploadService = UploadService()

    private let charLimit: Int = 5000
    /// Keep in sync with the backend multipart fileSize cap.
    private let maxVideoBytes = 50 * 1024 * 1024

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .top, spacing: 10) {
                    UserAvatar(
                        name: authStore.user?.name ?? "?",
                        imageURL: authStore.user?.avatar
                    )

                    ZStack(alignment: .topLeading) {
                        if text.isEmpty {
                            Text("What's happening?")
                                .font(LokipsFont.sans(17))
                                .foregroundStyle(.lokipsMuted)
                                .allowsHitTesting(false)
                        }
                        TextField("", text: $text, axis: .vertical)
                            .font(LokipsFont.sans(17))
                            .foregroundStyle(.lokipsInk)
                            .lineLimit(6, reservesSpace: true)
                    }
                }

                // Thread posts — chained "add another post" rows.
                ForEach(Array(threadPosts.enumerated()), id: \.element.id) { index, threadPost in
                    Divider().overlay(Color.lokipsBorder.opacity(0.5))
                    HStack(alignment: .top, spacing: 10) {
                        UserAvatar(
                            name: authStore.user?.name ?? "?",
                            imageURL: authStore.user?.avatar
                        )
                        ZStack(alignment: .topLeading) {
                            if threadPost.content.isEmpty {
                                Text("Post \(index + 2) of thread...")
                                    .font(LokipsFont.sans(17))
                                    .foregroundStyle(.lokipsMuted)
                                    .allowsHitTesting(false)
                            }
                            TextField("", text: threadPostBinding(threadPost.id), axis: .vertical)
                                .font(LokipsFont.sans(17))
                                .foregroundStyle(.lokipsInk)
                                .lineLimit(4, reservesSpace: true)
                        }
                        Button {
                            threadPosts.removeAll { $0.id == threadPost.id }
                        } label: {
                            Image(systemName: "xmark")
                                .font(.system(size: 13))
                                .foregroundStyle(.lokipsMuted)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Remove thread post")
                    }
                }

                if let image = attachedImage {
                    ZStack(alignment: .topTrailing) {
                        Image(uiImage: image)
                            .resizable()
                            .scaledToFill()
                            .frame(maxWidth: .infinity, maxHeight: 240)
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                            .overlay(
                                Group {
                                    if uploadingImage {
                                        Color.black.opacity(0.4)
                                        ProgressView().tint(.white)
                                    }
                                }
                                .clipShape(RoundedRectangle(cornerRadius: 12))
                            )
                        Button {
                            attachedImage = nil
                            uploadedImageURL = nil
                        } label: {
                            Image(systemName: "xmark")
                                .font(LokipsFont.sans(12, .bold))
                                .foregroundStyle(.white)
                                .padding(6)
                                .background(.black.opacity(0.6))
                                .clipShape(Circle())
                        }
                        .padding(8)
                    }
                }

                if let error {
                    Text(error)
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsError)
                }

                Divider().overlay(Color.lokipsBorder).padding(.vertical, 4)

                // Composer toolbar (web InlinePostCreator): media · poll ·
                // thread · emoji · schedule · location · code.
                HStack(spacing: 16) {
                    PhotosPicker(selection: $pickerItem, matching: .images, photoLibrary: .shared()) {
                        Image(systemName: "photo").font(.system(size: 18)).foregroundStyle(.lokipsBlue)
                    }
                    PhotosPicker(selection: $videoPickerItem, matching: .videos, photoLibrary: .shared()) {
                        if uploadingVideo { ProgressView().scaleEffect(0.8) }
                        else {
                            Image(systemName: uploadedVideoURL != nil ? "video.fill" : "video")
                                .font(.system(size: 18)).foregroundStyle(.lokipsBlue)
                        }
                    }
                    toolbarIcon("chart.bar.xaxis") { comingSoon("Polls") }
                    toolbarIcon("plus") { addThreadPost() }
                    Menu {
                        ForEach(lokipsCommonEmojis, id: \.self) { e in Button(e) { text += e } }
                    } label: {
                        Image(systemName: "face.smiling").font(.system(size: 18)).foregroundStyle(.lokipsBlue)
                    }
                    // Calendar icon is filled while a schedule is set.
                    toolbarIcon(scheduledAt != nil ? "calendar.circle.fill" : "calendar") { showSchedule = true }
                    toolbarIcon(location != nil ? "mappin.circle.fill" : "mappin.and.ellipse") {
                        locationDraft = location ?? ""
                        showLocationAlert = true
                    }
                    toolbarIcon("chevron.left.forwardslash.chevron.right") { showCodeEditor = true }
                    Spacer()
                }

                // Scheduled / location chips.
                if let scheduledAt {
                    HStack(spacing: 8) {
                        Image(systemName: "calendar").font(.system(size: 13)).foregroundStyle(.lokipsBlue)
                        Text("Scheduled for \(formatScheduledAt(scheduledAt))")
                            .font(LokipsFont.sans(14))
                            .foregroundStyle(.lokipsBlue)
                        Spacer()
                        Button {
                            self.scheduledAt = nil
                        } label: {
                            Image(systemName: "xmark").font(.system(size: 12)).foregroundStyle(.lokipsBlue)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Remove schedule")
                    }
                }
                if let location {
                    HStack(spacing: 8) {
                        Image(systemName: "mappin.and.ellipse").font(.system(size: 13)).foregroundStyle(.lokipsBlue)
                        Text(location)
                            .font(LokipsFont.sans(14))
                            .foregroundStyle(.lokipsBlue)
                        Spacer()
                        Button {
                            self.location = nil
                        } label: {
                            Image(systemName: "xmark").font(.system(size: 12)).foregroundStyle(.lokipsBlue)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Remove location")
                    }
                }

                HStack {
                    Menu {
                        Picker("Who can reply?", selection: $replyPermission) {
                            Label("Everyone", systemImage: "globe").tag(ReplyPermission.everyone)
                            Label("People you follow", systemImage: "person.2").tag(ReplyPermission.following)
                            Label("Mentioned only", systemImage: "at").tag(ReplyPermission.mentioned)
                            Label("Verified only", systemImage: "checkmark.seal").tag(ReplyPermission.verified)
                        }
                    } label: {
                        HStack(spacing: 4) {
                            Image(systemName: replyPermissionIcon)
                            Text(replyPermissionLabel).font(LokipsFont.sans(13, .semibold))
                        }
                        .foregroundStyle(.lokipsBlue)
                    }
                    Spacer()
                    Text("\(text.count)/\(charLimit)")
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(text.count > charLimit ? .lokipsError : .lokipsMuted)
                }
            }
            .padding(16)
        }
        .background(Color.lokipsBackground.ignoresSafeArea())
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button { dismiss() } label: {
                    Image(systemName: "xmark").foregroundStyle(.lokipsInk)
                }
            }
            ToolbarItem(placement: .principal) {
                Image("LokipsLogo").resizable().scaledToFill()
                    .frame(width: 30, height: 30).clipShape(Circle())
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task { await submit() }
                } label: {
                    Group {
                        if isSubmitting {
                            ProgressView().tint(.white)
                        } else {
                            Text(threadPosts.isEmpty ? "Post" : "Post All")
                                .font(LokipsFont.sans(15, .bold)).foregroundStyle(.white)
                        }
                    }
                    .padding(.horizontal, 18)
                    .padding(.vertical, 7)
                    .background(canSubmit ? Color.lokipsBlue : Color.lokipsBlueDisabled)
                    .clipShape(Capsule())
                }
                .disabled(!canSubmit || isSubmitting)
            }
        }
        .onChange(of: pickerItem) { _, newValue in
            Task { await loadPickedImage(newValue) }
        }
        .onChange(of: videoPickerItem) { _, newValue in
            Task { await loadPickedVideo(newValue) }
        }
        .sheet(isPresented: $showCodeEditor) {
            CodeEditorSheet(language: $codeLang, code: $codeText) {
                text += "\n```\(codeLang)\n\(codeText)\n```\n"
                codeText = ""
            }
        }
        .sheet(isPresented: $showSchedule) {
            SchedulePostDialog(initialMillis: scheduledAt) { millis in
                scheduledAt = millis
            }
            .presentationDetents([.medium])
        }
        .alert("Add location", isPresented: $showLocationAlert) {
            TextField("Where are you?", text: $locationDraft)
            Button("Add") {
                let trimmed = locationDraft.trimmingCharacters(in: .whitespacesAndNewlines)
                location = trimmed.isEmpty ? nil : trimmed
            }
            Button("Cancel", role: .cancel) {}
        }
    }

    /// Binding into `threadPosts` by stable id (index bindings break on remove).
    private func threadPostBinding(_ id: UUID) -> Binding<String> {
        Binding(
            get: { threadPosts.first(where: { $0.id == id })?.content ?? "" },
            set: { newValue in
                if let i = threadPosts.firstIndex(where: { $0.id == id }) {
                    threadPosts[i].content = newValue
                }
            }
        )
    }

    private func toolbarIcon(_ name: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: name).font(.system(size: 18)).foregroundStyle(.lokipsBlue)
        }
    }

    private func comingSoon(_ feature: String) {
        ToastCenter.shared.show("\(feature) coming soon", systemImage: "sparkles", tint: .lokipsBlue)
    }

    // MARK: - Computed

    private var canSubmit: Bool {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard text.count <= charLimit else { return false }
        return !trimmed.isEmpty || attachedImage != nil || uploadedVideoURL != nil
    }

    private var replyPermissionIcon: String {
        switch replyPermission {
        case .everyone:   return "globe"
        case .following:  return "person.2"
        case .mentioned:  return "at"
        case .verified:   return "checkmark.seal"
        }
    }

    private var replyPermissionLabel: String {
        switch replyPermission {
        case .everyone:   return "Everyone"
        case .following:  return "Following"
        case .mentioned:  return "Mentioned"
        case .verified:   return "Verified"
        }
    }

    // MARK: - Thread posts (mirror InlinePostCreator add/remove logic)

    private func addThreadPost() {
        if threadPosts.isEmpty && text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return }
        if let last = threadPosts.last,
           last.content.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return }
        guard threadPosts.count < maxThreadPosts else { return }
        threadPosts.append(ThreadPost())
    }

    // MARK: - Actions

    private func loadPickedImage(_ item: PhotosPickerItem?) async {
        guard let item else { return }
        if let data = try? await item.loadTransferable(type: Data.self),
           let img = UIImage(data: data) {
            attachedImage = img
            await uploadImage(img)
        }
    }

    private func loadPickedVideo(_ item: PhotosPickerItem?) async {
        guard let item else { return }
        uploadingVideo = true
        defer { uploadingVideo = false }
        do {
            guard let data = try await item.loadTransferable(type: Data.self) else { return }
            // Reject oversize videos up front instead of uploading for minutes
            // only to have the server truncate + reject them.
            guard data.count <= maxVideoBytes else {
                error = "Video is too large (max \(maxVideoBytes / (1024 * 1024)) MB)."
                videoPickerItem = nil
                return
            }
            let resp = try await uploadService.upload(data: data, filename: "clip.mp4", mime: "video/mp4")
            uploadedVideoURL = resp.url
            // A post carries one media kind; choosing a video clears any image.
            attachedImage = nil
            uploadedImageURL = nil
        } catch let err as APIError {
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func uploadImage(_ image: UIImage) async {
        uploadingImage = true
        defer { uploadingImage = false }
        do {
            let response = try await uploadService.uploadImage(image)
            uploadedImageURL = response.url
        } catch let err as APIError {
            error = err.errorDescription
            attachedImage = nil
        } catch {
            self.error = error.localizedDescription
            attachedImage = nil
        }
    }

    private func submit() async {
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }

        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        let media: [String]? = uploadedVideoURL.map { [$0] } ?? uploadedImageURL.map { [$0] }
        let mediaType: PostMediaType? = uploadedVideoURL != nil ? .video : (attachedImage != nil ? .image : nil)
        let threadContents = threadPosts
            .map { $0.content.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        let payload = CreatePostPayload(
            content: trimmed,
            media: media,
            mediaType: mediaType,
            clubId: clubId,
            isThreadHead: threadContents.isEmpty ? nil : true,
            replyPermission: replyPermission,
            scheduledAt: scheduledAt
        )

        do {
            let post = try await postService.create(payload)

            // Chain the remaining thread posts onto the head. A scheduled head
            // schedules its continuation for the same instant, so no part of
            // the thread leaks into feeds before the head is live.
            let threadId = post.threadId ?? post.id
            var parentId = post.id
            for content in threadContents {
                let next = try? await postService.create(CreatePostPayload(
                    content: content,
                    clubId: clubId,
                    threadId: threadId,
                    parentId: parentId,
                    isThreadHead: false,
                    replyPermission: replyPermission,
                    scheduledAt: scheduledAt
                ))
                if let next { parentId = next.id }
            }

            // Don't prepend club posts (filtered out of main feeds) or
            // scheduled posts (not live yet — they'd render as a phantom row).
            if clubId == nil && scheduledAt == nil {
                feedStore.prepend(post)
                // Web parity (`lokips-posts-changed`): let the author's profile
                // prepend this immediately so new posts/videos show up there.
                NotificationCenter.default.post(name: .lokipsPostCreated, object: nil, userInfo: ["post": post])
            }
            onPosted?(post)
            if let scheduledAt {
                ToastCenter.shared.show("Scheduled for \(formatScheduledAt(scheduledAt))", systemImage: "calendar", tint: .lokipsBlue)
            } else {
                ToastCenter.shared.show("Posted", systemImage: "checkmark.circle.fill", tint: .green)
            }
            dismiss()
        } catch let err as APIError {
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// Code-snippet editor — web `CodeEditorModal`. Pick a language, type code, and
/// "Add" inserts a fenced ```code block``` into the post (rendered as a styled
/// block by PostCardView). Also reused by the reply composers in PostDetailView.
struct CodeEditorSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Binding var language: String
    @Binding var code: String
    var onAdd: () -> Void

    private let languages = ["swift", "javascript", "typescript", "python", "java",
        "kotlin", "go", "rust", "cpp", "c", "html", "css", "sql", "bash", "json", "ruby", "php"]

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 12) {
                Menu {
                    ForEach(languages, id: \.self) { l in Button(l) { language = l } }
                } label: {
                    HStack(spacing: 4) {
                        Text(language).font(LokipsFont.sans(14, .semibold))
                        Image(systemName: "chevron.down").font(.system(size: 11))
                    }.foregroundStyle(.lokipsBlue)
                }
                TextEditor(text: $code)
                    .font(.system(.callout, design: .monospaced))
                    .foregroundStyle(.lokipsInk)
                    .scrollContentBackground(.hidden)
                    .padding(10)
                    .frame(maxWidth: .infinity, minHeight: 220, maxHeight: .infinity, alignment: .topLeading)
                    .background(Color.lokipsHover)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                Spacer()
            }
            .padding(16)
            .background(Color.lokipsBackground.ignoresSafeArea())
            .navigationTitle("Code Snippet")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Add") { onAdd(); dismiss() }
                        .bold()
                        .disabled(code.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
    }
}

extension Notification.Name {
    /// Posted by ComposePostView after a post is created. ProfileView listens
    /// and prepends the new post to the author's own profile feed — mirrors the
    /// web's `lokips-posts-changed` event so posts/videos appear without reload.
    static let lokipsPostCreated = Notification.Name("LokipsPostCreated")
}

#Preview {
    NavigationStack { ComposePostView() }
        .environment(\.authStore, AuthStore())
        .environment(\.feedStore, FeedStore())
}
