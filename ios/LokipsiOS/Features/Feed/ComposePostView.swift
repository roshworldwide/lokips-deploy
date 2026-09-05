import SwiftUI
#if canImport(UIKit)
import PhotosUI
import UniformTypeIdentifiers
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
    /// Local preview of the picked video while it uploads, so the composer can
    /// show a preview + spinner instead of the selection appearing to vanish
    /// (Android `attachedVideoUri`). The flag flips on the moment the clip is
    /// picked; the still frame lands once the movie data is decoded.
    @State private var hasAttachedVideo: Bool = false
    @State private var attachedVideoPoster: UIImage?
    @State private var error: String?
    @State private var replyPermission: ReplyPermission = .everyone
    @State private var showEmoji = false
    @State private var showCodeEditor = false
    @State private var codeText = ""
    @State private var codeLang = "swift"

    /// Issue 2 (client 2026-08-18): after a PhotosPicker round-trip the caption
    /// editor has never been first responder, so nothing focused it. This lets
    /// (a) a tap anywhere in the writing area and (b) a completed media pick
    /// hand the keyboard to the caption.
    @FocusState private var editorFocused: Bool
    /// Poll options while composing. Empty = no poll on this post; the button
    /// seeds two blank rows (client 2026-08-21, issue 5 — it used to raise a
    /// "coming soon" toast, which read as an unresponsive button).
    @State private var pollOptions: [String] = []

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
                                // Match the TextEditor's internal text insets
                                // (8pt top, 5pt line-fragment padding).
                                .padding(.top, 8)
                                .padding(.leading, 5)
                                .allowsHitTesting(false)
                        }
                        // A UITextView-backed TextEditor, NOT TextField(axis:
                        // .vertical): the vertical TextField re-measures the
                        // WHOLE string on every keystroke and — once the draft
                        // outgrows its 6-line window — fights the outer
                        // ScrollView for drag gestures, which is what froze
                        // the composer past ~1500 chars (issue 3). Scrolling
                        // is disabled so the editor GROWS with its content and
                        // the outer ScrollView stays the only scroll owner;
                        // UITextView lays out only the changed line.
                        TextEditor(text: $text)
                            .font(LokipsFont.sans(17))
                            .foregroundStyle(.lokipsInk)
                            .scrollContentBackground(.hidden)
                            .scrollDisabled(true)
                            .focused($editorFocused)
                            .frame(maxWidth: .infinity, minHeight: 140, alignment: .topLeading)
                    }
                    // NO tap gesture here. One used to sit over this area to
                    // force focus, left over from when the input was a
                    // TextField(axis: .vertical) whose tappable area was only
                    // its text line(s). The editor is now a TextEditor filling
                    // the whole 140pt frame, so it takes taps natively — and
                    // the gesture was SWALLOWING them: tapping mid-text never
                    // moved the caret (users had to backspace all the way back
                    // to a typo) and the tap that raises Paste never landed
                    // (client 2026-08-21, issue 3).
                }

                // Thread posts — chained "add another post" rows.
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
                            // Same growing TextEditor as the main editor
                            // (issue 3) — its whole frame is tappable, so
                            // these rows need no extra tap target.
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
                            // scaledToFill can draw (and hit-test) outside its
                            // frame — keep it off the editor area (issue 2).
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

                // Picked video (Android ComposePostScreen.kt:283-313). The still
                // is the clip's first frame; the play glyph marks it as a video,
                // and the scrim + spinner cover it while the upload runs.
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
                        // The scaledToFill poster can draw (and hit-test)
                        // outside the 240pt frame — keep it off the editor.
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
                    // Calendar icon is filled while a schedule is set.
                    toolbarIcon(scheduledAt != nil ? "calendar.circle.fill" : "calendar") { showSchedule = true }
                    toolbarIcon(location != nil ? "mappin.circle.fill" : "mappin.and.ellipse") {
                        locationDraft = location ?? ""
                        showLocationAlert = true
                    }
                    toolbarIcon("chevron.left.forwardslash.chevron.right", label: "Code block") { showCodeEditor = true }
                    Spacer()
                }

                // Poll editor — 2-4 options, matching the backend's bounds.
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
                                // Below the floor of 2 the poll is invalid, so
                                // removal is only offered above it.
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
                        // Explicit buttons (not a Picker) so each row can carry
                        // the reference's two-line title + description, and the
                        // globe repeats on every row like Android's single
                        // Icons.Outlined.Public leading icon.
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
            // No title in the composer bar — the references leave it empty
            // (Android `title = {}`); the logo belongs to the feed header only.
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

    /// `label` is the VoiceOver name; without it these read as raw SF Symbol
    /// names ("chart.bar.xaxis"), which is both unusable with VoiceOver and
    /// untestable.
    private func toolbarIcon(_ name: String, label: String? = nil, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: name).font(.system(size: 18)).foregroundStyle(.lokipsBlue)
        }
        .accessibilityLabel(label ?? name)
    }

    private func comingSoon(_ feature: String) {
        ToastCenter.shared.show("\(feature) coming soon", systemImage: "sparkles", tint: .lokipsBlue)
    }

    // MARK: - Computed

    /// Mirrors Android `canSubmit()`: keyed off the UPLOADED urls (never the
    /// local image), and closed while either upload is in flight — otherwise a
    /// post can go out claiming media it doesn't have.
    private var canSubmit: Bool {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard text.count <= charLimit else { return false }
        guard !uploadingImage && !uploadingVideo else { return false }
        return !trimmed.isEmpty || uploadedImageURL != nil || uploadedVideoURL != nil
    }

    /// Trigger copy for the reply-audience row (Android `replyPermissionTriggerLabel`).
    private var replyPermissionLabel: String {
        switch replyPermission {
        case .everyone:   return "Everyone can reply"
        case .following:  return "People you follow"
        case .mentioned:  return "Only people you mention"
        case .verified:   return "Verified accounts only"
        }
    }

    /// Menu-row title (Android `replyPermissionOptionTitle`).
    private func replyPermissionOptionTitle(_ permission: ReplyPermission) -> String {
        switch permission {
        case .everyone:   return "Everyone"
        case .following:  return "People you follow"
        case .mentioned:  return "Only people you mention"
        case .verified:   return "Verified accounts only"
        }
    }

    /// Menu-row secondary line (Android `replyPermissionOptionDesc`).
    private func replyPermissionOptionDescription(_ permission: ReplyPermission) -> String {
        switch permission {
        case .everyone:   return "Anyone can reply"
        case .following:  return "Only people you follow"
        case .mentioned:  return "Only mentioned users"
        case .verified:   return "Only verified users"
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
            // A post carries one media kind; choosing an image clears any video
            // (Android ComposePostViewModel.kt:103).
            removeVideo()
            // Mirror x.com: after attaching, focus returns to the composer so
            // the keyboard is ready for a caption (issue 2).
            if text.isEmpty { editorFocused = true }
            await uploadImage(img)
        }
    }

    private func loadPickedVideo(_ item: PhotosPickerItem?) async {
        guard let item else { return }
        // Show the picked video immediately (preview + spinner) and clear any
        // image — a post carries one media kind.
        hasAttachedVideo = true
        attachedVideoPoster = nil
        uploadedVideoURL = nil
        attachedImage = nil
        uploadedImageURL = nil
        // Mirror x.com: after attaching, focus returns to the composer so the
        // keyboard is ready for a caption (issue 2).
        if text.isEmpty { editorFocused = true }
        uploadingVideo = true
        defer { uploadingVideo = false }
        do {
            guard let data = try await item.loadTransferable(type: Data.self) else {
                hasAttachedVideo = false
                return
            }
            // Reject oversize videos up front instead of uploading for minutes
            // only to have the server truncate + reject them.
            guard data.count <= maxVideoBytes else {
                error = "Video is too large (max \(maxVideoBytes / (1024 * 1024)) MB)."
                hasAttachedVideo = false
                videoPickerItem = nil
                return
            }
            let ext = item.supportedContentTypes.first?.preferredFilenameExtension ?? "mov"
            let poster = await posterFrame(for: data, fileExtension: ext)
            // The clip may have been removed — or replaced by an image — while
            // the frame was decoding; don't resurrect it.
            guard hasAttachedVideo else { return }
            attachedVideoPoster = poster
            let resp = try await uploadService.upload(data: data, filename: "clip.mp4", mime: "video/mp4")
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

    /// Android `removeVideo()` — detach the clip, its preview and its upload.
    /// Clearing `videoPickerItem` also lets the same clip be re-picked.
    private func removeVideo() {
        hasAttachedVideo = false
        attachedVideoPoster = nil
        uploadedVideoURL = nil
        videoPickerItem = nil
    }

    /// First frame of the picked clip, for the composer preview. The picked
    /// movie only exists as `Data`, so it is staged in a temp file for the same
    /// AVAssetImageGenerator path the feed uses for remote videos.
    private func posterFrame(for data: Data, fileExtension: String) async -> UIImage? {
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("compose-\(UUID().uuidString).\(fileExtension)")
        defer { try? FileManager.default.removeItem(at: url) }
        do {
            try data.write(to: url)
        } catch {
            return nil
        }
        return await PosterFrameCache.image(for: url)
    }

    private func uploadImage(_ image: UIImage) async {
        uploadingImage = true
        defer { uploadingImage = false }
        do {
            let response = try await uploadService.uploadImage(image)
            // The image may have been removed — or replaced by a video — while
            // it uploaded; don't resurrect it.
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
        // Belt and braces (web InlinePostCreator:56-58) — the Post button is
        // already disabled mid-upload, but never publish a draft whose media
        // URL hasn't landed: the attachment would be silently dropped.
        guard !uploadingImage && !uploadingVideo else {
            ToastCenter.shared.show("Media is still uploading.", systemImage: "clock", tint: .lokipsBlue)
            return
        }
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }

        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        // Both derived from the UPLOADED urls, so media and mediaType can never
        // disagree (Android ComposePostViewModel.kt:164-169).
        let media: [String]? = uploadedVideoURL.map { [$0] } ?? uploadedImageURL.map { [$0] }
        let mediaType: PostMediaType? = uploadedVideoURL != nil ? .video : (uploadedImageURL != nil ? .image : nil)
        let threadContents = threadPosts
            .map { $0.content.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        // Blank rows are dropped; fewer than two real options means the user
        // opened the poll editor and left it empty, which is not a poll.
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
            clubId: clubId,
            isThreadHead: threadContents.isEmpty ? nil : true,
            replyPermission: replyPermission,
            scheduledAt: scheduledAt,
            poll: filledPollOptions.count >= 2 ? filledPollOptions : nil
        )

        do {
            let post = try await postService.create(payload)
            // Spec vocabulary is text / image / video / quote. iOS compose has
            // no quote surface, so that value is unreachable here by design
            // rather than by omission.
            let postType: String = mediaType == .video ? "video" : (mediaType == .image ? "image" : "text")
            await Analytics.shared.track(.postCreated, ["type": .string(postType)])
            if let clubId {
                await Analytics.shared.track(.clubPostCreated, ["club_id": .string(clubId)])
            }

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

/// The 20 shared emoji laid out 5 per row (Android ComposePostScreen.kt:329-341
/// chunks them into four rows of five at 22sp with 8dp of tap padding) instead
/// of one long scrolling menu.
///
/// PARITY-NOTE: the reply composers in PostDetailView.swift still render
/// `lokipsCommonEmojis` as a vertical `Menu`; that file belongs to another
/// batch, so it should adopt this grid the same way (a `toolbarIcon` +
/// `.popover` hosting `LokipsEmojiGrid`).
struct LokipsEmojiGrid: View {
    var onPick: (String) -> Void

    /// A 22pt glyph with 8pt of tap padding on every side.
    private let cell: CGFloat = 38
    private let spacing: CGFloat = 8

    var body: some View {
        LazyVGrid(
            columns: Array(repeating: GridItem(.fixed(cell), spacing: spacing), count: 5),
            spacing: spacing
        ) {
            ForEach(lokipsCommonEmojis, id: \.self) { e in
                // Picking does NOT dismiss — the reference menu also stays open
                // so several emoji can be tapped in a row.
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
