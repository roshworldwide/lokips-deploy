import SwiftUI
import UIKit
import Combine
import AVFoundation
import AVKit

@MainActor
public struct DropViewerView: View {
    let store: DropsStore
    private let onOpenProfile: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var route: DropViewerRoute
    @State private var index = 0
    @State private var progress: Double = 0
    @State private var draft = ""
    @FocusState private var replying: Bool
    @State private var showHandle = false
    @State private var player: AVPlayer?
    @State private var dragY: CGFloat = 0
    /// Your own drop's views, likes and replies, in a sheet.
    @State private var activityFor: DropSegment?
    @State private var composing = false
    @State private var pendingDelete: PendingDelete?

    private enum PendingDelete {
        case drop(DropSegment)
        case event(String)
    }

    public init(store: DropsStore, route: DropViewerRoute, onOpenProfile: @escaping (String) -> Void = { _ in }) {
        self.store = store
        _route = State(initialValue: route)
        self.onOpenProfile = onOpenProfile
    }

    private var segments: [DropSegment] {
        switch route {
        case .mine: return store.mine
        case .person(let id): return store.people.first { $0.id == id }?.segments ?? []
        case .event(let id): return store.event(id: id)?.segments ?? []
        }
    }

    private var routeEvent: DropEvent? {
        if case .event(let id) = route { return store.event(id: id) }
        return nil
    }

    private var current: DropSegment? { segments.indices.contains(index) ? segments[index] : nil }

    private var isOwnEvent: Bool { routeEvent?.ownerId == store.meId }

    /// Restarts playback when either the drop or the ring changes (the Event drop chip can open the same drop in its event).
    private var playbackKey: String { "\(route.id)|\(current?.id ?? "")" }

    /// The drop pauses while the keyboard is up, while dragging to close, and while a sheet or dialog is open.
    private var paused: Bool { replying || dragY > 0 || composing || pendingDelete != nil || activityFor != nil }

    public var body: some View {
        ZStack {
            Color(dropsHex: DropsPalette.stage).ignoresSafeArea()
            if let segment = current {
                media(segment)
                    .ignoresSafeArea()
                tapZones
                VStack(spacing: 10) {
                    progressBar
                    header(segment)
                    if case .mine = route, let eventId = segment.eventId, let event = store.event(id: eventId) {
                        eventChip(event)
                    }
                    Spacer()
                    if segment.isMine {
                        ownStats(segment)
                    } else if segment.canReply {
                        replyBar(segment)
                    } else {
                        // A private account you don't follow, or replies turned off: the heart only.
                        HStack {
                            likeButton(segment)
                            Spacer()
                        }
                    }
                }
                .padding(.horizontal, 12)
                .padding(.bottom, 8)
            } else if let event = routeEvent {
                emptyEvent(event)
            }
        }
        .foregroundStyle(.white)
        .overlay {
            if let notice = store.notice {
                Text(notice)
                    .font(.subheadline.weight(.semibold))
                    .padding(.horizontal, 18).padding(.vertical, 12)
                    .background(Color(dropsHex: DropsPalette.ink).opacity(0.92), in: Capsule())
                    .foregroundStyle(.white)
                    .allowsHitTesting(false)
            }
        }
        // The reply bar rides on the keyboard (the system's keyboard safe
        // area) while the drop stays full screen behind it. Lifting the whole
        // drop by hand as well moved it twice and left a white gap under it.
        .offset(y: dragY)
        .gesture(
            DragGesture(minimumDistance: 24)
                .onChanged { dragY = max(0, $0.translation.height) }
                .onEnded { value in
                    if value.translation.height > 140 {
                        dismiss()
                    } else {
                        withAnimation(.spring(duration: 0.25)) { dragY = 0 }
                    }
                }
        )
        .task(id: playbackKey) { await play() }
        .task(id: playbackKey) { await swapHeader() }
        .onChange(of: segments.count) { _, count in
            if count == 0 {
                if routeEvent == nil { dismiss() }
            } else if index >= count {
                index = count - 1
            }
        }
        .sheet(item: $activityFor) { segment in
            DropActivitySheet(store: store, segment: segment)
                .presentationDetents([.medium, .large])
        }
        .sheet(isPresented: $composing) {
            if let id = routeEvent?.id {
                DropComposerView(store: store, eventId: id)
            }
        }
        .confirmationDialog(
            deleteTitle,
            isPresented: Binding(get: { pendingDelete != nil }, set: { if !$0 { pendingDelete = nil } }),
            titleVisibility: .visible
        ) {
            Button("Delete", role: .destructive) { confirmDelete() }
            Button("Cancel", role: .cancel) { pendingDelete = nil }
        }
    }

    // MARK: Playback

    private func play() async {
        draft = ""
        replying = false
        progress = 0
        player?.pause()
        player = nil
        let ringId = route.id
        Task { await store.markSeen(ringId: ringId) }
        guard let segment = current else { return }

        let length = segment.kind == .video ? max(segment.end - segment.start, 0.5) : DropRules.photoSeconds
        var video: AVPlayer?
        if segment.kind == .video {
            let next = AVPlayer(url: segment.mediaURL)
            player = next
            video = next
            // Seek only once the item is ready. A video that fails to load is skipped below.
            while next.currentItem?.status == .unknown, !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(50))
            }
            if Task.isCancelled { return }
            if next.currentItem?.status == .readyToPlay, segment.start > 0 {
                _ = await next.seek(to: CMTime(seconds: segment.start, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
            }
        }

        var clock = 0.0
        var finished = false
        while !Task.isCancelled {
            if paused {
                video?.pause()
            } else if let video {
                if video.currentItem?.status == .failed { break }
                if video.timeControlStatus == .paused { video.play() }
                let now = video.currentTime().seconds
                if now.isFinite { clock = now - segment.start }
                if let total = video.currentItem?.duration.seconds, total.isFinite, now.isFinite, now >= total - 0.05 {
                    finished = true
                }
            } else {
                clock += 0.05
            }
            progress = min(max(clock / length, 0), 1)
            if clock >= length || finished { break }
            try? await Task.sleep(for: .milliseconds(50))
        }
        video?.pause()
        if !Task.isCancelled { next() }
    }

    private func swapHeader() async {
        showHandle = false
        while !Task.isCancelled {
            try? await Task.sleep(for: .seconds(DropRules.headerSwapSeconds))
            if Task.isCancelled { return }
            showHandle.toggle()
        }
    }

    private func next() {
        if index + 1 < segments.count { index += 1 } else { dismiss() }
    }

    private func previous() {
        if index > 0 { index -= 1 }
    }

    // MARK: Pieces

    @ViewBuilder
    private func media(_ segment: DropSegment) -> some View {
        Color.black
            .overlay {
                if segment.kind == .video {
                    if let player { DropPlayerLayerView(player: player) }
                } else {
                    AsyncImage(url: segment.mediaURL) { image in image.resizable().scaledToFill() } placeholder: { Color.black }
                }
            }
            .clipped()
            .accessibilityLabel("Drop by \(segment.authorName)")
    }

    /// Tap the left third to go back, anywhere else to go forward. With the keyboard up, a tap only closes it.
    private var tapZones: some View {
        GeometryReader { geo in
            HStack(spacing: 0) {
                Color.clear
                    .contentShape(Rectangle())
                    .frame(width: geo.size.width / 3)
                    .onTapGesture { if replying { replying = false } else { previous() } }
                Color.clear
                    .contentShape(Rectangle())
                    .onTapGesture { if replying { replying = false } else { next() } }
            }
        }
        .ignoresSafeArea()
    }

    private var progressBar: some View {
        HStack(spacing: 4) {
            ForEach(segments.indices, id: \.self) { item in
                GeometryReader { geo in
                    Capsule().fill(Color.white.opacity(0.35))
                        .overlay(alignment: .leading) {
                            Capsule().fill(Color.white).frame(width: geo.size.width * fill(item))
                        }
                }
                .frame(height: 2)
            }
        }
        .padding(.top, 12)
    }

    private func fill(_ item: Int) -> Double {
        if item < index { return 1 }
        if item == index { return progress }
        return 0
    }

    private func header(_ segment: DropSegment) -> some View {
        HStack(spacing: 4) {
            VStack(alignment: .leading, spacing: 2) {
                Text(routeEvent?.name ?? segment.authorName)
                    .font(.subheadline.weight(.semibold))
                    .lineLimit(1)
                if showHandle {
                    Button("by @\(segment.authorHandle)") {
                        dismiss()
                        onOpenProfile(segment.authorId)
                    }
                    .font(.caption)
                    .buttonStyle(.plain)
                } else {
                    Text(segment.postedAt.formatted(.relative(presentation: .named)))
                        .font(.caption)
                }
            }
            Spacer()
            if routeEvent != nil {
                Button("Drop in") { composing = true }
                    .font(.caption.weight(.bold))
                    .padding(.horizontal, 12).padding(.vertical, 7)
                    .background(Color(dropsHex: DropsPalette.blue), in: Capsule())
                    .buttonStyle(.plain)
            }
            if segment.isMine || isOwnEvent {
                Menu {
                    if segment.isMine {
                        Button("Delete drop", role: .destructive) { pendingDelete = .drop(segment) }
                    }
                    if let event = routeEvent, isOwnEvent {
                        Button("Delete event", role: .destructive) { pendingDelete = .event(event.id) }
                    }
                } label: {
                    Image(systemName: "ellipsis").frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .accessibilityLabel("More")
            }
            Button { dismiss() } label: { Image(systemName: "xmark").frame(width: 44, height: 44).contentShape(Rectangle()) }
                .buttonStyle(.plain)
                .accessibilityLabel("Close")
        }
    }

    /// On Your drops, a drop that was posted into an event carries a pink chip that opens the event.
    private func eventChip(_ event: DropEvent) -> some View {
        Button {
            index = 0
            route = .event(event.id)
        } label: {
            HStack(spacing: 8) {
                AsyncImage(url: event.coverURL) { image in image.resizable().scaledToFill() } placeholder: { Color.white.opacity(0.25) }
                    .frame(width: 22, height: 22)
                    .clipShape(Circle())
                Text("Event drop").font(.caption.weight(.bold))
                Text(event.name).font(.caption).lineLimit(1)
            }
            .padding(.leading, 4).padding(.trailing, 12).padding(.vertical, 4)
            .background(Color(dropsHex: DropsPalette.pink), in: Capsule())
        }
        .buttonStyle(.plain)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func likeButton(_ segment: DropSegment) -> some View {
        let isLiked = store.isLiked(segment.id)
        return Button { toggleLike(segment) } label: {
            Image(systemName: isLiked ? "heart.fill" : "heart")
                .font(.title3)
                .foregroundStyle(isLiked ? Color(dropsHex: DropsPalette.pink) : .white)
                // The whole 44 pt square takes the tap. A plain button only
                // takes taps on what it draws, and a tap inside the outline
                // heart fell through to the drop and skipped to the next one.
                .frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(isLiked ? "Unlike" : "Like")
    }

    /// Your own drop: its views and likes as the server counts them (never
    /// invented), opening who saw it and the replies sent to you.
    private func ownStats(_ segment: DropSegment) -> some View {
        HStack {
            Button { activityFor = segment } label: {
                HStack(spacing: 14) {
                    Label("\(segment.viewCount ?? 0)", systemImage: "eye")
                    Label("\(segment.likeCount ?? 0)", systemImage: "heart")
                    Text("Activity").font(.caption.weight(.semibold))
                }
                .font(.subheadline.weight(.semibold))
                .padding(.horizontal, 14).padding(.vertical, 9)
                .background(Color.black.opacity(0.35), in: Capsule())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("\(segment.viewCount ?? 0) views, \(segment.likeCount ?? 0) likes. Activity")
            .accessibilityIdentifier("drop-activity")
            Spacer()
        }
    }

    private func replyBar(_ segment: DropSegment) -> some View {
        HStack(spacing: 8) {
            likeButton(segment)
            TextField("", text: $draft, prompt: Text("Reply to \(segment.authorName)").foregroundStyle(.white.opacity(0.7)))
                .focused($replying)
                .submitLabel(.send)
                .onSubmit { send(segment) }
                .padding(.horizontal, 16)
                .frame(height: 44)
                .background(Capsule().stroke(Color.white.opacity(0.6), lineWidth: 1))
            Button { send(segment) } label: {
                Image(systemName: "paperplane.fill").frame(width: 44, height: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            .accessibilityLabel("Send")
        }
    }

    private func emptyEvent(_ event: DropEvent) -> some View {
        VStack(spacing: 14) {
            HStack {
                Spacer()
                if isOwnEvent {
                    Menu {
                        Button("Delete event", role: .destructive) { pendingDelete = .event(event.id) }
                    } label: {
                        Image(systemName: "ellipsis").frame(width: 44, height: 44).contentShape(Rectangle())
                    }
                    .accessibilityLabel("More")
                }
                Button { dismiss() } label: { Image(systemName: "xmark").frame(width: 44, height: 44).contentShape(Rectangle()) }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Close")
            }
            Spacer()
            Button { composing = true } label: {
                Image(systemName: "plus")
                    .font(.title.weight(.semibold))
                    .frame(width: 76, height: 76)
                    .background(Circle().fill(Color(dropsHex: DropsPalette.blue)))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Drop in \(event.name)")
            Text("No drops for \(event.name).").font(.headline)
            Text("Be the first to drop.").font(.subheadline).opacity(0.8)
            Spacer()
        }
        .padding(.horizontal, 12)
    }

    // MARK: Actions

    private func toggleLike(_ segment: DropSegment) {
        let now = !store.isLiked(segment.id)
        Task { await store.setLiked(segmentId: segment.id, liked: now) }
    }

    private func send(_ segment: DropSegment) {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        Task {
            do {
                try await store.sendReply(segmentId: segment.id, text: text)
            } catch {
                store.notice = "Reply not sent. Try again."
            }
        }
        draft = ""
        replying = false
    }

    private var deleteTitle: String {
        if case .some(.event) = pendingDelete { return "Delete this event?" }
        return "Delete this drop?"
    }

    private func confirmDelete() {
        guard let target = pendingDelete else { return }
        pendingDelete = nil
        Task {
            switch target {
            case .drop(let segment):
                await store.deleteDrop(id: segment.id, eventId: segment.eventId)
            case .event(let id):
                await store.deleteEvent(id: id)
                dismiss()
            }
        }
    }
}

/// Plays a drop video edge to edge, with no player controls.
struct DropPlayerLayerView: UIViewRepresentable {
    let player: AVPlayer

    func makeUIView(context: Context) -> DropPlayerUIView {
        let view = DropPlayerUIView()
        view.playerLayer.videoGravity = .resizeAspectFill
        view.playerLayer.player = player
        return view
    }

    func updateUIView(_ view: DropPlayerUIView, context: Context) {
        view.playerLayer.player = player
    }
}

final class DropPlayerUIView: UIView {
    override class var layerClass: AnyClass { AVPlayerLayer.self }
    var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
}
