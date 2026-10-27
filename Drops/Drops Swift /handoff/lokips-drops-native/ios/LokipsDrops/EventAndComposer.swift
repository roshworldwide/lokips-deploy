import SwiftUI
import PhotosUI

struct CreateEventView: View {
    let store: DropsStore
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var location = ""
    @State private var hours = 24
    @State private var cover: Data?
    @State private var picker: PhotosPickerItem?
    @State private var live = false

    var body: some View {
        NavigationStack {
            Form {
                TextField("Event name", text: $name)
                PhotosPicker("Cover", selection: $picker, matching: .images)
                if cover != nil { Text("Cover selected") }
                Picker("Period", selection: $hours) {
                    ForEach(EventHours.allCases) { Text($0.label).tag($0.rawValue) }
                }
                TextField("Location", text: $location)
            }
            .navigationTitle("New event")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Create") { Task { await create() } }
                        .disabled(name.trimmingCharacters(in: .whitespaces).count < 2 || location.trimmingCharacters(in: .whitespaces).count < 2 || cover == nil)
                }
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
            }
            .onChange(of: picker) { _, item in
                Task { cover = try? await item?.loadTransferable(type: Data.self) }
            }
            .overlay { if live { Text("Live").font(.largeTitle.bold()).onAppear { Task { try? await Task.sleep(for: .seconds(2)); dismiss() } } } }
        }
    }

    private func create() async {
        guard let cover else { return }
        try? await store.createEvent(name: name, coverJPEG: cover, location: location, hours: hours)
        live = true
    }
}

struct PickEventView: View {
    let store: DropsStore
    var onOpen: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @State private var submitted = ""

    private var results: [DropEvent] {
        let q = submitted.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return store.events }
        return store.events.filter { $0.name.lowercased().contains(q) || $0.location.lowercased().contains(q) }
    }

    private var suggestions: [String] {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return [] }
        return Array(Set(store.events.flatMap { [$0.name, $0.location] }.filter { $0.lowercased().contains(q) })).prefix(6).map { $0 }
    }

    var body: some View {
        NavigationStack {
            List {
                if !submitted.isEmpty {
                    Text("\(results.count) results for “\(submitted)”")
                } else {
                    Text("Choose the event to drop in")
                }
                ForEach(results) { event in
                    Button {
                        dismiss()
                        onOpen(event.id)
                    } label: {
                        HStack {
                            AsyncImage(url: event.coverURL) { $0.resizable().scaledToFill() } placeholder: { Color.gray }
                                .frame(width: 48, height: 48).clipShape(Circle())
                                .padding(2)
                                .overlay(Circle().stroke(Color(hex: event.unseen ? DropsPalette.blue : DropsPalette.silver), lineWidth: 2))
                            VStack(alignment: .leading) {
                                Text(event.name).font(.subheadline.weight(.semibold))
                                Text("\(event.location) · \(event.dropCountLabel)").font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            }
            .navigationTitle("Drop in event")
            .searchable(text: $query, prompt: "search for events name or location")
            .onSubmit(of: .search) { submitted = query }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
            }
            .safeAreaInset(edge: .top) {
                if !suggestions.isEmpty {
                    ScrollView(.horizontal) {
                        HStack { ForEach(suggestions, id: \.self) { item in Button(item) { query = item; submitted = item } } }.padding(.horizontal)
                    }
                }
            }
        }
    }
}

struct ComposerView: View {
    let store: DropsStore
    let eventId: String?
    @Environment(\.dismiss) private var dismiss
    @State private var picker: PhotosPickerItem?

    var body: some View {
        NavigationStack {
            VStack {
                PhotosPicker("Choose a photo or video", selection: $picker, matching: .any(of: [.images, .videos]))
                Button(eventId == nil ? "Drop it" : "Drop in event") {}
                    .buttonStyle(.borderedProminent)
                    .disabled(picker == nil)
            }
            .navigationTitle(eventId == nil ? "New drop" : "Drop in event")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } } }
            .onChange(of: picker) { _, item in
                Task {
                    guard let url = try? await item?.loadTransferable(type: URL.self) else { return }
                    let kind: DropMediaKind = url.pathExtension.lowercased() == "mp4" || url.pathExtension.lowercased() == "mov" ? .video : .photo
                    try? await store.post(fileURL: url, kind: kind, eventId: eventId)
                    dismiss()
                }
            }
        }
    }
}
