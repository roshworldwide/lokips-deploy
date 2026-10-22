import SwiftUI
import PhotosUI
import AVKit
import CoreTransferable
import UniformTypeIdentifiers
import UIKit

// MARK: Create event

@MainActor
struct DropCreateEventView: View {
    let store: DropsStore
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var location = ""
    @State private var hours = EventHours.h24.rawValue
    @State private var picker: PhotosPickerItem?
    @State private var coverImage: UIImage?
    @State private var coverJPEG: Data?
    @State private var saving = false
    @State private var error: String?
    @State private var liveName: String?

    private var canCreate: Bool {
        name.trimmed.count >= 2 && location.trimmed.count >= 2 && coverJPEG != nil && !saving
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Event name", text: $name)
                }
                Section("Cover") {
                    PhotosPicker(selection: $picker, matching: .images) {
                        HStack(spacing: 12) {
                            if let coverImage {
                                Image(uiImage: coverImage)
                                    .resizable()
                                    .scaledToFill()
                                    .frame(width: 56, height: 56)
                                    .clipShape(RoundedRectangle(cornerRadius: 12))
                                    .overlay(alignment: .topTrailing) {
                                        Image(systemName: "checkmark.circle.fill")
                                            .symbolRenderingMode(.palette)
                                            .foregroundStyle(.white, Color(dropsHex: DropsPalette.blue))
                                            .padding(3)
                                    }
                            }
                            Text(coverImage == nil ? "Choose from your photos" : "Change cover")
                        }
                    }
                }
                Section("Period") {
                    Picker("Period", selection: $hours) {
                        ForEach(EventHours.allCases) { Text($0.label).tag($0.rawValue) }
                    }
                    .pickerStyle(.segmented)
                }
                Section("Location") {
                    TextField("Location", text: $location)
                }
                if let error {
                    Section { Text(error).foregroundStyle(.red) }
                }
            }
            .navigationTitle("New event")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button(saving ? "Creating…" : "Create") { Task { await create() } }
                        .disabled(!canCreate || liveName != nil)
                }
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
            }
            .onChange(of: picker) { _, item in
                Task { await loadCover(item) }
            }
            .overlay {
                if let liveName { successMark(liveName) }
            }
        }
    }

    /// Closes itself after 2 seconds, or with the X.
    private func successMark(_ title: String) -> some View {
        ZStack(alignment: .topTrailing) {
            Color(.systemBackground).ignoresSafeArea()
            VStack(spacing: 12) {
                Image(systemName: "checkmark.circle.fill")
                    .font(.system(size: 64))
                    .foregroundStyle(Color(dropsHex: DropsPalette.blue))
                Text("\(title) is live.").font(.headline)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            Button { dismiss() } label: { Image(systemName: "xmark").frame(width: 44, height: 44) }
                .padding(8)
                .accessibilityLabel("Close")
        }
        .task {
            do {
                try await Task.sleep(for: .seconds(2))
                dismiss()
            } catch {}
        }
    }

    private func loadCover(_ item: PhotosPickerItem?) async {
        guard let item else { return }
        guard let data = try? await item.loadTransferable(type: Data.self), let image = UIImage(data: data) else {
            error = "Couldn't open that photo."
            return
        }
        let scaled = image.dropsScaledDown(maxSide: 1600)
        coverImage = scaled
        coverJPEG = scaled.jpegData(compressionQuality: 0.85)
        error = nil
    }

    private func create() async {
        guard let coverJPEG else { return }
        saving = true
        error = nil
        defer { saving = false }
        do {
            let created = try await store.createEvent(name: name.trimmed, coverJPEG: coverJPEG, location: location.trimmed, hours: hours)
            liveName = created.name
        } catch {
            self.error = "Couldn't create the event. Try again."
        }
    }
}

// MARK: Drop in event (search)

@MainActor
struct DropPickEventView: View {
    let store: DropsStore
    var onOpen: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @State private var submitted = ""
    @FocusState private var searchFocused: Bool

    private var results: [DropEvent] {
        let q = submitted.trimmed.lowercased()
        guard !q.isEmpty else { return store.events }
        return store.events.filter { $0.name.lowercased().contains(q) || $0.location.lowercased().contains(q) }
    }

    /// Shown while typing. Hidden once the typed text has been searched.
    private var suggestions: [String] {
        let q = query.trimmed.lowercased()
        guard !q.isEmpty, query.trimmed != submitted else { return [] }
        var seen = Set<String>()
        return store.events
            .flatMap { [$0.name, $0.location] }
            .filter { $0.lowercased().contains(q) && seen.insert($0).inserted }
            .prefix(6)
            .map { $0 }
    }

    var body: some View {
        NavigationStack {
            List {
                if submitted.isEmpty {
                    Text("Choose the event to drop in")
                } else {
                    Text(dropsResultsLabel(count: results.count, query: submitted))
                }
                ForEach(results) { event in
                    Button {
                        onOpen(event.id)
                        dismiss()
                    } label: {
                        HStack(spacing: 12) {
                            AsyncImage(url: event.coverURL) { $0.resizable().scaledToFill() } placeholder: { Color.gray.opacity(0.2) }
                                .frame(width: 48, height: 48).clipShape(Circle())
                                .padding(2)
                                .overlay(Circle().stroke(Color(dropsHex: event.unseen ? DropsPalette.blue : DropsPalette.silver), lineWidth: 2))
                            VStack(alignment: .leading) {
                                Text(event.name).font(.subheadline.weight(.semibold))
                                Text("\(event.location) · \(event.dropCountLabel)").font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            }
            .navigationTitle("Drop in event")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
            }
            .safeAreaInset(edge: .top) {
                VStack(spacing: 8) {
                    searchField
                    if !suggestions.isEmpty {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack {
                                ForEach(suggestions, id: \.self) { item in
                                    Button(item) {
                                        query = item
                                        submit()
                                    }
                                    .buttonStyle(.bordered)
                                }
                            }
                            .padding(.horizontal)
                        }
                    }
                }
                .padding(.vertical, 8)
                .background(.bar)
            }
        }
    }

    /// Pill field and a blue circle with a white arrow. The cross clears the text, opens the keyboard
    /// and keeps the current results until the next search.
    private var searchField: some View {
        HStack(spacing: 8) {
            HStack(spacing: 6) {
                TextField("search for events name or location", text: $query)
                    .focused($searchFocused)
                    .submitLabel(.search)
                    .onSubmit { submit() }
                if !query.isEmpty {
                    Button {
                        query = ""
                        searchFocused = true
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                    }
                    .buttonStyle(.plain)
                    .foregroundStyle(.secondary)
                    .accessibilityLabel("Clear")
                }
            }
            .padding(.horizontal, 16)
            .frame(height: 44)
            .overlay(Capsule().stroke(Color.secondary.opacity(0.4)))
            Button { submit() } label: {
                Image(systemName: "arrow.right")
                    .font(.headline)
                    .foregroundStyle(.white)
                    .frame(width: 44, height: 44)
                    .background(Circle().fill(Color(dropsHex: DropsPalette.blue)))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Search")
        }
        .padding(.horizontal)
    }

    private func submit() {
        submitted = query.trimmed
        searchFocused = false
    }
}

// MARK: Composer

/// A photo or video picked from the system photo picker, copied into this app's temp folder.
/// The system picker needs no photo-library permission, so there is no permission screen.
struct DropPickedMedia: Transferable {
    let url: URL
    let kind: DropMediaKind

    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(importedContentType: .movie) { received in
            DropPickedMedia(url: try copyToTemp(received.file), kind: .video)
        }
        FileRepresentation(importedContentType: .image) { received in
            DropPickedMedia(url: try copyToTemp(received.file), kind: .photo)
        }
    }

    static func copyToTemp(_ source: URL) throws -> URL {
        let target = FileManager.default.temporaryDirectory
            .appendingPathComponent(UUID().uuidString)
            .appendingPathExtension(source.pathExtension)
        try FileManager.default.copyItem(at: source, to: target)
        return target
    }
}

@MainActor
struct DropComposerView: View {
    let store: DropsStore
    let eventId: String?
    @Environment(\.dismiss) private var dismiss
    @State private var picker: PhotosPickerItem?
    @State private var picked: DropPickedMedia?
    @State private var previewImage: UIImage?
    @State private var previewPlayer: AVPlayer?
    @State private var loading = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            VStack(spacing: 16) {
                preview
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                if let error {
                    Text(error).font(.footnote).foregroundStyle(.red).multilineTextAlignment(.center)
                }
                PhotosPicker(picked == nil ? "Choose a photo or video" : "Choose another", selection: $picker, matching: .any(of: [.images, .videos]))
                Button {
                    drop()
                } label: {
                    Text(eventId == nil ? "Drop it" : "Drop in event")
                        .font(.headline)
                        .frame(minWidth: 200)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .disabled(picked == nil || loading)
            }
            .padding()
            .navigationTitle(eventId == nil ? "New drop" : "Drop in event")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } } }
            .onChange(of: picker) { _, item in
                Task { await load(item) }
            }
            .onDisappear { previewPlayer?.pause() }
        }
    }

    @ViewBuilder
    private var preview: some View {
        if loading {
            ProgressView()
        } else if let previewImage {
            Image(uiImage: previewImage)
                .resizable()
                .scaledToFit()
                .clipShape(RoundedRectangle(cornerRadius: 16))
        } else if let previewPlayer {
            VideoPlayer(player: previewPlayer)
                .clipShape(RoundedRectangle(cornerRadius: 16))
        } else {
            ContentUnavailableView("Pick a moment", systemImage: "photo.on.rectangle", description: Text("Choose a photo or video from your library."))
        }
    }

    private func load(_ item: PhotosPickerItem?) async {
        guard let item else { return }
        loading = true
        error = nil
        picked = nil
        previewImage = nil
        previewPlayer?.pause()
        previewPlayer = nil
        defer { loading = false }

        guard let media = try? await item.loadTransferable(type: DropPickedMedia.self) else {
            error = "Couldn't open that file."
            return
        }
        let size = (try? media.url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
        guard size <= DropRules.maxBytes else {
            let shown = ByteCountFormatter.string(fromByteCount: Int64(size), countStyle: .file)
            error = "That file is \(shown). The limit is 200 MB."
            return
        }

        switch media.kind {
        case .photo:
            // Photos go up as JPEG, whatever the library stored (often HEIC).
            guard let image = UIImage(contentsOfFile: media.url.path)?.dropsScaledDown(maxSide: 2160),
                  let jpeg = image.jpegData(compressionQuality: 0.9) else {
                error = "Couldn't open that photo."
                return
            }
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString).appendingPathExtension("jpg")
            do {
                try jpeg.write(to: url)
            } catch {
                self.error = "Couldn't open that photo."
                return
            }
            picked = DropPickedMedia(url: url, kind: .photo)
            previewImage = image
        case .video:
            picked = media
            previewPlayer = AVPlayer(url: media.url)
        }
    }

    /// Closes the composer straight away. The upload continues and shows the top banner.
    private func drop() {
        guard let picked else { return }
        let store = store
        let eventId = eventId
        previewPlayer?.pause()
        Task { @MainActor in
            do {
                try await store.post(fileURL: picked.url, kind: picked.kind, eventId: eventId)
            } catch {
                store.notice = "Upload failed. Try again."
            }
        }
        dismiss()
    }
}

// MARK: Helpers

extension String {
    fileprivate var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}

extension UIImage {
    /// Redraws the image upright and no larger than `maxSide` on its longest edge.
    func dropsScaledDown(maxSide: CGFloat) -> UIImage {
        let longest = max(size.width, size.height)
        guard longest > maxSide || imageOrientation != .up else { return self }
        let scale = min(1, maxSide / longest)
        let target = CGSize(width: (size.width * scale).rounded(), height: (size.height * scale).rounded())
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        return UIGraphicsImageRenderer(size: target, format: format).image { _ in
            draw(in: CGRect(origin: .zero, size: target))
        }
    }
}
