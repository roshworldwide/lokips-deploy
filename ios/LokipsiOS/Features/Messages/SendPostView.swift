import SwiftUI
import UIKit

/// Send video / Send post — "Lokips — Send video & inbox share (v2)" (S1–S8,
/// S17, S18) as Blank 67 settled it (B2, B4, P-b, P-e, P-g, P-h, P-i). Android
/// (`SendPostScreen.kt`) and web (`SendPostDialog.tsx`) match it.
///
/// Opened from every Share control on a media post through
/// `SendPostPresenter`, which `MainTabView` presents as a sheet.
///
/// The default state: header, a media-ONLY preview, then "Search people", the
/// people list, and the optional note with the send button. Deliberately
/// absent, because the spec calls them out: no "Shared from @handle" line and
/// no caption under the preview — the author's @handle and the media type sit
/// ON the media instead.
///
/// Search mode (S6/S7, Instagram's): focusing "Search people" removes the
/// preview from the layout entirely, so the field sits right under the header
/// and the list fills what's left above the keyboard. There is ONE search
/// field, a pinned section header that keeps its identity in both states — two
/// fields, one per state, meant the tap that focused the first also removed it,
/// tearing the keyboard down mid-tap (the defect Android fixed in 46db6ee).
/// Back, ×, the keyboard's Search key, or any other unfocus leave search mode,
/// bring the preview back and scroll to the top; a swipe down on the sheet
/// leaves search mode rather than closing the screen.
struct SendPostView: View {
    let request: SendPostRequest

    @Environment(\.dismiss) private var dismiss
    @Environment(\.inboxStore) private var inboxStore
    @Environment(\.scenePhase) private var scenePhase

    /// The product cap: a share goes to at most five people at once. There is no
    /// batch endpoint, so this lives in the clients (Android and web match it).
    static let maxRecipients = 5
    private static let topAnchor = "send-top"

    private enum Field: Hashable { case search, note }

    @State private var query = ""
    /// The term the list on screen was loaded for — the one `loadMore` pages.
    @State private var listQuery = ""
    @State private var recipients: [ShareRecipient] = []
    /// Who is picked, in the order picked. Kept whole (not just ids) so a
    /// person filtered out of the list by a search can still be named.
    @State private var selected: [ShareRecipient] = []
    @State private var nextCursor: String?
    @State private var loading = false
    @State private var loadedOnce = false
    /// Bumped by every new search: a page that lands for an older one is dropped.
    @State private var listGeneration = 0
    @State private var note = ""
    @State private var sending = false
    /// After a send: why it failed, by person id, for those it failed for.
    @State private var failures: [String: String] = [:]
    @State private var lastAttemptCount = 0
    /// Someone who can't be messaged was tapped, or the server refused (A4).
    @State private var messageBlock: MessageBlock?
    /// People the server refused on a send here, and why: their rows dim like
    /// any other blocked row, so nobody is picked again only to be refused.
    @State private var refusedHere: [String: MessageBlockReason] = [:]
    @State private var copied = false
    @State private var copyReset: Task<Void, Never>?
    @FocusState private var focus: Field?
    /// The preview's own player (B4), made on the first tap.
    @State private var previewPlayer: FeedVideoPlayerController?
    @State private var previewPlaying = false
    @State private var previewWidth: CGFloat = 343

    private var searching: Bool { focus == .search }
    private var shareURL: URL { ShareLinks.post(request.postId) }
    private var atCap: Bool { selected.count >= Self.maxRecipients }

    var body: some View {
        VStack(spacing: 0) {
            header
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(spacing: 0, pinnedViews: [.sectionHeaders]) {
                        Color.clear.frame(height: 1).id(Self.topAnchor)
                        if !searching {
                            mediaPreview
                        }
                        Section {
                            peopleList
                        } header: {
                            searchField
                        }
                    }
                }
                // Scrolling the results must not drop the keyboard — that would
                // leave search mode under the finger.
                .scrollDismissesKeyboard(searching ? .never : .interactively)
                .onChange(of: searching) { _, isSearching in
                    // The preview leaves the layout: its player goes with it.
                    if isSearching { releasePreview() }
                    proxy.scrollTo(Self.topAnchor, anchor: .top)
                }
            }
            footer
        }
        .animation(.easeInOut(duration: 0.2), value: searching)
        .background(Color.lokipsBackground)
        // The app's toast host sits under this sheet; "Link copied" must show.
        .overlay(alignment: .top) { ToastHost() }
        .interactiveDismissDisabled(searching)
        .background {
            SheetDismissAttemptReader {
                if searching { leaveSearch() }
            }
        }
        // Re-runs whenever the term changes. The debounce lives here rather than
        // in a timer so a cancelled task cancels the pending request too.
        .task(id: query) {
            if loadedOnce {
                try? await Task.sleep(for: .milliseconds(300))
                if Task.isCancelled { return }
            }
            await reload()
        }
        .onDisappear { releasePreview() }
        .messageBlockAlert($messageBlock)
        .onChange(of: scenePhase) { _, phase in
            // Leaving the app (WhatsApp, Home) stops the preview — iOS pauses
            // it anyway — so it shows its play button again on the way back
            // instead of claiming to play.
            if phase != .active, previewPlaying {
                previewPlayer?.pause()
                previewPlaying = false
            }
        }
    }

    // MARK: - Header
    //
    // Back, title, then Copy link + WhatsApp top-right — in both states, outside
    // the list, so neither depends on who is in it (S1, S8). Both leave Lokips,
    // which is why they skip the recipient list and its privacy rules (S18).

    private var header: some View {
        HStack(spacing: 10) {
            Button { back() } label: {
                Image(systemName: "chevron.left")
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundStyle(.lokipsInk)
                    .frame(width: 34, height: 34)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Back")
            .accessibilityIdentifier("send-back")

            Text(request.isVideo ? "Send video" : "Send post")
                .font(LokipsFont.sans(17, .semibold))
                .foregroundStyle(.lokipsInk)
                .accessibilityAddTraits(.isHeader)
                .accessibilityIdentifier("send-title")

            Spacer()

            Button { copyLink() } label: {
                Image(systemName: copied ? "checkmark" : "link")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(copied ? Color.lokipsSuccess : Color.lokipsInk)
                    .contentTransition(.symbolEffect(.replace))
                    .frame(width: 34, height: 34)
                    .background(Circle().fill(Color.lokipsHover))
            }
            .buttonStyle(.plain)
            .accessibilityLabel(copied ? "Link copied" : "Copy link")
            .accessibilityIdentifier("send-copy-link")

            Button { openWhatsApp() } label: {
                Image("WhatsAppMark")
                    .renderingMode(.template)
                    .resizable()
                    .scaledToFit()
                    .frame(width: 19, height: 19)
                    .foregroundStyle(.white)
                    .frame(width: 34, height: 34)
                    .background(Circle().fill(Self.whatsAppGreen))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Share to WhatsApp")
            .accessibilityIdentifier("send-whatsapp")
        }
        .padding(.leading, 8)
        .padding(.trailing, 16)
        .padding(.vertical, 8)
        .background(Color.lokipsBackground)
        .overlay(alignment: .bottom) { Divider() }
    }

    static let whatsAppGreen = Color(hex: 0x25D366)

    /// wa.me with the post's link as the message, encoded the way web's
    /// `encodeURIComponent` does it.
    nonisolated static func whatsAppURL(for link: URL) -> URL? {
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        guard let text = link.absoluteString.addingPercentEncoding(withAllowedCharacters: allowed) else {
            return nil
        }
        return URL(string: "https://wa.me/?text=\(text)")
    }

    // MARK: - Media preview
    //
    // The media and nothing else, in a box of its own shape: as wide as the
    // screen allows, at most 320 tall, narrower for a tall clip — so the handle
    // pill (lower right) and type badge (upper right) are ON the media (P-g). A
    // clip shows a frame of itself and plays WITH sound on a tap, a second tap
    // pauses (B4 / P-e).

    @ViewBuilder
    private var mediaPreview: some View {
        if let url = request.mediaURL {
            SharedMediaBox(
                url: url,
                isVideo: request.isVideo,
                knownAspect: request.mediaAspect,
                layout: .preview(availableWidth: previewWidth),
                authorName: request.authorName,
                authorHandle: request.authorHandle,
                authorAvatar: request.authorAvatar,
                player: previewPlayer?.player,
                isPlaying: previewPlaying
            )
            .contentShape(Rectangle())
            .onTapGesture { togglePreviewPlayback() }
            .accessibilityElement(children: .contain)
            .accessibilityLabel(request.isVideo ? (previewPlaying ? "Pause video" : "Play video") : "Photo")
            .accessibilityValue(request.isVideo ? (previewPlaying ? "Playing" : "Paused") : "")
            .accessibilityAddTraits(request.isVideo ? .isButton : .isImage)
            .accessibilityIdentifier("send-preview")
            .frame(maxWidth: .infinity)
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width in
                if width > 0 { previewWidth = width }
            }
            .padding(.horizontal, 16)
            .padding(.top, 12)
            .padding(.bottom, 4)
            .transition(.opacity)
        }
    }

    private func togglePreviewPlayback() {
        guard request.isVideo, let url = request.mediaURL else { return }
        if let player = previewPlayer {
            if previewPlaying { player.pause() } else { player.resume() }
            previewPlaying.toggle()
        } else {
            // Exempt from the overlay pause that holds every other video while
            // this screen is up — it IS the overlay.
            let player = FeedVideoPlayerController(ownsOverlay: true)
            player.isMuted = false
            player.setActive(url: url)
            previewPlayer = player
            previewPlaying = true
        }
    }

    private func releasePreview() {
        previewPlayer?.release()
        previewPlayer = nil
        previewPlaying = false
    }

    // MARK: - Search + people

    private var searchField: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(.lokipsMuted)
            TextField("Search people", text: $query)
                .font(LokipsFont.sans(15))
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .focused($focus, equals: .search)
                .submitLabel(.search)
                .onSubmit { leaveSearch() }
                .accessibilityIdentifier("send-search")
            if searching || !query.isEmpty {
                Button {
                    query = ""
                    leaveSearch()
                } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(.lokipsMuted)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Clear search")
                .accessibilityIdentifier("send-search-clear")
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .background(Color.lokipsHover)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        // Opaque while pinned, so rows scrolling up never show through it.
        .background(Color.lokipsBackground)
    }

    @ViewBuilder
    private var peopleList: some View {
        ForEach(recipients) { r in
            row(r)
                .onAppear {
                    // Lazy load: the last row coming into view is the trigger.
                    // `loadMore` is a no-op once nextCursor is nil.
                    if r.id == recipients.last?.id { Task { await loadMore() } }
                }
        }
        if loading {
            ProgressView().padding(.vertical, 16)
        } else if recipients.isEmpty && loadedOnce {
            Text(query.isEmpty ? "No one to send to yet" : "No people found")
                .font(LokipsFont.sans(14))
                .foregroundStyle(.lokipsMuted)
                .padding(.vertical, 24)
        }
    }

    private func row(_ r: ShareRecipient) -> some View {
        let isOn = selected.contains { $0.id == r.id }
        // Rows beyond the cap are dimmed and inert rather than hidden, so it is
        // obvious *why* nothing happens when you tap a sixth person.
        let capped = !isOn && atCap
        // The server says this viewer can't message them (A4): dimmed, says
        // why, and a tap explains instead of picking them.
        let refused = refusedHere[r.id]
        let blocked = !isOn && (r.isMessageBlocked || refused != nil)
        let reason = refused ?? r.blockReason
        let failure = isOn ? failures[r.id] : nil
        return Button {
            if blocked {
                let block = MessageBlock.person(handle: r.username, reason: reason)
                messageBlock = block
                block.track(.sendTo)
            } else {
                toggle(r)
            }
        } label: {
            HStack(spacing: 12) {
                UserAvatar(name: r.name, imageURL: r.avatar, size: 40)

                VStack(alignment: .leading, spacing: 1) {
                    NameWithBadges(text: r.name, isVerified: r.isVerified, plan: r.plan,
                                   nameFont: .lokips(15, .semibold))
                    Text(blocked ? reason.rowLine : "@\(r.username)")
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsMuted)
                        .lineLimit(1)
                    if let failure {
                        Text(failure)
                            .font(LokipsFont.sans(12))
                            .foregroundStyle(.lokipsError)
                            .lineLimit(2)
                    }
                }
                Spacer(minLength: 8)
                Image(systemName: isOn ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 22))
                    .foregroundStyle(isOn ? Color.lokipsBlue : Color.lokipsMuted.opacity(0.5))
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            .contentShape(Rectangle())
            .opacity(capped || blocked ? 0.4 : 1)
        }
        .buttonStyle(.plain)
        .disabled(capped && !blocked)
        .accessibilityValue(isOn ? "Selected" : "Not selected")
        .accessibilityAddTraits(isOn ? .isSelected : [])
        .accessibilityIdentifier("send-row-\(r.username)")
    }

    // MARK: - Composer
    //
    // The note and the send button. While searching it gives the keyboard its
    // room: hidden, or — once someone is picked — a compact send bar.

    @ViewBuilder
    private var footer: some View {
        if !searching {
            composer
        } else if !selected.isEmpty {
            compactSendBar
        }
    }

    private var composer: some View {
        VStack(spacing: 8) {
            failureNotice
            if atCap {
                Text("You can send to \(Self.maxRecipients) people at a time")
                    .font(LokipsFont.sans(12))
                    .foregroundStyle(.lokipsMuted)
            }
            HStack(spacing: 10) {
                TextField("Add a message", text: $note, axis: .vertical)
                    .font(LokipsFont.sans(15))
                    .lineLimit(1...3)
                    .focused($focus, equals: .note)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 10)
                    .background(Color.lokipsHover)
                    .clipShape(RoundedRectangle(cornerRadius: 20))
                    .accessibilityIdentifier("send-note")
                sendButton
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .background(Color.lokipsBackground)
        .overlay(alignment: .top) { Divider() }
    }

    private var compactSendBar: some View {
        VStack(spacing: 6) {
            failureNotice
            HStack(spacing: 10) {
                Text(sendToLabel)
                    .font(LokipsFont.sans(14, .semibold))
                    .foregroundStyle(.lokipsInk)
                    .lineLimit(1)
                    .frame(maxWidth: .infinity, alignment: .leading)
                sendButton
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .background(Color.lokipsBackground)
        .overlay(alignment: .top) { Divider() }
    }

    private var sendToLabel: String {
        let names = selected.map(\.name)
        switch names.count {
        case 1: return "Send to \(names[0])"
        case 2: return "Send to \(names[0]) and \(names[1])"
        default: return "Send to \(names.count) people"
        }
    }

    private var sendButton: some View {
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
            .background(Circle().fill(selected.isEmpty ? Color.lokipsMuted.opacity(0.4) : Color.lokipsBlue))
            .foregroundStyle(.white)
        }
        .buttonStyle(.plain)
        .disabled(selected.isEmpty || sending)
        .accessibilityLabel("Send")
        .accessibilityIdentifier("send-submit")
    }

    /// Who it couldn't be sent to and why, after a send that failed for someone.
    @ViewBuilder
    private var failureNotice: some View {
        let failed = selected.compactMap { person in failures[person.id].map { (name: person.name, message: $0) } }
        if !failed.isEmpty {
            Text(ShareSendFailure.summary(failures: failed, attempted: lastAttemptCount))
                .font(LokipsFont.sans(13, .medium))
                .foregroundStyle(.lokipsError)
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityIdentifier("send-error")
        }
    }

    // MARK: - Behaviour

    private func back() {
        // S7: back leaves search mode first; only then the screen.
        if searching { leaveSearch() } else { dismiss() }
    }

    private func leaveSearch() {
        focus = nil
    }

    private func toggle(_ r: ShareRecipient) {
        if let i = selected.firstIndex(where: { $0.id == r.id }) {
            selected.remove(at: i)
            failures[r.id] = nil
        } else if selected.count < Self.maxRecipients {
            selected.append(r)
            Haptics.lightTap()
        }
    }

    private func copyLink() {
        UIPasteboard.general.string = shareURL.absoluteString
        Haptics.lightTap()
        copied = true
        ToastCenter.shared.show("Link copied", systemImage: "link", duration: 1.5)
        trackExternal("copy_link")
        copyReset?.cancel()
        copyReset = Task {
            try? await Task.sleep(for: .seconds(1.5))
            if !Task.isCancelled { copied = false }
        }
    }

    private func openWhatsApp() {
        guard let url = Self.whatsAppURL(for: shareURL) else { return }
        trackExternal("whatsapp")
        UIApplication.shared.open(url)
    }

    /// Counted when the link actually leaves — never for merely opening this screen.
    private func trackExternal(_ dest: String) {
        let postId = request.postId
        Task {
            await Analytics.shared.track(.postShared, ["post_id": .string(postId), "dest": .string(dest)])
            await Analytics.shared.track(.shareExternal, ["dest": .string(dest)])
        }
    }

    private func reload() async {
        listGeneration += 1
        let generation = listGeneration
        let term = query
        loading = true
        do {
            let (rows, cursor) = try await MessageService().shareRecipients(q: term)
            guard generation == listGeneration else { return }
            recipients = rows
            nextCursor = cursor
            listQuery = term
            // Someone already picked may not be in the new filtered page; the
            // selection is intentionally kept, so the count stays truthful.
        } catch {
            // Typing on cancelled this search; the newer one fills the list.
            // Only a real failure empties it.
            guard generation == listGeneration, !Self.isCancellation(error) else { return }
            recipients = []
            nextCursor = nil
        }
        loading = false
        loadedOnce = true
    }

    private func loadMore() async {
        guard let cursor = nextCursor, !loading else { return }
        let generation = listGeneration
        loading = true
        defer { if generation == listGeneration { loading = false } }
        do {
            let (rows, next) = try await MessageService().shareRecipients(q: listQuery, cursor: cursor)
            // A new search started meanwhile: this page belongs to the old one.
            guard generation == listGeneration else { return }
            // Guard against a duplicate append if two onAppear fire for the same
            // row before the first request returns.
            let known = Set(recipients.map(\.id))
            recipients.append(contentsOf: rows.filter { !known.contains($0.id) })
            nextCursor = next
        } catch {
            // Leave the cursor intact so scrolling again retries.
        }
    }

    static func isCancellation(_ error: Error) -> Bool {
        if error is CancellationError { return true }
        if case .network(let urlError) = error as? APIError { return urlError.code == .cancelled }
        return (error as? URLError)?.code == .cancelled
    }

    /// One 1:1 thread per person — there is no batch share endpoint. The server
    /// re-checks each person's message settings at the send, so a setting
    /// changed since the list loaded refuses that person alone (S17).
    private func send() async {
        guard !selected.isEmpty, !sending else { return }
        sending = true
        defer { sending = false }
        let people = selected
        let text = note.trimmingCharacters(in: .whitespacesAndNewlines)
        let service = MessageService()
        var failed: [String: String] = [:]
        // Refused for who they are (C4): no retry would help, so they leave
        // the selection and the alert says why.
        var refused: [MessageBlock] = []
        var delivered = 0
        for person in people {
            do {
                let conversationId = try await service.findOrCreate(targetUserId: person.id)
                try await service.share(postId: request.postId, note: text, in: conversationId)
                delivered += 1
            } catch {
                if let block = MessageBlock.refusal(error, handle: person.username) {
                    refused.append(block)
                    refusedHere[person.id] = block.reason
                } else {
                    failed[person.id] = ShareSendFailure.message(for: error)
                }
            }
        }
        lastAttemptCount = people.count
        if delivered > 0 {
            let postId = request.postId
            let inbox = inboxStore
            Task {
                await Analytics.shared.track(.postShared, [
                    "post_id": .string(postId),
                    "dest": .string("inbox"),
                    "recipients": .int(delivered),
                ])
            }
            Task { await inbox.refresh() }
        }
        if let block = refused.first {
            // Those it reached and those refused leave the selection; anyone
            // who failed for another reason stays picked, as below.
            selected = people.filter { failed[$0.id] != nil }
            failures = failed
            if delivered > 0 { ToastCenter.shared.show("Sent", systemImage: "paperplane.fill") }
            messageBlock = block
            block.track(.server)
            UINotificationFeedbackGenerator().notificationOccurred(.error)
        } else if failed.isEmpty {
            Haptics.success()
            // Shown once the sheet is gone, on the screen underneath.
            SendPostPresenter.shared.confirmOnClose("Sent")
            dismiss()
        } else {
            // P-b: the screen stays. Those it reached leave the selection; those
            // it didn't stay picked and named, ready to try again.
            selected = people.filter { failed[$0.id] != nil }
            failures = failed
            UINotificationFeedbackGenerator().notificationOccurred(.error)
        }
    }
}

/// Calls `onAttempt` when the user tries to swipe away a sheet that
/// `.interactiveDismissDisabled` is holding — SwiftUI has no hook for that, and
/// the Send screen turns that swipe into "leave search mode".
///
/// UIKit reports it to the presentation controller's delegate, which SwiftUI
/// owns (it learns of a dismissal there and resets the sheet's binding). So
/// this wraps that delegate instead of replacing it: everything else is
/// forwarded to SwiftUI's object untouched.
private struct SheetDismissAttemptReader: UIViewControllerRepresentable {
    var onAttempt: () -> Void

    func makeUIViewController(context: Context) -> Reader {
        let reader = Reader()
        reader.onAttempt = onAttempt
        return reader
    }

    func updateUIViewController(_ reader: Reader, context: Context) {
        reader.onAttempt = onAttempt
        reader.install()
    }

    final class Reader: UIViewController {
        var onAttempt: () -> Void = {}
        private var proxy: DelegateProxy?

        override func loadView() {
            view = UIView()
            view.isUserInteractionEnabled = false
            view.backgroundColor = .clear
        }

        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            install()
        }

        func install() {
            // The presented controller is the top of this one's parent chain.
            var top: UIViewController = self
            while let parent = top.parent { top = parent }
            guard top.presentingViewController != nil,
                  let controller = top.presentationController else { return }
            if let proxy, controller.delegate === proxy { return }
            let proxy = DelegateProxy(wrapping: controller.delegate) { [weak self] in self?.onAttempt() }
            self.proxy = proxy
            controller.delegate = proxy
        }
    }

    final class DelegateProxy: NSObject, UIAdaptivePresentationControllerDelegate {
        // Read by the runtime's forwarding hooks below, which UIKit calls on
        // the main thread but which NSObject declares nonisolated.
        nonisolated(unsafe) private weak var wrapped: UIAdaptivePresentationControllerDelegate?
        private let onAttempt: () -> Void

        init(wrapping delegate: UIAdaptivePresentationControllerDelegate?, onAttempt: @escaping () -> Void) {
            wrapped = delegate
            self.onAttempt = onAttempt
        }

        func presentationControllerDidAttemptToDismiss(_ presentationController: UIPresentationController) {
            wrapped?.presentationControllerDidAttemptToDismiss?(presentationController)
            onAttempt()
        }

        // The dismissal callbacks SwiftUI depends on, spelled out rather than
        // left to forwarding, so its binding always hears the sheet close.
        func presentationControllerShouldDismiss(_ presentationController: UIPresentationController) -> Bool {
            wrapped?.presentationControllerShouldDismiss?(presentationController) ?? true
        }

        func presentationControllerWillDismiss(_ presentationController: UIPresentationController) {
            wrapped?.presentationControllerWillDismiss?(presentationController)
        }

        func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
            wrapped?.presentationControllerDidDismiss?(presentationController)
        }

        nonisolated override func responds(to aSelector: Selector!) -> Bool {
            super.responds(to: aSelector) || (wrapped?.responds(to: aSelector) ?? false)
        }

        nonisolated override func forwardingTarget(for aSelector: Selector!) -> Any? {
            if let wrapped, wrapped.responds(to: aSelector) { return wrapped }
            return super.forwardingTarget(for: aSelector)
        }
    }
}
