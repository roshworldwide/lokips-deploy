import SwiftUI
#if canImport(UIKit)
import PhotosUI
import UniformTypeIdentifiers
import AVFoundation
#endif

let lokipsCommonEmojis = ["😀","😂","🥰","😎","🤔","👍","🙏","🔥","🎉","❤️","💯","🚀","✨","👀","😅","🤯","💪","🙌","👏","😍"]

struct ComposePostView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.feedStore) private var feedStore
    @Environment(\.authStore) private var authStore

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
    @State private var hasAttachedVideo: Bool = false
    @State private var attachedVideoPoster: UIImage?
    @State private var error: String?
    @State private var replyPermission: ReplyPermission = .everyone
    @State private var showEmoji = false
    @State private var showCodeEditor = false
    @State private var codeText = ""
    @State private var codeLang = "swift"

    @FocusState private var editorFocused: Bool
    @State private var pollOptions: [String] = []

    @State private var scheduledAt: Int64?
    @State private var showSchedule = false
    @State private var location: String?
    @State private var showLocationAlert = false
    @State private var locationDraft = ""

    @State private var threadPosts: [ThreadPost] = []
    private let maxThreadPosts = 9

    private let postService = PostService()
    private let uploadService = UploadService()

    private let charLimit: Int = 5000
    private let maxVideoBytes = 200 * 1024 * 1024

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .top, spacing: 12) {
                    UserAvatar(
                        name: authStore.user?.name ?? "?",
                        imageURL: authStore.user?.avatar,
                        size: 48
                    )

                    ZStack(alignment: .topLeading) {
                        if text.isEmpty {
                            Text("What's going on?")
                                .font(LokipsFont.sans(17))
                                .foregroundStyle(.lokipsMuted)
                                .padding(.top, 8)
                                .padding(.leading, 5)
                                .allowsHitTesting(false)
                        }
                        TextEditor(text: $text)
                            .font(LokipsFont.sans(17))
                            .foregroundStyle(.lokipsInk)
                            .scrollContentBackground(.hidden)
                            .scrollDisabled(true)
                            .focused($editorFocused)
                            .frame(maxWidth: .infinity, minHeight: 140, alignment: .topLeading)
                    }
                }

                ForEach(Array(threadPosts.enumerated()), id: \.element.id) { index, threadPost in
                    Divider().overlay(Color.lokipsBorder.opacity(0.5))
                    HStack(alignment: .top, spacing: 12) {
                        UserAvatar(
                            name: authStore.user?.name ?? "?",
                            imageURL: authStore.user?.avatar,
                            size: 48
                        )
                        ZStack(alignment: .topLeading) {
                            if threadPost.content.isEmpty {
                                Text("Post \(index + 2) of thread...")
                                    .font(LokipsFont.sans(17))
                                    .foregroundStyle(.lokipsMuted)
                                    .padding(.top, 8)
                                    .padding(.leading, 5)
                                    .allowsHitTesting(false)
                            }
                            TextEditor(text: threadPostBinding(threadPost.id))
                                .font(LokipsFont.sans(17))
                                .foregroundStyle(.lokipsInk)
                                .scrollContentBackground(.hidden)
                                .scrollDisabled(true)
                                .frame(maxWidth: .infinity, minHeight: 100, alignment: .topLeading)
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
                            .clipped()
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

                if hasAttachedVideo {
                    ZStack(alignment: .topTrailing) {
                        ZStack {
                            Color.black
                            if let poster = attachedVideoPoster {
                                Image(uiImage: poster)
                                    .resizable()
                                    .scaledToFill()
                            }
                            if uploadingVideo {
                                Color.black.opacity(0.4)
                                ProgressView().tint(.white)
                            } else {
                                Image(systemName: "play.circle.fill")
                                    .font(.system(size: 48))
                                    .foregroundStyle(.white.opacity(0.9))
                            }
                        }
                        .frame(maxWidth: .infinity)
                        .frame(height: 240)
                        .clipped()
                        .clipShape(RoundedRectangle(cornerRadius: 12))

                        Button {
                            removeVideo()
                        } label: {
                            Image(systemName: "xmark")
                                .font(LokipsFont.sans(12, .bold))
                                .foregroundStyle(.white)
                                .padding(6)
                                .background(.black.opacity(0.6))
                                .clipShape(Circle())
                        }
                        .padding(8)
                        .accessibilityLabel("Remove video")
                    }
                }

                if let error {
                    Text(error)
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsError)
                }

                Divider().overlay(Color.lokipsBorder).padding(.vertical, 4)

                HStack(spacing: 16) {
                    PhotosPicker(selection: $pickerItem, matching: .images, photoLibrary: .shared()) {
                        Image(systemName: "photo").font(.system(size: 18)).foregroundStyle(.lokipsBlue)
                    }
                    PhotosPicker(selection: $videoPickerItem, matching: .videos, photoLibrary: .shared()) { [uploadingVideo, uploadedVideoURL] in
                        if uploadingVideo { ProgressView().scaleEffect(0.8) }
                        else {
                            Image(systemName: uploadedVideoURL != nil ? "video.fill" : "video")
                                .font(.system(size: 18)).foregroundStyle(.lokipsBlue)
                        }
                    }
                    toolbarIcon(pollOptions.isEmpty ? "chart.bar.xaxis" : "chart.bar.xaxis.ascending",
                                label: "Poll") {
                        if pollOptions.isEmpty {
                            pollOptions = ["", ""]
                        } else {
                            pollOptions = []
                        }
                    }
                    toolbarIcon("plus", label: "Add another post") { addThreadPost() }
                    toolbarIcon("face.smiling", label: "Emoji") { showEmoji = true }
                        .popover(isPresented: $showEmoji) {
                            LokipsEmojiGrid { e in text += e }
                                .presentationCompactAdaptation(.popover)
                        }
                    toolbarIcon(scheduledAt != nil ? "calendar.circle.fill" : "calendar") { showSchedule = true }
                    toolbarIcon(location != nil ? "mappin.circle.fill" : "mappin.and.ellipse") {
                        locationDraft = location ?? ""
                        showLocationAlert = true
                    }
                    toolbarIcon("chevron.left.forwardslash.chevron.right", label: "Code block") { showCodeEditor = true }
                    Spacer()
                }

                if !pollOptions.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        ForEach(pollOptions.indices, id: \.self) { i in
                            HStack(spacing: 8) {
                                TextField("Option \(i + 1)", text: Binding(
                                    get: { i < pollOptions.count ? pollOptions[i] : "" },
                                    set: { if i < pollOptions.count { pollOptions[i] = $0 } }
                                ))
                                .font(LokipsFont.sans(15))
                                .padding(.horizontal, 12).padding(.vertical, 10)
                                .background(Color.lokipsHover)
                                .clipShape(RoundedRectangle(cornerRadius: 10))
                                if pollOptions.count > 2 {
                                    Button {
                                        pollOptions.remove(at: i)
                                    } label: {
                                        Image(systemName: "minus.circle.fill")
                                            .foregroundStyle(.lokipsMuted)
                                    }
                                    .buttonStyle(.plain)
                                    .accessibilityLabel("Remove option \(i + 1)")
                                }
                            }
                        }
                        HStack {
                            if pollOptions.count < 4 {
                                Button { pollOptions.append("") } label: {
                                    Label("Add option", systemImage: "plus")
                                        .font(LokipsFont.sans(13, .semibold))
                                }
                                .buttonStyle(.plain)
                                .foregroundStyle(Color.lokipsBlue)
                            }
                            Spacer()
                            Button("Remove poll") { pollOptions = [] }
                                .font(LokipsFont.sans(13))
                                .foregroundStyle(.lokipsMuted)
                        }
                    }
                    .padding(12)
                    .background(Color.lokipsSurface)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
                }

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
                        ForEach(ReplyPermission.allCases, id: \.self) { permission in
                            Button {
                                replyPermission = permission
                            } label: {
                                Text(replyPermissionOptionTitle(permission))
                                Text(replyPermissionOptionDescription(permission))
                                Image(systemName: "globe")
                            }
                        }
                    } label: {
                        HStack(spacing: 4) {
                            Image(systemName: "globe")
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
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task { await submit() }
                } label: {
                    Group {
                        if isSubmitting {
                            ProgressView().tint(.white)
                        } else {
                            Text(threadPosts.isEmpty ? "Post" : "Post All")
                                .font(LokipsFont.sans(14, .semibold)).foregroundStyle(.white)
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 6)
                    .background(canSubmit ? Color.lokipsBlue : Color.lokipsBlueDisabled)
                    .clipShape(Capsule())
                }
                .disabled(!canSubmit || isSubmitting)
            }
        }
        // Opens ready to type: the cursor is in the post, not behind a tap
        // on "What's going on?".
        .onAppear { focusEditor() }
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

    private func toolbarIcon(_ name: String, label: String? = nil, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: name).font(.system(size: 18)).foregroundStyle(.lokipsBlue)
        }
        .accessibilityLabel(label ?? name)
    }

    /// Puts the cursor in the post's text. Focus asked for while this sheet
    /// is still sliding up — or while the photo picker over it is still
    /// sliding away — doesn't reliably take, and asked for under the picker
    /// it can leave the editor marked focused with no keyboard attached, so
    /// typing and paste do nothing while the pick uploads. So it waits the
    /// slide out first, and refocuses after every pick so the post stays
    /// editable while its media uploads.
    private func focusEditor() {
        Task {
            try? await Task.sleep(for: .milliseconds(500))
            editorFocused = true
        }
    }

    private func comingSoon(_ feature: String) {
        ToastCenter.shared.show("\(feature) coming soon", systemImage: "sparkles", tint: .lokipsBlue)
    }

    private var canSubmit: Bool {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard text.count <= charLimit else { return false }
        guard !uploadingImage && !uploadingVideo else { return false }
        return !trimmed.isEmpty || uploadedImageURL != nil || uploadedVideoURL != nil
    }

    private var replyPermissionLabel: String {
        switch replyPermission {
        case .everyone:   return "Everyone can reply"
        case .following:  return "People you follow"
        case .mentioned:  return "Only people you mention"
        case .verified:   return "Verified accounts only"
        }
    }

    private func replyPermissionOptionTitle(_ permission: ReplyPermission) -> String {
        switch permission {
        case .everyone:   return "Everyone"
        case .following:  return "People you follow"
        case .mentioned:  return "Only people you mention"
        case .verified:   return "Verified accounts only"
        }
    }

    private func replyPermissionOptionDescription(_ permission: ReplyPermission) -> String {
        switch permission {
        case .everyone:   return "Anyone can reply"
        case .following:  return "Only people you follow"
        case .mentioned:  return "Only mentioned users"
        case .verified:   return "Only verified users"
        }
    }

    private func addThreadPost() {
        if threadPosts.isEmpty && text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return }
        if let last = threadPosts.last,
           last.content.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return }
        guard threadPosts.count < maxThreadPosts else { return }
        threadPosts.append(ThreadPost())
    }

    private func loadPickedImage(_ item: PhotosPickerItem?) async {
        guard let item else { return }
        if let data = try? await item.loadTransferable(type: Data.self),
           let img = UIImage(data: data) {
            attachedImage = img
            removeVideo()
            focusEditor()
            await uploadImage(img)
        }
    }

    private func loadPickedVideo(_ item: PhotosPickerItem?) async {
        guard let item else { return }
        hasAttachedVideo = true
        attachedVideoPoster = nil
        uploadedVideoURL = nil
        attachedImage = nil
        uploadedImageURL = nil
        focusEditor()
        uploadingVideo = true
        defer { uploadingVideo = false }
        do {
            guard let data = try await item.loadTransferable(type: Data.self) else {
                hasAttachedVideo = false
                return
            }
            guard data.count <= maxVideoBytes else {
                error = "Video is too large (max \(maxVideoBytes / (1024 * 1024)) MB)."
                hasAttachedVideo = false
                videoPickerItem = nil
                return
            }
            let ext = item.supportedContentTypes.first?.preferredFilenameExtension ?? "mov"
            let local = await MediaScratchFile.write(data, fileExtension: ext)
            defer { MediaScratchFile.remove(local) }
            var poster: UIImage?
            if let local { poster = await PosterFrameCache.image(for: local) }
            guard hasAttachedVideo else { return }
            attachedVideoPoster = poster
            // `uploadVideo` measures the clip (rotated to how it displays) so
            // the post is saved with its shape: every card and the Clips
            // player then take their final shape before the video loads.
            let resp = try await uploadService.uploadVideo(
                data: data, filename: "clip.mp4", mime: "video/mp4",
                asset: local.map { AVURLAsset(url: $0) }
            )
            guard hasAttachedVideo else { return }
            uploadedVideoURL = resp.url
        } catch let err as APIError {
            error = err.errorDescription
            hasAttachedVideo = false
        } catch {
            self.error = error.localizedDescription
            hasAttachedVideo = false
        }
    }

    private func removeVideo() {
        hasAttachedVideo = false
        attachedVideoPoster = nil
        uploadedVideoURL = nil
        videoPickerItem = nil
    }

    private func uploadImage(_ image: UIImage) async {
        uploadingImage = true
        defer { uploadingImage = false }
        do {
            let response = try await uploadService.uploadImage(image)
            guard attachedImage != nil else { return }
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
        guard !uploadingImage && !uploadingVideo else {
            ToastCenter.shared.show("Media is still uploading.", systemImage: "clock", tint: .lokipsBlue)
            return
        }
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }

        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        let media: [String]? = uploadedVideoURL.map { [$0] } ?? uploadedImageURL.map { [$0] }
        let mediaType: PostMediaType? = uploadedVideoURL != nil ? .video : (uploadedImageURL != nil ? .image : nil)
        let threadContents = threadPosts
            .map { $0.content.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        let filledPollOptions = pollOptions
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        if !pollOptions.isEmpty && filledPollOptions.count < 2 {
            error = "A poll needs at least two options."
            return
        }
        let payload = CreatePostPayload(
            content: trimmed,
            media: media,
            mediaType: mediaType,
            isThreadHead: threadContents.isEmpty ? nil : true,
            replyPermission: replyPermission,
            scheduledAt: scheduledAt,
            poll: filledPollOptions.count >= 2 ? filledPollOptions : nil
        )

        do {
            let post = try await postService.create(payload)
            let postType: String = mediaType == .video ? "video" : (mediaType == .image ? "image" : "text")
            await Analytics.shared.track(.postCreated, ["type": .string(postType)])

            let threadId = post.threadId ?? post.id
            var parentId = post.id
            for content in threadContents {
                let next = try? await postService.create(CreatePostPayload(
                    content: content,
                    threadId: threadId,
                    parentId: parentId,
                    isThreadHead: false,
                    replyPermission: replyPermission,
                    scheduledAt: scheduledAt
                ))
                if let next { parentId = next.id }
            }

            if scheduledAt == nil {
                // A confirmation echo, deliberately outside the server's 20-post
                // feed (which never has the viewer's own posts): it sits on top
                // until the next refresh replaces the feed.
                feedStore.prepend(post)
                NotificationCenter.default.post(name: .lokipsPostCreated, object: nil, userInfo: ["post": post])
            }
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

struct LokipsEmojiGrid: View {
    var onPick: (String) -> Void

    private let cell: CGFloat = 38
    private let spacing: CGFloat = 8

    var body: some View {
        LazyVGrid(
            columns: Array(repeating: GridItem(.fixed(cell), spacing: spacing), count: 5),
            spacing: spacing
        ) {
            ForEach(lokipsCommonEmojis, id: \.self) { e in
                Button {
                    onPick(e)
                } label: {
                    Text(e).font(.system(size: 22)).frame(width: cell, height: cell)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(8)
        .frame(width: 5 * cell + 4 * spacing + 16)
    }
}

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
    static let lokipsPostCreated = Notification.Name("LokipsPostCreated")
}

#Preview {
    NavigationStack { ComposePostView() }
        .environment(\.authStore, AuthStore())
        .environment(\.feedStore, FeedStore())
}
