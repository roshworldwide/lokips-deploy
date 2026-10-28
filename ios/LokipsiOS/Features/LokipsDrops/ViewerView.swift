import SwiftUI
import AVKit

struct ViewerView: View {
    @Bindable var store: DropsStore
    var route: DropRoute
    var onOpenProfile: (String) -> Void
    var onDropIn: (String) -> Void
    /// Open on this drop rather than the first (B2) — a mention card, or a
    /// notification about one drop in particular.
    var startDropId: String?
    /// Close after this person's last drop instead of moving on. This viewer
    /// has always played one route at a time, so it is the default
    /// behaviour; the flag is here for the callers that say so explicitly.
    var singlePerson: Bool = false
    @Environment(\.dismiss) private var dismiss
    @State private var index = 0
    @State private var draft = ""
    @State private var replying = false
    /// The person being watched now. Seeded from `route`; moving on to the
    /// next person changes **this** rather than the cover's item, so the
    /// screen never dismisses and re-presents — which is where the black
    /// flash between people came from (A5).
    @State private var activeRoute: DropRoute?
    /// Seconds of the current drop already watched. Held across a pause so
    /// the drop carries on from where it stopped instead of starting again.
    @State private var elapsed: Double = 0
    @FocusState private var replyFocused: Bool
    /// The "Reply sent" pill (A3).
    @State private var sentPill = false
    /// The activity sheet on your own drop (A4), and the hearts rising from
    /// the count while it has likes.
    @State private var showActivity = false
    @State private var bubbles: [DropLikeBubble] = []
    @State private var showHandle = false
    @State private var menu = false
    @State private var liked: Set<String> = []
    @State private var progress: Double = 0
    @State private var player: AVPlayer?
    @State private var playerFor: String?
    /// A tap landed on a mention sticker or a reshared card (A2.5): the drop
    /// pauses and this chip shows over the finger until the next tap.
    @State private var chip: DropTapTarget?
    @State private var stickerSizes: [String: CGSize] = [:]
    @State private var mediaSize: CGSize?

    /// The app's own follow service — the same one the profile's button
    /// uses, so a follow from here updates everywhere.
    private let followService = FollowService()
    /// The app's own messaging, for putting a drop reply in the uploader's
    /// thread (A3).
    private let messageService = MessageService()

    // The options sheet and the report flow (A3, A4).
    @Environment(\.authStore) private var authStore
    @State private var options: DropOptionsTarget?
    /// What a row asked for, run once the sheet has actually gone: SwiftUI
    /// can't present the report sheet or a dialog while another is closing.
    @State private var afterOptions: (action: DropOptionsAction, segment: DropSegment?)?
    @State private var reportTarget: DropSegment?
    /// Kept after the sheet closes, so `finishReport` knows what was on.
    @State private var reporting: DropSegment?
    @State private var reportOutcome: DropReportOutcome?
    @State private var reportProgress = DropReportProgress()

    /// The route actually playing (see `activeRoute`).
    private var liveRoute: DropRoute { activeRoute ?? route }

    private var segments: [DropSegment] {
        switch liveRoute {
        case .mine: return store.mine
        case .person(let id): return store.people.first { $0.id == id }?.segments ?? []
        case .event(let id): return store.event(id)?.segments ?? []
        }
    }

    var body: some View {
        ZStack {
            // A1: the page is black — behind the status bar, around the
            // card, in the band and under the home indicator.
            Color.black.ignoresSafeArea()
            if let segment = segments.indices.contains(index) ? segments[index] : nil {
                story(segment)
            } else if case .event(let id) = liveRoute, let event = store.event(id) {
                VStack(spacing: 16) {
                    Text("No drops for \(event.name)").font(.headline)
                    Text("Be the first to drop.").font(.subheadline)
                    Button { onDropIn(id) } label: {
                        Image(systemName: "plus")
                            .font(.system(size: 26, weight: .semibold))
                            .foregroundStyle(.white)
                            .frame(width: 72, height: 72)
                            .background(DropTheme.blue, in: Circle())
                    }
                    .buttonStyle(.plain)
                }
                .foregroundStyle(.white)
                close
            }
        }
        .onAppear {
            // Open on the drop that was asked for, once its segments are in.
            if let startDropId, let found = segments.firstIndex(where: { $0.id == startDropId }) {
                index = found
            }
        }
        .task(id: "\(liveRoute.id)-\(index)") {
            draft = ""
            replying = false
            replyFocused = false
            progress = 0
            await store.markSeen(liveRoute.id)
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(2))
                withAnimation(.easeOut(duration: 0.42)) { showHandle.toggle() }
            }
        }
        .confirmationDialog("Drop options", isPresented: $menu, titleVisibility: .hidden) {
            if let segment = current, segment.isMine {
                Button("Delete drop", role: .destructive) {
                    Task {
                        await store.deleteDrop(segment.id, eventId: segment.eventId)
                        if segments.count <= 1 { dismiss() }
                    }
                }
            }
            if case .event(let id) = liveRoute, store.event(id)?.ownerId == store.meId {
                Button("Delete event", role: .destructive) {
                    Task { await store.deleteEvent(id); dismiss() }
                }
            }
            Button("Cancel", role: .cancel) {}
        }
        .onDisappear { player?.pause() }
        // A1: the status bar is hidden rather than forced light, because
        // `.preferredColorScheme(.dark)` would also darken the "Drop in"
        // composer and the delete dialogs this view opens.
        .statusBarHidden(true)
        .sheet(item: $options, onDismiss: runAfterOptions) { target in
            DropOptionsSheet(
                segment: target.segment,
                showsAuthorRows: target.segment.map { !$0.isMine } == true,
                showsReport: DropsFeatureFlags.report,
                followState: followState(for: target.segment),
                canDeleteDrop: target.segment?.isMine == true,
                canDeleteEvent: isOwner,
                onAction: { action in
                    afterOptions = (action, target.segment)
                    options = nil
                }
            )
        }
        .sheet(item: $reportTarget, onDismiss: finishReport) { segment in
            DropReportFlow(segment: segment, eventId: eventIdForReport, store: store,
                           outcome: $reportOutcome, progress: $reportProgress)
        }
        .sheet(isPresented: $showActivity) {
            if let segment = current {
                DropActivitySheet(activity: store.activity(for: segment.id)) {
                    await store.loadActivity(segmentId: segment.id, force: true)
                }
            }
        }
        .overlay { sentPillView }
    }

    /// A3: white on blue, centred, for about a second.
    @ViewBuilder private var sentPillView: some View {
        if sentPill {
            Text("Reply sent")
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(.white)
                .padding(.horizontal, 18)
                .padding(.vertical, 10)
                .background(DropTheme.blue, in: Capsule())
                .shadow(color: .black.opacity(0.25), radius: 10, y: 4)
                .transition(.opacity)
                .allowsHitTesting(false)
                .accessibilityLabel("Reply sent")
        }
    }

    private var eventIdForReport: String? {
        if case .event(let id) = liveRoute { return id }
        return nil
    }

    /// The session already knows the relationship, so the Follow row is
    /// right the moment the sheet opens — no request, no spinner
    /// (`docs/drops-viewer-options.md` §2).
    private func followState(for segment: DropSegment?) -> FollowState {
        guard let segment else { return .notFollowing }
        if let known = segment.authorFollowState { return known }
        let following = authStore.user?.followingList.contains(segment.authorId) ?? false
        if following { return .following }
        return authStore.hasRequestedToFollow(segment.authorId) ? .requested : .notFollowing
    }

    private func openOptions(_ segment: DropSegment?) {
        options = DropOptionsTarget(segment: segment)
        DropsTracking.optionsOpened(dropId: segment?.id ?? "",
                                    inEvent: eventIdForReport != nil,
                                    ownDrop: segment?.isMine == true)
    }

    /// Runs after the options sheet has gone.
    private func runAfterOptions() {
        // Closed without choosing anything: the drop just resumes.
        guard let pending = afterOptions else { return }
        afterOptions = nil
        let segment = pending.segment
        DropsTracking.optionsAction(dropId: segment?.id ?? "",
                                    action: pending.action.trackingName)
        switch pending.action {
        case .viewProfile:
            guard let segment else { return }
            dismiss()
            onOpenProfile(segment.authorId)
        case .follow, .unfollow, .cancelRequest:
            guard let segment else { return }
            Task { await setFollowing(segment, follow: pending.action == .follow) }
        case .report:
            guard let segment else { return }
            reportOutcome = nil
            reportProgress = DropReportProgress()
            reporting = segment
            reportTarget = segment
            DropsTracking.reportStarted(dropId: segment.id, inEvent: eventIdForReport != nil)
        case .deleteDrop:
            menu = true
        case .deleteEvent:
            menu = true
        }
    }

    /// The app's own follow service, the one the profile's button uses, so
    /// the session, the profile cache and every ring agree (A3).
    private func setFollowing(_ segment: DropSegment, follow: Bool) async {
        let shown = followState(for: segment)
        let handle = segment.authorHandle
        do {
            let result = follow
                ? try await followService.follow(segment.authorId)
                : try await followService.unfollow(segment.authorId)
            authStore.setFollowing(userId: segment.authorId, following: result.isFollowing,
                                   requested: result.pending, followers: result.followers)
            if follow {
                store.flash(notice: result.pending
                            ? "Follow request sent."
                            : "Following @\(handle).")
            } else {
                store.flash(notice: shown == .requested
                            ? "Request cancelled."
                            : "Unfollowed @\(handle).")
            }
        } catch {
            store.flash(notice: "Couldn't update. Try again.")
        }
    }

    /// Runs after the report sheet has gone.
    private func finishReport() {
        guard let segment = reporting else { return }
        reporting = nil
        guard let outcome = reportOutcome else {
            DropsTracking.reportAbandoned(dropId: segment.id,
                                          step: reportProgress.step,
                                          hadDetails: reportProgress.hadDetails)
            return
        }
        reportOutcome = nil
        skip(hiding: outcome.hidden, reported: segment)
    }

    /// Takes the reported drop out and carries on with the next one, as if
    /// this one had finished (A5). Counted from the reported segment rather
    /// than `index`, in case anything moved while the sheet was up.
    private func skip(hiding ids: Set<String>, reported: DropSegment) {
        let list = segments
        let from = list.firstIndex { $0.id == reported.id } ?? index
        let next = list.indices.first { $0 > from && !ids.contains(list[$0].id) }
        let newIndex = next.map { n in list[..<n].filter { !ids.contains($0.id) }.count }
        store.hide(segmentIds: ids)
        if let newIndex { index = newIndex } else { dismiss() }
    }

    private var current: DropSegment? { segments.indices.contains(index) ? segments[index] : nil }

    /// Everything that holds a drop where it is. The chip is one of them:
    /// a drop must not move on while someone is reading who was mentioned.
    /// Everything that holds a drop where it is. `afterOptions` and
    /// `reporting` cover the moments between one sheet closing and the next
    /// step opening, so a drop can never finish — and move on — in between.
    private var paused: Bool {
        replying || chip != nil
            || options != nil || afterOptions != nil
            || reportTarget != nil || reporting != nil
            || showActivity
    }

    /// Where the media really is on screen. The viewer fills the screen with
    /// it, so part of the frame is cropped away and sticker positions have to
    /// be mapped through the same crop.
    private func mediaRect(in size: CGSize) -> CGRect {
        guard let mediaSize else { return CGRect(origin: .zero, size: size) }
        return DropGeometry.mediaRect(mediaSize: mediaSize, container: size, fill: true)
    }

    /// What a tap at `point` landed on, nearest the top first: a mention
    /// sticker beats the reshare card, and the last sticker added beats the
    /// ones under it.
    private func target(at point: CGPoint, segment: DropSegment, size: CGSize) -> DropTapTarget? {
        let media = mediaRect(in: size)
        for mention in segment.mentions.reversed() {
            let stickerSize = stickerSizes[mention.userId] ?? CGSize(width: 90, height: 34)
            let centre = DropGeometry.point(x: mention.x, y: mention.y, in: media)
            let rect = CGRect(x: centre.x - stickerSize.width / 2,
                              y: centre.y - stickerSize.height / 2,
                              width: stickerSize.width, height: stickerSize.height)
            if DropGeometry.hit(point, rect: rect, rotation: mention.rotation) {
                return DropTapTarget(kind: .mention, userId: mention.userId,
                                     handle: mention.handle, avatarURL: mention.avatarURL,
                                     isVerified: mention.isVerified, plan: mention.plan,
                                     at: point)
            }
        }
        if let reshare = segment.reshare {
            let rect = DropGeometry.rect(reshare.rect, in: media)
            if DropGeometry.hit(point, rect: rect, rotation: reshare.rotation, slop: 0) {
                return DropTapTarget(kind: .reshare, userId: reshare.authorId,
                                     handle: reshare.handle, avatarURL: reshare.avatarURL,
                                     isVerified: reshare.isVerified, plan: reshare.plan,
                                     at: point)
            }
        }
        return nil
    }


    private func story(_ segment: DropSegment) -> some View {
        VStack(spacing: 0) {
            card(segment)
            band(segment)
        }
    }

    /// Exactly today's reply bar — the heart, the field and send, in the
    /// same order, size, colours and behaviour. Only what is behind it
    /// changed (A1).
    private func replyBar(_ segment: DropSegment) -> some View {
        HStack(spacing: 8) {
            Button {
                if liked.contains(segment.id) { liked.remove(segment.id) } else { liked.insert(segment.id) }
                Task { await store.setLiked(segmentId: segment.id, liked: liked.contains(segment.id)) }
            } label: {
                Image(systemName: liked.contains(segment.id) ? "heart.fill" : "heart")
                    .font(.system(size: 22))
                    .foregroundStyle(liked.contains(segment.id) ? DropTheme.blue : .white)
                    .frame(width: 44, height: 44)
            }
            // A2: the person's real handle, which is what a reply is
            // addressed to. It said their display name before, and an
            // account with no name set showed an empty field.
            TextField("Reply to @\(segment.authorHandle)", text: $draft)
                .focused($replyFocused)
                .submitLabel(.send)
                .onSubmit { send(to: segment) }
                .textInputAutocapitalization(.sentences)
                .foregroundStyle(.white)
                .tint(DropTheme.blue)
                .padding(.horizontal, 14)
                .frame(height: 44)
                .background(.white.opacity(0.16), in: Capsule())
                .overlay(Capsule().stroke(.white.opacity(0.45), lineWidth: 1))
            Button {
                send(to: segment)
            } label: {
                Image(systemName: "paperplane.fill")
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(trimmedDraft.isEmpty)
            .opacity(trimmedDraft.isEmpty ? 0.5 : 1)
            .accessibilityLabel("Send reply")
        }
        .foregroundStyle(.white)
        // The drop pauses while the field has the keyboard, and starts
        // again the moment it loses it — including when the reply is sent,
        // which is the whole point of holding `elapsed` across a pause.
        .onChange(of: replyFocused) { _, focused in replying = focused }
    }

    private var trimmedDraft: String { draft.trimmingCharacters(in: .whitespacesAndNewlines) }

    /// A3. The field clears and the keyboard goes at once, the pill
    /// confirms, and the drop carries on — none of it waits for the
    /// network. Only a failure comes back to the person, with their words
    /// put back in the field so nothing is lost.
    private func send(to segment: DropSegment) {
        let text = trimmedDraft
        guard !text.isEmpty else { return }
        draft = ""
        replyFocused = false
        replying = false
        showSentPill()
        Task { await deliver(text, to: segment) }
    }

    private func showSentPill() {
        withAnimation(.easeOut(duration: 0.18)) { sentPill = true }
        Task {
            try? await Task.sleep(for: .seconds(1))
            withAnimation(.easeIn(duration: 0.35)) { sentPill = false }
        }
    }

    /// Two deliveries, in order. The drop reply is what the server gates —
    /// replies off, a private account, your own drop — so the DM only goes
    /// once that has been accepted, and a refusal never leaves a message in
    /// a thread for a reply that was never stored.
    private func deliver(_ text: String, to segment: DropSegment) async {
        do {
            try await store.sendReply(segmentId: segment.id, text: text)
        } catch {
            // Their words go back where they typed them.
            if trimmedDraft.isEmpty { draft = text }
            store.flash(notice: "Couldn't send your reply. Try again.")
            return
        }
        await deliverToThread(text, to: segment)
    }

    /// A3: the reply lands in the uploader's DM thread as a real message
    /// from the person who sent it, with the context that it came from a
    /// drop.
    ///
    /// Done here rather than on the server because `POST /drops/:id/replies`
    /// writes to `drop_replies` and nothing else; the thread copy is two
    /// ordinary calls the app already has. The cost is that it needs the
    /// app alive for both — see `docs/drops-viewer-runtime.md`.
    private func deliverToThread(_ text: String, to segment: DropSegment) async {
        guard let conversationId = try? await messageService.findOrCreate(targetUserId: segment.authorId) else {
            return
        }
        _ = try? await messageService.send(
            in: conversationId,
            SendMessagePayload(body: "Replied to your drop: \(text)")
        )
    }

    /// A4: your own drop's views and likes, where the reply bar sits on
    /// everyone else's — so the card is the same size either way and
    /// nothing jumps as an event moves between yours and theirs.
    private func activityBar(_ segment: DropSegment) -> some View {
        let activity = store.activity(for: segment.id)
        return HStack(spacing: 18) {
            Button { showActivity = true } label: {
                Label("\(activity.viewCount)", systemImage: "eye")
                    .labelStyle(.titleAndIcon)
            }
            .accessibilityLabel("\(activity.viewCount) views. Opens the list.")

            Button { showActivity = true } label: {
                Label("\(activity.likeCount)", systemImage: "heart")
                    .labelStyle(.titleAndIcon)
            }
            .overlay(alignment: .top) { DropLikeBubbles(bubbles: bubbles).offset(y: -6) }
            .accessibilityLabel("\(activity.likeCount) likes. Opens the list.")

            Spacer(minLength: 0)
        }
        .font(.system(size: 15, weight: .semibold))
        .foregroundStyle(.white)
        .buttonStyle(.plain)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
        // Counts come in as the drop opens, so the numbers are right before
        // anybody taps them.
        .task(id: segment.id) { await store.loadActivity(segmentId: segment.id) }
        // One heart at a time, rising and fading, for as long as the drop
        // has any — not one per like, which on a popular drop would be a
        // wall of them.
        .task(id: "\(segment.id)-\(store.activity(for: segment.id).likeCount)") {
            guard store.activity(for: segment.id).likeCount > 0 else { return }
            while !Task.isCancelled {
                if !showActivity {
                    bubbles.append(.random())
                    // Long enough for the rise to finish before it goes.
                    Task {
                        try? await Task.sleep(for: .seconds(2))
                        if !bubbles.isEmpty { bubbles.removeFirst() }
                    }
                }
                try? await Task.sleep(for: .milliseconds(900))
            }
        }
    }

    /// Everything that used to be drawn over the whole screen now lives in
    /// the card (A1), so the controls below it sit on solid black and stay
    /// readable on a white drop. The overlays keep today's order, so the
    /// stickers and the reshare target still take their taps before the
    /// page-turn zone underneath them.
    private func card(_ segment: DropSegment) -> some View {
        GeometryReader { geo in
            cardBody(segment, size: geo.size)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(DropTheme.stage)
        .clipShape(RoundedRectangle(cornerRadius: DropViewerMetrics.cardRadius, style: .continuous))
    }

    /// The black band under the card. Your own drops keep it, empty, so the
    /// card is the same size on every drop and nothing jumps when an event
    /// moves between yours and someone else's.
    private func band(_ segment: DropSegment) -> some View {
        Group {
            if segment.isMine {
                activityBar(segment)
            } else {
                replyBar(segment)
            }
        }
        .frame(height: DropViewerMetrics.bandRow)
        .padding(.horizontal, 12)
        .padding(.vertical, DropViewerMetrics.bandPadding)
        .background(Color.black)
    }

    private func cardBody(_ segment: DropSegment, size: CGSize) -> some View {
        ZStack {
            media(segment)
                .offset(y: replying ? -UIScreen.main.bounds.height * 0.41 : 0)
                .animation(.timingCurve(0.32, 0.72, 0, 1, duration: 0.28), value: replying)
            // Mentions are drawn from the drop's data, never baked into the
            // picture, so they work on video and stay tappable (A2.1). Over
            // the media, under everything that owns its own taps.
            // A2: a shade so the white header and progress bars survive a
            // white photo.
            VStack(spacing: 0) {
                DropTopShade()
                Spacer(minLength: 0)
            }
            // Text and stickers, from either app: drawn only, never touched,
            // so every tap here behaves exactly as before.
            if !segment.stickers.isEmpty {
                DropStickerStage(stickers: .constant(segment.stickers))
                    .offset(y: replying ? -UIScreen.main.bounds.height * 0.41 : 0)
            }
            if !segment.mentions.isEmpty {
                ViewerMentionLayer(mentions: segment.mentions, mediaRect: mediaRect(in: size))
                    .offset(y: replying ? -UIScreen.main.bounds.height * 0.41 : 0)
                    .onPreferenceChange(StickerSizeKey.self) { sizes in
                        stickerSizes.merge(sizes) { _, new in new }
                    }
            }
            // While the reply field is up, the card dims so the field reads
            // clearly and the drop is visibly paused (A1).
            if replying {
                Color.black.opacity(DropViewerMetrics.typingDim)
                    .allowsHitTesting(false)
            }
            // Under the controls, so the heart, the reply field, "by @handle",
            // ••• and Drop in take their own taps; the rest of the drop still
            // steps back and forward and swipes down to close.
            Color.clear
                .contentShape(Rectangle())
                .gesture(DragGesture(minimumDistance: 30).onEnded { value in
                    if value.translation.height > 90 { dismiss(); return }
                    // A4: swiping up on your own drop opens the same sheet
                    // the counts do.
                    if value.translation.height < -60, segment.isMine { showActivity = true }
                })
                .onTapGesture { location in
                    // A chip showing: this tap only puts it away, and the
                    // drop carries on from where it stopped.
                    if chip != nil {
                        chip = nil
                        return
                    }
                    if let hit = target(at: location, segment: segment, size: size) {
                        chip = hit
                        DropsTracking.chipShown(dropId: segment.id, target: hit.kind.rawValue)
                        return
                    }
                    if location.x < size.width * 0.3 { if index > 0 { index -= 1 } }
                    else if index + 1 < segments.count { index += 1 }
                    else { dismiss() }
                }
                .allowsHitTesting(!replying)
            VStack(spacing: 0) {
                HStack(spacing: 4) {
                    ForEach(segments.indices, id: \.self) { item in
                        Capsule().fill(Color.white.opacity(item < index ? 1 : item == index ? 1 : 0.35))
                            .frame(height: 2)
                            .overlay(alignment: .leading) {
                                if item == index {
                                    Capsule().fill(Color.white).scaleEffect(x: progress, y: 1, anchor: .leading)
                                }
                            }
                    }
                }
                .padding(.horizontal, 8)
                .padding(.top, 10)
                HStack(alignment: .center) {
                    VStack(alignment: .leading, spacing: 2) {
                        // Over the drop's media, so the badges take a shadow.
                        NameWithBadges(text: segment.authorName,
                                       isVerified: segment.authorIsVerified,
                                       plan: segment.authorPlan,
                                       nameFont: .system(15, .semibold),
                                       color: .white,
                                       overMedia: true)
                        ZStack(alignment: .leading) {
                            if showHandle {
                                Button("by @\(segment.authorHandle)") { onOpenProfile(segment.authorId) }
                                    .font(.caption)
                            } else {
                                Text(DropRules.ago(segment.postedAt)).font(.caption)
                            }
                        }
                        .frame(height: 18, alignment: .leading)
                    }
                    Spacer()
                    if case .event(let id) = liveRoute {
                        Button("Drop in") { onDropIn(id) }
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(DropTheme.ink)
                            .padding(.horizontal, 14)
                            .frame(height: 36)
                            .background(DropTheme.paper, in: Capsule())
                    }
                    // A3: on every drop now, not just your own.
                    Button { openOptions(segment) } label: {
                        Image(systemName: "ellipsis")
                            .font(.system(size: 20, weight: .semibold))
                            .frame(width: 44, height: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("More options")
                    Button { dismiss() } label: { Image(systemName: "xmark").frame(width: 44, height: 44) }
                }
                .padding(.horizontal, 12)
                Spacer()
                if liveRoute == .mine, let eventId = segment.eventId, let event = store.event(eventId) {
                    Button { dismiss(); onDropIn(event.id) } label: {
                        VStack(alignment: .trailing, spacing: 6) {
                            Text("Event drop")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(.white)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(DropTheme.pink, in: Capsule())
                            HStack(spacing: 6) {
                                DropThumb(url: event.coverURL).frame(width: 28, height: 28).clipShape(Circle())
                                Text(event.name).font(.caption.weight(.semibold))
                            }
                        }
                    }
                    .buttonStyle(.plain)
                    .frame(maxWidth: .infinity, alignment: .trailing)
                    .padding(.trailing, 12)
                    .padding(.bottom, 8)
                }
            }
            .foregroundStyle(.white)
            // A2: the header's own shadow, the same one the badges use.
            .shadow(color: .black.opacity(0.3), radius: 2, y: 1)
            if let chip {
                GeometryReader { geo in
                    TagChip(handle: chip.handle, avatarURL: chip.avatarURL,
                            isVerified: chip.isVerified, plan: chip.plan) {
                        onOpenProfile(chip.userId)
                    }
                    .fixedSize()
                    .position(DropTapTarget.chipPosition(
                        for: chip.at, chip: CGSize(width: 180, height: 40), in: geo.size
                    ))
                }
                .transition(.scale(scale: 0.9).combined(with: .opacity))
            }
        }
        .animation(.easeOut(duration: 0.15), value: chip)
        // A new drop is a clean slate: the chip belongs to the one it was
        // tapped on.
        .onChange(of: segment.id) { _, _ in
            chip = nil
            mediaSize = nil
        }
        .task(id: segment.id) {
            guard segment.kind == .photo else { return }
            mediaSize = await DropMediaSizes.load(segment.mediaURL)
        }
        // **Not** keyed on `paused`. It used to be, which restarted the
        // whole clock every time the reply field opened or closed — a photo
        // began again from zero, and a video seeked back. One task per drop,
        // pausing inside the loop, is what lets it carry on from where it
        // stopped (A1).
        .task(id: segment.id) {
            elapsed = 0
            progress = 0
            if segment.kind == .video { await prepareVideo(segment) }
            await runClock(segment)
        }
    }

    private var isOwner: Bool {
        if case .event(let id) = liveRoute { return store.event(id)?.ownerId == store.meId }
        return false
    }

    /// Drawn over a screen-sized clear view, so a photo filled to the screen's
    /// height can't widen the drop (it pushed the name and reply bar off the
    /// edges).
    private func media(_ segment: DropSegment) -> some View {
        Color.clear
            .overlay {
                if segment.kind == .video {
                    VideoPlayer(player: playerFor == segment.id ? player : nil).disabled(true)
                } else {
                    DropThumb(url: segment.mediaURL)
                }
            }
            .clipped()
            .ignoresSafeArea()
    }

    /// How long this drop is on screen.
    ///
    /// A video runs for its own window — a long upload is cut into
    /// 59-second drops, so that is `end - start`, not the file's length.
    /// A **photo runs for `DropViewerMetrics.photoSeconds`**, which is the
    /// change behind "the drop is stuck": the composer sends 15, 30, 45 or
    /// 60 as the photo's window, so the viewer was holding a still frame
    /// for up to a minute with a progress bar creeping a sixtieth of its
    /// width per second. It read as frozen because, to anyone watching, it
    /// was. See `CLAUDE.md` in this folder.
    static func length(of segment: DropSegment) -> Double {
        segment.kind == .video
            ? max(0.5, segment.end - segment.start)
            : DropViewerMetrics.photoSeconds
    }

    /// Loads the clip and seeks to the start of this drop's window. Playing
    /// and pausing is `runClock`'s job, so there is one thing driving time.
    private func prepareVideo(_ segment: DropSegment) async {
        guard playerFor != segment.id else { return }
        player?.pause()
        let next = AVPlayer(url: segment.mediaURL)
        player = next
        playerFor = segment.id
        while next.currentItem?.status == .unknown, !Task.isCancelled {
            try? await Task.sleep(for: .milliseconds(50))
        }
        if segment.start > 0 {
            _ = await next.seek(to: CMTime(seconds: segment.start, preferredTimescale: 600),
                                toleranceBefore: .zero, toleranceAfter: .zero)
        }
        // A video knows its own size; a photo's is read from its header.
        if let presentation = next.currentItem?.presentationSize, presentation.width > 0 {
            mediaSize = presentation
            DropMediaSizes.remember(presentation, for: segment.mediaURL)
        }
    }

    /// The one clock. Runs for the whole drop, ticks only while nothing is
    /// holding it, and hands over at the end.
    ///
    /// A video's position comes from the player, so the bar and the picture
    /// can't drift apart; a photo's comes from the wall clock. Either way
    /// `elapsed` is what survives a pause.
    private func runClock(_ segment: DropSegment) async {
        let length = Self.length(of: segment)
        var last = Date()
        while !Task.isCancelled {
            try? await Task.sleep(for: .milliseconds(50))
            let now = Date()
            let step = now.timeIntervalSince(last)
            last = now

            if paused {
                if player?.timeControlStatus != .paused { player?.pause() }
                continue
            }
            if segment.kind == .video, let player {
                if player.currentItem?.status == .failed { advance(); return }
                if player.timeControlStatus == .paused { player.play() }
                let position = player.currentTime().seconds
                if position.isFinite { elapsed = max(0, position - segment.start) } else { elapsed += step }
            } else {
                elapsed += step
            }

            progress = min(1, elapsed / length)
            if progress >= 1 { advance(); return }
        }
    }

    /// The next drop, then the next person, then out (A1).
    private func advance() {
        player?.pause()
        if index + 1 < segments.count {
            index += 1
            return
        }
        if let next = nextPersonRoute() {
            activeRoute = next
            index = 0
            return
        }
        dismiss()
    }

    /// Who follows this person in the tray. Only for a person route: your
    /// own drops and an event end where they end.
    private func nextPersonRoute() -> DropRoute? {
        guard !singlePerson, case .person(let id) = liveRoute else { return nil }
        let ordered = store.orderedPeople
        guard let at = ordered.firstIndex(where: { $0.id == id }), at + 1 < ordered.count else { return nil }
        return ordered[(at + 1)...].first { !$0.segments.isEmpty }.map { DropRoute.person($0.id) }
    }

    private var close: some View {
        VStack {
            HStack {
                Button { dismiss() } label: {
                    Image(systemName: "xmark").frame(width: 40, height: 40).background(.white.opacity(0.12), in: Circle())
                }
                .buttonStyle(.plain)
                Spacer()
                // A3: an event of yours with no drops had no menu at all.
                // It opens the same sheet, with only Delete event in it.
                if isOwner {
                    Button { openOptions(nil) } label: {
                        Image(systemName: "ellipsis")
                            .font(.system(size: 20, weight: .semibold))
                            .frame(width: 44, height: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("More options")
                }
            }
            .padding()
            Spacer()
        }
        .foregroundStyle(.white)
    }
}

/// The viewer's own measurements (A1, A2).
enum DropViewerMetrics {
    static let cardRadius: CGFloat = 12
    static let bandRow: CGFloat = 44
    static let bandPadding: CGFloat = 8
    static let topShadeHeight: CGFloat = 128
    static let typingDim = 0.4
    /// A1: how long a photo drop is on screen, Instagram's length. The
    /// composer's 15/30/45/60 is **not** used for this — see
    /// `ViewerView.length(of:)`.
    static let photoSeconds: Double = 5
}

/// Keeps the white header and progress bars readable on white media (A2).
struct DropTopShade: View {
    var body: some View {
        LinearGradient(
            stops: [
                .init(color: .black.opacity(0.55), location: 0),
                .init(color: .black.opacity(0.35), location: 0.5),
                .init(color: .black.opacity(0), location: 1),
            ],
            startPoint: .top, endPoint: .bottom
        )
        .frame(height: DropViewerMetrics.topShadeHeight)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}
