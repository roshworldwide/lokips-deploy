import SwiftUI

/// Send video / Send post — §1 of "Lokips — Send video & inbox share (v2)".
///
/// The default state: header, a media-ONLY preview, then search + people list +
/// optional message. Deliberately absent, because the spec calls them out:
/// there is no "Shared from @handle" line and no caption under the preview. The
/// handle and the media type live ON the media as overlays instead.
///
/// §2 (hiding the preview when search takes focus) is not implemented here yet.
/// Android must match this screen exactly — see `SendPostScreen.kt`.
struct SendPostView: View {
    let postId: String
    let mediaURL: URL?
    let isVideo: Bool
    let authorHandle: String
    let authorAvatarURL: URL?

    @Environment(\.dismiss) private var dismiss

    /// The product cap: a share goes to at most five people at once.
    private static let maxRecipients = 5

    @State private var query = ""
    @State private var recipients: [ShareRecipient] = []
    @State private var selected: [String] = []
    @State private var nextCursor: String?
    @State private var loading = false
    @State private var loadedOnce = false
    @State private var note = ""
    @State private var sending = false
    @State private var errorText: String?
    @State private var copied = false
    /// §2: focusing search takes the preview off the page entirely so the list
    /// has room. Driving it from `@FocusState` rather than a tap handler means
    /// dismissing the keyboard any way at all restores the preview.
    @FocusState private var searchFocused: Bool

    private var shareURL: URL { ShareLinks.post(postId) }
    private var atCap: Bool { selected.count >= Self.maxRecipients }

    var body: some View {
        VStack(spacing: 0) {
            header
            if searchFocused {
                // §2: search pinned under the header, list fills the rest and
                // scrolls above the keyboard. No preview, no overlaid row.
                searchField.padding(.top, 8)
                ScrollView { peopleList.padding(.top, 8) }
            } else {
                ScrollView {
                    VStack(spacing: 16) {
                        mediaPreview
                        searchField
                        peopleList
                    }
                    .padding(.top, 12)
                }
            }
            composer
        }
        .animation(.easeInOut(duration: 0.18), value: searchFocused)
        .background(Color.lokipsBackground)
        .navigationBarBackButtonHidden(true)
        // Re-runs whenever the term changes. The debounce lives here rather than
        // in a timer so a cancelled task cancels the pending request too.
        .task(id: query) {
            if loadedOnce {
                try? await Task.sleep(nanoseconds: 300_000_000)
                if Task.isCancelled { return }
            }
            await reload()
        }
        .alert("Couldn't send", isPresented: .constant(errorText != nil)) {
            Button("OK") { errorText = nil }
        } message: {
            Text(errorText ?? "")
        }
    }

    // MARK: - Header
    //
    // Back, title, then Copy link + WhatsApp top-right. §1: "These stay on every
    // state" — they do not depend on the list, so they must survive the §2
    // search-focused state too when that lands.

    private var header: some View {
        HStack(spacing: 12) {
            Button {
                // §2: "Back on this screen … restores the preview." Only the
                // second back actually leaves.
                if searchFocused { searchFocused = false } else { dismiss() }
            } label: {
                Image(systemName: "chevron.left").font(.system(size: 18, weight: .semibold))
            }
            .buttonStyle(.plain)

            Text(isVideo ? "Send video" : "Send post")
                .font(LokipsFont.sans(17, .semibold))

            Spacer()

            Button {
                UIPasteboard.general.string = shareURL.absoluteString
                copied = true
                Haptics.lightTap()
            } label: {
                Image(systemName: copied ? "checkmark" : "link")
                    .font(.system(size: 16, weight: .semibold))
                    .frame(width: 34, height: 34)
                    .background(Color.lokipsHover)
                    .clipShape(Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Copy link")

            Button {
                // Leaves Lokips entirely, so it skips the recipient list and its
                // privacy rules — the spec is explicit that these two buttons do.
                let encoded = shareURL.absoluteString
                    .addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
                if let wa = URL(string: "https://wa.me/?text=\(encoded)") {
                    UIApplication.shared.open(wa)
                }
            } label: {
                Image(systemName: "square.and.arrow.up")
                    .font(.system(size: 16, weight: .semibold))
                    .frame(width: 34, height: 34)
                    .background(Color.green)
                    .foregroundStyle(.white)
                    .clipShape(Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Share to WhatsApp")
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .overlay(alignment: .bottom) { Divider() }
    }

    // MARK: - Media preview
    //
    // The media and nothing else. Both overlays sit ON it: handle pill
    // lower-right, media-type badge upper-right in a small dark circle.

    private var mediaPreview: some View {
        ZStack {
            Color.black
            CachedImage(url: mediaURL) { phase in
                switch phase {
                // Fit, never fill — same rule as the feed (see MediaAspect).
                case .success(let img): img.resizable().scaledToFit()
                default: Color.lokipsHover
                }
            }
            if isVideo {
                Image(systemName: "play.fill")
                    .font(.system(size: 28))
                    .foregroundStyle(.white)
                    .shadow(radius: 4)
            }
        }
        .frame(maxWidth: .infinity)
        .frame(height: 260)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(alignment: .topTrailing) { typeBadge }
        .overlay(alignment: .bottomTrailing) { handlePill }
        .padding(.horizontal, 16)
    }

    private var typeBadge: some View {
        Image(systemName: isVideo ? "video.fill" : "photo.fill")
            .font(.system(size: 12, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: 26, height: 26)
            .background(.black.opacity(0.6))
            .clipShape(Circle())
            .padding(8)
            .accessibilityLabel(isVideo ? "Video" : "Photo")
    }

    private var handlePill: some View {
        HStack(spacing: 5) {
            CachedImage(url: authorAvatarURL) { phase in
                switch phase {
                case .success(let img): img.resizable().scaledToFill()
                default: Color.lokipsHover
                }
            }
            .frame(width: 18, height: 18)
            .clipShape(Circle())
            Text("@\(authorHandle)")
                .font(LokipsFont.sans(12, .semibold))
                .foregroundStyle(.white)
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .background(.black.opacity(0.55))
        .clipShape(Capsule())
        .padding(8)
    }

    // MARK: - Search + people

    private var searchField: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
            TextField("Search people", text: $query)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .focused($searchFocused)
                .submitLabel(.search)
            if searchFocused || !query.isEmpty {
                // Clearing is one of the three ways §2 says the preview comes
                // back, so it also drops focus rather than only emptying text.
                Button {
                    query = ""
                    searchFocused = false
                } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(.secondary)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Clear search")
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .background(Color.lokipsHover)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .padding(.horizontal, 16)
    }

    @ViewBuilder
    private var peopleList: some View {
        LazyVStack(spacing: 0) {
            ForEach(recipients) { r in
                row(r)
                    .onAppear {
                        // Lazy load: the last row coming into view is the
                        // trigger. `loadMore` is a no-op once nextCursor is nil.
                        if r.id == recipients.last?.id { Task { await loadMore() } }
                    }
            }
            if loading {
                ProgressView().padding(.vertical, 16)
            } else if recipients.isEmpty && loadedOnce {
                Text(query.isEmpty ? "No one to send to yet" : "No people found")
                    .font(LokipsFont.sans(14))
                    .foregroundStyle(.secondary)
                    .padding(.vertical, 24)
            }
        }
        .padding(.horizontal, 16)
    }

    private func row(_ r: ShareRecipient) -> some View {
        let isOn = selected.contains(r.id)
        // Rows beyond the cap are dimmed and inert rather than hidden, so it is
        // obvious *why* nothing happens when you tap a sixth person.
        let blocked = !isOn && atCap
        return Button {
            toggle(r)
        } label: {
            HStack(spacing: 12) {
                CachedImage(url: r.avatarURL) { phase in
                    switch phase {
                    case .success(let img): img.resizable().scaledToFill()
                    default: Color.lokipsHover
                    }
                }
                .frame(width: 40, height: 40)
                .clipShape(Circle())

                VStack(alignment: .leading, spacing: 1) {
                    HStack(spacing: 4) {
                        Text(r.name).font(LokipsFont.sans(15, .semibold)).lineLimit(1)
                        if r.isVerified {
                            Image(systemName: "checkmark.seal.fill")
                                .font(.system(size: 12))
                                .foregroundStyle(.blue)
                        }
                    }
                    Text("@\(r.username)")
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                Spacer()
                Image(systemName: isOn ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 22))
                    .foregroundStyle(isOn ? Color.lokipsBlue : Color.secondary.opacity(0.5))
            }
            .padding(.vertical, 8)
            .contentShape(Rectangle())
            .opacity(blocked ? 0.4 : 1)
        }
        .buttonStyle(.plain)
        .disabled(blocked)
    }

    // MARK: - Composer

    private var composer: some View {
        VStack(spacing: 8) {
            if atCap {
                Text("You can send to \(Self.maxRecipients) people at a time")
                    .font(LokipsFont.sans(12))
                    .foregroundStyle(.secondary)
            }
            HStack(spacing: 10) {
                TextField("Add a message", text: $note, axis: .vertical)
                    .lineLimit(1...3)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 10)
                    .background(Color.lokipsHover)
                    .clipShape(RoundedRectangle(cornerRadius: 20))

                Button {
                    Task { await send() }
                } label: {
                    Group {
                        if sending {
                            ProgressView().tint(.white)
                        } else {
                            Image(systemName: "paperplane.fill").font(.system(size: 16, weight: .semibold))
                        }
                    }
                    .frame(width: 40, height: 40)
                    .background(selected.isEmpty ? Color.secondary.opacity(0.4) : Color.lokipsBlue)
                    .foregroundStyle(.white)
                    .clipShape(Circle())
                }
                .buttonStyle(.plain)
                .disabled(selected.isEmpty || sending)
                .accessibilityLabel("Send")
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .overlay(alignment: .top) { Divider() }
    }

    // MARK: - Behaviour

    private func toggle(_ r: ShareRecipient) {
        if let i = selected.firstIndex(of: r.id) {
            selected.remove(at: i)
        } else if selected.count < Self.maxRecipients {
            selected.append(r.id)
            Haptics.lightTap()
        }
    }

    private func reload() async {
        loading = true
        defer { loading = false; loadedOnce = true }
        do {
            let (rows, cursor) = try await MessageService().shareRecipients(q: query)
            recipients = rows
            nextCursor = cursor
            // Someone already picked may not be in the new filtered page; the
            // selection is intentionally kept, so the count stays truthful.
        } catch {
            recipients = []
            nextCursor = nil
        }
    }

    private func loadMore() async {
        guard let cursor = nextCursor, !loading else { return }
        loading = true
        defer { loading = false }
        do {
            let (rows, next) = try await MessageService().shareRecipients(q: query, cursor: cursor)
            // Guard against a duplicate append if two onAppear fire for the same
            // row before the first request returns.
            let known = Set(recipients.map(\.id))
            recipients.append(contentsOf: rows.filter { !known.contains($0.id) })
            nextCursor = next
        } catch {
            // Leave the cursor intact so scrolling again retries.
        }
    }

    private func send() async {
        guard !selected.isEmpty else { return }
        sending = true
        defer { sending = false }
        let service = MessageService()
        let text = note.trimmingCharacters(in: .whitespacesAndNewlines)
        var failed = 0
        for id in selected {
            do {
                // One 1:1 thread per recipient — there is no batch share
                // endpoint, which is also why the cap is enforced client-side.
                let conversationId = try await service.findOrCreate(targetUserId: id)
                _ = try await service.send(
                    in: conversationId,
                    SendMessagePayload(body: text, sharedPostId: postId)
                )
            } catch {
                failed += 1
            }
        }
        if failed > 0 {
            // §5: the setting can change between the list loading and the send.
            errorText = failed == selected.count
                ? "This account is not accepting messages."
                : "Sent, but \(failed) couldn't be delivered."
            if failed < selected.count { dismiss() }
        } else {
            Haptics.lightTap()
            dismiss()
        }
    }
}
