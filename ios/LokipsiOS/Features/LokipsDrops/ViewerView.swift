import SwiftUI
import AVKit

struct ViewerView: View {
    @Bindable var store: DropsStore
    var route: DropRoute
    var onOpenProfile: (String) -> Void
    var onDropIn: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var index = 0
    @State private var draft = ""
    @State private var replying = false
    @State private var showHandle = false
    @State private var menu = false
    @State private var liked: Set<String> = []
    @State private var progress: Double = 0
    @State private var player: AVPlayer?
    @State private var playerFor: String?

    private var segments: [DropSegment] {
        switch route {
        case .mine: return store.mine
        case .person(let id): return store.people.first { $0.id == id }?.segments ?? []
        case .event(let id): return store.event(id)?.segments ?? []
        }
    }

    var body: some View {
        ZStack {
            DropTheme.stage.ignoresSafeArea()
            if let segment = segments.indices.contains(index) ? segments[index] : nil {
                story(segment)
            } else if case .event(let id) = route, let event = store.event(id) {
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
        .task(id: index) {
            draft = ""
            replying = false
            progress = 0
            await store.markSeen(route.id)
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
            if case .event(let id) = route, store.event(id)?.ownerId == store.meId {
                Button("Delete event", role: .destructive) {
                    Task { await store.deleteEvent(id); dismiss() }
                }
            }
            Button("Cancel", role: .cancel) {}
        }
        .onDisappear { player?.pause() }
    }

    private var current: DropSegment? { segments.indices.contains(index) ? segments[index] : nil }

    private func story(_ segment: DropSegment) -> some View {
        ZStack {
            media(segment)
                .offset(y: replying ? -UIScreen.main.bounds.height * 0.41 : 0)
                .animation(.timingCurve(0.32, 0.72, 0, 1, duration: 0.28), value: replying)
            // Under the controls, so the heart, the reply field, "by @handle",
            // ••• and Drop in take their own taps; the rest of the drop still
            // steps back and forward and swipes down to close.
            Color.clear
                .contentShape(Rectangle())
                .gesture(DragGesture(minimumDistance: 30).onEnded { value in
                    if value.translation.height > 90 { dismiss() }
                })
                .onTapGesture { location in
                    if location.x < UIScreen.main.bounds.width * 0.3 { if index > 0 { index -= 1 } }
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
                        Text(segment.authorName).font(.subheadline.weight(.semibold))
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
                    if case .event(let id) = route {
                        Button("Drop in") { onDropIn(id) }
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(DropTheme.ink)
                            .padding(.horizontal, 14)
                            .frame(height: 36)
                            .background(DropTheme.paper, in: Capsule())
                    }
                    if segment.isMine || isOwner {
                        Button { menu = true } label: { Image(systemName: "ellipsis").frame(width: 44, height: 44) }
                    }
                    Button { dismiss() } label: { Image(systemName: "xmark").frame(width: 44, height: 44) }
                }
                .padding(.horizontal, 12)
                Spacer()
                if route == .mine, let eventId = segment.eventId, let event = store.event(eventId) {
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
                if !segment.isMine {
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
                        TextField("Reply to \(segment.authorName)", text: $draft)
                            .padding(.horizontal, 14)
                            .frame(height: 44)
                            .background(.white.opacity(0.16), in: Capsule())
                            .overlay(Capsule().stroke(.white.opacity(0.45), lineWidth: 1))
                            .onTapGesture { replying = true }
                        Button {
                            let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
                            guard !text.isEmpty else { return }
                            Task { try? await store.sendReply(segmentId: segment.id, text: text) }
                            draft = ""
                            replying = false
                        } label: {
                            Image(systemName: "paperplane.fill")
                        }
                        .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                    .padding(.horizontal, 12)
                    .padding(.bottom, 12)
                }
            }
            .foregroundStyle(.white)
        }
        .task(id: "\(segment.id)-\(replying)") {
            if segment.kind == .video { await playVideo(segment); return }
            player?.pause()
            guard !replying, segment.kind == .photo else { return }
            let length = max(1, segment.end - segment.start)
            let started = Date()
            while !Task.isCancelled && !replying {
                let gone = Date().timeIntervalSince(started)
                progress = min(1, gone / length)
                if progress >= 1 { if index + 1 < segments.count { index += 1 } else { dismiss() }; return }
                try? await Task.sleep(for: .milliseconds(50))
            }
        }
    }

    private var isOwner: Bool {
        if case .event(let id) = route { return store.event(id)?.ownerId == store.meId }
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

    /// Plays the drop's window of the video (a long video is cut into
    /// 59-second drops), the progress bar following it; paused while replying,
    /// then on to the next drop.
    private func playVideo(_ segment: DropSegment) async {
        guard !replying else { player?.pause(); return }
        if playerFor != segment.id {
            player?.pause()
            let next = AVPlayer(url: segment.mediaURL)
            player = next
            playerFor = segment.id
            while next.currentItem?.status == .unknown, !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(50))
            }
            if segment.start > 0 {
                _ = await next.seek(to: CMTime(seconds: segment.start, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
            }
        }
        guard let player else { return }
        let length = max(0.5, segment.end - segment.start)
        while !Task.isCancelled && !replying {
            if player.currentItem?.status == .failed { break }
            if player.timeControlStatus == .paused { player.play() }
            let now = player.currentTime().seconds
            if now.isFinite { progress = min(1, max(0, (now - segment.start) / length)) }
            let total = player.currentItem?.duration.seconds ?? .nan
            if progress >= 1 || (total.isFinite && now >= total - 0.05) { break }
            try? await Task.sleep(for: .milliseconds(50))
        }
        guard !Task.isCancelled, !replying else { player.pause(); return }
        player.pause()
        if index + 1 < segments.count { index += 1 } else { dismiss() }
    }

    private var close: some View {
        VStack {
            HStack {
                Button { dismiss() } label: {
                    Image(systemName: "xmark").frame(width: 40, height: 40).background(.white.opacity(0.12), in: Circle())
                }
                .buttonStyle(.plain)
                Spacer()
            }
            .padding()
            Spacer()
        }
        .foregroundStyle(.white)
    }
}
