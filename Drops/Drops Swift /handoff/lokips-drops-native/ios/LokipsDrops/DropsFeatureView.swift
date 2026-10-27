import SwiftUI

public struct DropsFeatureView: View {
    @State private var store: DropsStore
    @State private var showMore = false
    @State private var creating = false
    @State private var picking = false
    @State private var composerEvent: String?
    @State private var composerOpen = false
    @State private var viewer: ViewerRoute?

    public init(store: DropsStore) {
        _store = State(initialValue: store)
    }

    public var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    tray
                    Text("drop your moments")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity)
                    peopleGrid
                    eventsGrid
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 24)
            }
            .navigationTitle("Drops")
            .navigationBarTitleDisplayMode(.inline)
        }
        .tint(Color(hex: DropsPalette.blue))
        .task { await store.refresh() }
        .sheet(isPresented: $creating) { CreateEventView(store: store) }
        .sheet(isPresented: $picking) { PickEventView(store: store) { viewer = .event($0) } }
        .sheet(isPresented: $composerOpen) { ComposerView(store: store, eventId: composerEvent) }
        .fullScreenCover(item: $viewer) { route in
            DropViewerView(store: store, route: route) { eventId in
                composerEvent = eventId
                composerOpen = true
            }
        }
        .overlay(alignment: .top) {
            if let label = store.uploadingLabel {
                Text(label).font(.footnote.weight(.semibold)).padding(12)
                    .background(.black.opacity(0.85), in: Capsule()).foregroundStyle(.white).padding(.top, 8)
            }
        }
    }

    private var tray: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 14) {
                if let latest = store.mine.last {
                    ringButton(title: "Your drop", url: latest.mediaURL, unseen: true) { viewer = .mine }
                }
                ForEach(store.events.filter { $0.ownerId == store.meId }) { event in
                    ringButton(title: event.name, url: event.coverURL, unseen: event.unseen) { viewer = .event(event.id) }
                }
                addButton(title: "+ Drop", system: "plus") { composerEvent = nil; composerOpen = true }
                addButton(title: "New event", system: "plus") { creating = true }
                addButton(title: "Drop in", system: "party.popper") { picking = true }
            }
        }
    }

    private var peopleGrid: some View {
        let all = store.orderedPeople
        let shown = showMore ? all : Array(all.prefix(DropRules.peoplePage))
        return VStack(alignment: .leading, spacing: 8) {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 4), spacing: 16) {
                ForEach(shown) { person in
                    ringButton(title: person.name, url: person.avatarURL, unseen: person.unseen) { viewer = .person(person.id) }
                }
            }
            if all.count > DropRules.peoplePage {
                Button(showMore ? "Less" : "More") { showMore.toggle() }
                    .font(.subheadline.weight(.semibold))
            }
        }
    }

    private var eventsGrid: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Event drops").font(.headline)
            LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 4), spacing: 16) {
                ForEach(store.events) { event in
                    VStack(spacing: 4) {
                        ringButton(title: event.name, url: event.coverURL, unseen: event.unseen) { viewer = .event(event.id) }
                        Text(event.dropCountLabel).font(.caption2).foregroundStyle(.secondary)
                    }
                }
            }
        }
    }

    private func ringButton(title: String, url: URL?, unseen: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(spacing: 6) {
                AsyncImage(url: url) { image in image.resizable().scaledToFill() } placeholder: { Color.gray.opacity(0.2) }
                    .frame(width: 68, height: 68).clipShape(Circle())
                    .padding(3)
                    .background(Circle().stroke(Color(hex: unseen ? DropsPalette.blue : DropsPalette.silver), lineWidth: 2.5))
                Text(title).font(.caption2).lineLimit(2).multilineTextAlignment(.center).frame(width: 72)
            }
        }
        .buttonStyle(.plain)
    }

    private func addButton(title: String, system: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(spacing: 6) {
                Image(systemName: system).frame(width: 68, height: 68)
                    .background(Circle().stroke(Color(hex: DropsPalette.blue), lineWidth: 2))
                Text(title).font(.caption2).frame(width: 72)
            }
        }
        .buttonStyle(.plain)
    }
}

public enum ViewerRoute: Identifiable, Hashable {
    case mine, person(String), event(String)
    public var id: String {
        switch self {
        case .mine: return "me"
        case .person(let id): return id
        case .event(let id): return "event:\(id)"
        }
    }
}

extension Color {
    init(hex: String) {
        let value = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var int: UInt64 = 0
        Scanner(string: value).scanHexInt64(&int)
        self.init(.sRGB, red: Double((int >> 16) & 0xFF) / 255, green: Double((int >> 8) & 0xFF) / 255, blue: Double(int & 0xFF) / 255, opacity: 1)
    }
}
