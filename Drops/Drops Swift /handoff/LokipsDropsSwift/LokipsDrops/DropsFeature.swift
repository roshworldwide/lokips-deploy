import SwiftUI

public struct DropsFeature: View {
    @State private var store: DropsStore
    var onOpenProfile: (String) -> Void
    @State private var route: DropRoute?
    @State private var creating = false
    @State private var picking = false
    @State private var composer = false
    @State private var composerEvent: String?

    public init(api: DropsServing, meId: String, onOpenProfile: @escaping (String) -> Void = { _ in }) {
        _store = State(initialValue: DropsStore(meId: meId, api: api))
        self.onOpenProfile = onOpenProfile
    }

    public var body: some View {
        ZStack(alignment: .topLeading) {
            DropTheme.paper.ignoresSafeArea()
            VStack(alignment: .leading, spacing: 0) {
                Text("Drops")
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundStyle(DropTheme.blue)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .frame(height: 56)
                    .padding(.horizontal, 16)
                    .background(DropTheme.paper)
                HomeView(store: store, openUpload: { composerEvent = nil; composer = true }, openCreate: { creating = true }, openPick: { picking = true }, open: { route = $0 })
            }
            if store.uploading {
                HStack(spacing: 12) {
                    RoundedRectangle(cornerRadius: 10).fill(.white.opacity(0.12)).frame(width: 44, height: 44)
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Uploading your drop").font(.subheadline.weight(.semibold))
                        Capsule().fill(DropTheme.blue).frame(height: 4)
                    }
                }
                .padding(10)
                .background(DropTheme.ink, in: RoundedRectangle(cornerRadius: 16))
                .foregroundStyle(DropTheme.paper)
                .padding(.horizontal, 12)
                .padding(.top, 8)
            }
        }
        .task { DropTheme.registerFonts(); await store.refresh() }
        .fullScreenCover(item: $route) { item in
            ViewerView(store: store, route: item, onOpenProfile: onOpenProfile) { id in
                composerEvent = id
                composer = true
            }
        }
        .fullScreenCover(isPresented: $creating) { CreateEventView(store: store) }
        .fullScreenCover(isPresented: $picking) { PickEventView(store: store) { route = .event($0) } }
        .fullScreenCover(isPresented: $composer) { ComposerView(store: store, eventId: composerEvent) }
    }
}
