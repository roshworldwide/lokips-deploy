import SwiftUI

@MainActor
public struct DropsFeatureView: View {
    @State private var store: DropsStore
    private let onOpenProfile: (String) -> Void
    @State private var showMore = false
    @State private var creating = false
    @State private var picking = false
    @State private var pendingEvent: String?
    @State private var composerOpen = false
    @State private var viewer: DropViewerRoute?
    /// The app's own lower nav bar, under the page (Drops current).
    private let bottomBar: AnyView?

    /// `onOpenProfile` receives a user id when someone taps "by @handle" in the viewer.
    public init(store: DropsStore, bottomBar: AnyView? = nil, onOpenProfile: @escaping (String) -> Void = { _ in }) {
        _store = State(initialValue: store)
        self.bottomBar = bottomBar
        self.onOpenProfile = onOpenProfile
    }

    public var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    // In the page, not the toolbar: iOS 26+ draws a toolbar
                    // item in a round glass button, which cut it to "D…".
                    Text("Drops")
                        .font(.title2.weight(.bold))
                        .foregroundStyle(Color(dropsHex: DropsPalette.blue))
                        .accessibilityAddTraits(.isHeader)
                        .padding(.top, 8)
                    tray
                    Text("drop your moments")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity)
                    peopleGrid
                    if !store.events.isEmpty {
                        eventsGrid
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 24)
            }
            .refreshable { await store.refresh() }
            // Above the lower nav bar, not over its items. The upload banner
            // is the app shell's (MainTabView), so it shows on any screen.
            .overlay(alignment: .bottom) {
                if let notice = store.notice {
                    Text(notice)
                        .font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 18).padding(.vertical, 12)
                        .background(Color(dropsHex: DropsPalette.ink), in: Capsule())
                        .foregroundStyle(.white)
                        .padding(.bottom, 16)
                        .transition(.move(edge: .bottom).combined(with: .opacity))
                }
            }
            .safeAreaInset(edge: .bottom, spacing: 0) { bottomBar }
            .toolbar(.hidden, for: .navigationBar)
        }
        .tint(Color(dropsHex: DropsPalette.blue))
        .task { await store.refresh() }
        .sheet(isPresented: $creating) { DropCreateEventView(store: store) }
        .sheet(isPresented: $picking, onDismiss: openPendingEvent) {
            DropPickEventView(store: store) { pendingEvent = $0 }
        }
        .sheet(isPresented: $composerOpen) { DropComposerView(store: store, eventId: nil) }
        .fullScreenCover(item: $viewer) { route in
            DropViewerView(store: store, route: route, onOpenProfile: onOpenProfile)
        }
        .animation(.easeOut(duration: 0.2), value: store.notice)
        .task(id: store.notice) {
            guard store.notice != nil else { return }
            do {
                try await Task.sleep(for: .seconds(2.5))
                store.notice = nil
            } catch {}
        }
    }

    private func openPendingEvent() {
        guard let id = pendingEvent else { return }
        pendingEvent = nil
        viewer = .event(id)
    }

    private var tray: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 14) {
                if let latest = store.mine.last {
                    ringButton(title: "Your drop", url: latest.mediaURL, unseen: store.mineUnseen) { viewer = .mine }
                }
                ForEach(store.events.filter { $0.ownerId == store.meId }) { event in
                    ringButton(title: event.name, url: event.coverURL, unseen: event.unseen) { viewer = .event(event.id) }
                }
                addButton(title: "+ Drop", system: "plus") { composerOpen = true }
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
                    ringButton(title: person.name, url: person.avatarURL, unseen: person.unseen, isPerson: true) { viewer = .person(person.id) }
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

    /// A person's ring shows their Lokips avatar, or their initial like
    /// everywhere else in the app (a blank grey disc said nothing).
    private func ringButton(title: String, url: URL?, unseen: Bool, isPerson: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(spacing: 6) {
                Group {
                    if isPerson {
                        UserAvatar(name: title, imageURL: url?.absoluteString, size: 68)
                    } else {
                        AsyncImage(url: url) { image in image.resizable().scaledToFill() } placeholder: { Color.gray.opacity(0.2) }
                    }
                }
                    .frame(width: 68, height: 68).clipShape(Circle())
                    // The ring reads as its name, not "P, Priya Sharma".
                    .accessibilityHidden(true)
                    .padding(3)
                    .background(Circle().stroke(Color(dropsHex: unseen ? DropsPalette.blue : DropsPalette.silver), lineWidth: 2.5))
                Text(title).font(.caption2).lineLimit(2).multilineTextAlignment(.center).frame(width: 72)
            }
        }
        .buttonStyle(.plain)
    }

    private func addButton(title: String, system: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(spacing: 6) {
                Image(systemName: system).frame(width: 68, height: 68)
                    .background(Circle().stroke(Color(dropsHex: DropsPalette.blue), lineWidth: 2))
                Text(title).font(.caption2).frame(width: 72)
            }
        }
        .buttonStyle(.plain)
    }
}

public enum DropViewerRoute: Identifiable, Hashable {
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
    init(dropsHex hex: String) {
        let value = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var int: UInt64 = 0
        Scanner(string: value).scanHexInt64(&int)
        self.init(.sRGB, red: Double((int >> 16) & 0xFF) / 255, green: Double((int >> 8) & 0xFF) / 255, blue: Double(int & 0xFF) / 255, opacity: 1)
    }
}

public extension DropTextFont {
    /// System font for the text tool. Nothing is downloaded.
    func font(size: CGFloat) -> Font {
        switch self {
        case .classic: return .system(size: size, weight: .semibold)
        case .strong: return .system(size: size, weight: .black)
        case .serif: return .system(size: size, weight: .bold, design: .serif)
        case .mono: return .system(size: size, weight: .medium, design: .monospaced)
        }
    }
}
