import SwiftUI

public struct DropViewerView: View {
    let store: DropsStore
    let route: ViewerRoute
    var onDropIn: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var index = 0
    @State private var draft = ""
    @State private var replying = false
    @State private var showHandle = false

    private var segments: [DropSegment] {
        switch route {
        case .mine: return store.mine
        case .person(let id): return store.people.first { $0.id == id }?.segments ?? []
        case .event(let id): return store.event(id: id)?.segments ?? []
        }
    }

    public var body: some View {
        let segment = segments.indices.contains(index) ? segments[index] : nil
        ZStack {
            Color(hex: DropsPalette.stage).ignoresSafeArea()
            if let segment {
                AsyncImage(url: segment.mediaURL) { image in image.resizable().scaledToFill() } placeholder: { Color.black }
                    .ignoresSafeArea()
                    .offset(y: replying ? -120 : 0)
                VStack {
                    progress
                    header(segment)
                    Spacer()
                    if segment.isMine {
                        EmptyView()
                    } else {
                        replyBar(segment)
                    }
                }
                .padding(.horizontal, 12)
            } else if case .event(let id) = route, let event = store.event(id: id) {
                VStack(spacing: 16) {
                    Text("No drops for \(event.name)")
                    Text("Be the first to drop.")
                    Button { dismiss(); onDropIn(id) } label: {
                        Image(systemName: "plus").font(.title).frame(width: 72, height: 72)
                            .background(Circle().fill(Color(hex: DropsPalette.blue)))
                    }
                    .buttonStyle(.plain)
                }
                .foregroundStyle(.white)
            }
        }
        .foregroundStyle(.white)
        .task(id: index) {
            draft = ""
            replying = false
            await store.markSeen(ringId: route.id)
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(DropRules.headerSwapSeconds))
                showHandle.toggle()
            }
        }
    }

    private var progress: some View {
        HStack(spacing: 4) {
            ForEach(segments.indices, id: \.self) { item in
                Capsule().fill(item <= index ? Color.white : Color.white.opacity(0.35)).frame(height: 2)
            }
        }
        .padding(.top, 12)
    }

    private func header(_ segment: DropSegment) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(segment.authorName).font(.subheadline.weight(.semibold))
                Text(showHandle ? "by @\(segment.authorHandle)" : segment.postedAt.formatted(.relative(presentation: .named)))
                    .font(.caption)
            }
            Spacer()
            if case .event(let id) = route, store.event(id: id)?.ownerId == store.meId {
                Button("Drop in") { dismiss(); onDropIn(id) }.font(.caption.weight(.bold))
            }
            Button { dismiss() } label: { Image(systemName: "xmark") }
        }
    }

    private func replyBar(_ segment: DropSegment) -> some View {
        HStack {
            TextField("Reply to \(segment.authorName)", text: $draft)
                .textFieldStyle(.roundedBorder)
                .onTapGesture { replying = true }
            Button("Send") {
                let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
                guard !text.isEmpty else { return }
                Task { try? await store.sendReply(segmentId: segment.id, text: text) }
                draft = ""
                replying = false
            }
            .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
        .padding(.bottom, 8)
    }
}
