import SwiftUI
import PhotosUI

struct DropsFeature: View {
    /// The session's one store (B2), not one of this screen's own: Messages
    /// and Profile open the same drops and share its seen state.
    var store: DropsStore
    var onOpenProfile: (String) -> Void
    @State private var route: DropRoute?
    @State private var creating = false
    @State private var picking = false
    // Adding media starts with the system picker, not with a screen of ours:
    // the composer is only presented once something has been chosen, so the
    // picker is owned here rather than inside it. `draft` carries the pick and
    // the event it belongs to, so the composer always opens with media in hand.
    @State private var pickingMedia = false
    @State private var picked: PhotosPickerItem?
    @State private var composerEvent: String?
    @State private var draft: DropDraft?
    /// A notification asked for one drop in particular (A2.2).
    @State private var openOn: String?

    init(store: DropsStore, onOpenProfile: @escaping (String) -> Void = { _ in }) {
        self.store = store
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
                HomeView(store: store, openUpload: { addMedia(eventId: nil) }, openCreate: { creating = true }, openPick: { picking = true }, open: { route = $0 })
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
        .photosPicker(isPresented: $pickingMedia, selection: $picked, matching: .any(of: [.images, .videos]))
        .onChange(of: picked) { _, item in
            // Cancelling the picker leaves `picked` nil and nothing is presented,
            // so the user stays on Drops instead of an empty composer.
            if let item { draft = DropDraft(media: item, eventId: composerEvent) }
        }
        .fullScreenCover(item: $route) { item in
            ViewerView(store: store, route: item, onOpenProfile: onOpenProfile,
                       onDropIn: { id in addMedia(eventId: id) },
                       startDropId: openOn)
        }
        .onChange(of: route) { _, open in
            // The drop to start on belongs to the viewer that is opening;
            // clearing it here keeps the next open at the top.
            if open == nil { openOn = nil }
        }
        .onReceive(NotificationCenter.default.publisher(for: .lokipsOpenDrops)) { note in
            guard let dropId = note.userInfo?["dropId"] as? String else { return }
            Task {
                guard let found = await store.ensureDrop(id: dropId), found.available else {
                    store.notice = "This drop is no longer available."
                    return
                }
                openOn = dropId
                route = found.route
            }
        }
        .fullScreenCover(isPresented: $creating) { CreateEventView(store: store) }
        .fullScreenCover(isPresented: $picking) { PickEventView(store: store) { route = .event($0) } }
        .fullScreenCover(item: $draft) { draft in
            ComposerView(store: store, eventId: draft.eventId, media: draft.media)
        }
    }

    private func addMedia(eventId: String?) {
        composerEvent = eventId
        // Cleared first: picking the same asset twice in a row has to read as a
        // change, or the second pick never reaches the composer.
        picked = nil
        pickingMedia = true
    }
}

/// A drop being made: the media the system picker returned and the event it
/// belongs to, if any.
private struct DropDraft: Identifiable {
    let id = UUID()
    let media: PhotosPickerItem
    let eventId: String?
}
