import SwiftUI
import PhotosUI
import UIKit

struct CreateEventView: View {
    @Bindable var store: DropsStore
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var location = ""
    @State private var hours = 24
    @State private var covers: [UIImage] = []
    @State private var selected = 0
    @State private var picker: PhotosPickerItem?
    @State private var live: DropEvent?
    @State private var busy = false
    @State private var error: String?
    @FocusState private var locationFocus: Bool

    private var ready: Bool {
        name.trimmingCharacters(in: .whitespaces).count > 1 &&
        location.trimmingCharacters(in: .whitespaces).count > 1 &&
        !covers.isEmpty && !busy
    }

    var body: some View {
        ZStack {
            DropTheme.stage.ignoresSafeArea()
            VStack(spacing: 0) {
                HStack {
                    Button { dismiss() } label: {
                        Image(systemName: "xmark").frame(width: 40, height: 40).background(.white.opacity(0.1), in: Circle())
                    }
                    Spacer()
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)
                ScrollView {
                    VStack(alignment: .leading, spacing: 0) {
                        label("Event name")
                        TextField("MumbaiVSRcb", text: $name)
                            .padding(.horizontal, 16)
                            .frame(height: 48)
                            .background(.white.opacity(0.1), in: Capsule())
                            .padding(.top, 8)
                        label("Cover").padding(.top, 24)
                        VStack(spacing: 8) {
                            Group {
                                if covers.indices.contains(selected) {
                                    Image(uiImage: covers[selected]).resizable().scaledToFill()
                                } else {
                                    Text("Add a cover").font(.caption).foregroundStyle(.white.opacity(0.5)).padding(.horizontal, 12)
                                }
                            }
                            .frame(width: 128, height: 128)
                            .background(.white.opacity(0.1), in: Circle())
                            .clipShape(Circle())
                            .overlay(Circle().stroke(.white, lineWidth: 4))
                            Text("Selected cover").font(.caption).foregroundStyle(.white.opacity(0.6))
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.top, 16)
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 12) {
                                ForEach(covers.indices, id: \.self) { index in
                                    Button { selected = index } label: {
                                        Image(uiImage: covers[index]).resizable().scaledToFill()
                                            .frame(width: 64, height: 64)
                                            .clipShape(Circle())
                                            .overlay(Circle().stroke(.white, lineWidth: selected == index ? 2 : 0))
                                            .opacity(selected == index ? 1 : 0.55)
                                            .overlay(alignment: .bottomTrailing) {
                                                if selected == index {
                                                    Image(systemName: "checkmark")
                                                        .font(.system(size: 10, weight: .bold))
                                                        .foregroundStyle(DropTheme.ink)
                                                        .frame(width: 20, height: 20)
                                                        .background(Circle().fill(DropTheme.paper))
                                                        .offset(x: 4, y: 4)
                                                }
                                            }
                                    }
                                    .buttonStyle(.plain)
                                }
                                PhotosPicker(selection: $picker, matching: .images) {
                                    Image(systemName: "plus").frame(width: 64, height: 64).background(.white.opacity(0.1), in: Circle())
                                }
                            }
                            .padding(.vertical, 8)
                        }
                        .padding(.top, 16)
                        label("Event period").padding(.top, 24)
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(DropRules.eventHours, id: \.self) { value in
                                    Button("\(value)h") { hours = value }
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(hours == value ? DropTheme.ink : .white)
                                        .padding(.horizontal, 16)
                                        .frame(height: 40)
                                        .background(hours == value ? DropTheme.paper : .white.opacity(0.1), in: Capsule())
                                }
                            }
                        }
                        .padding(.top, 12)
                        Text("12 hours minimum. 48 hours maximum.")
                            .font(.caption)
                            .foregroundStyle(.white.opacity(0.45))
                            .padding(.top, 8)
                        label("Location").padding(.top, 24)
                        HStack(spacing: 8) {
                            Image(systemName: "mappin")
                            TextField("Wankhede, Mumbai", text: $location)
                                .focused($locationFocus)
                        }
                        .padding(.horizontal, 16)
                        .frame(height: 48)
                        .background(.white.opacity(0.1), in: Capsule())
                        .padding(.top, 8)
                        if let error { Text(error).font(.footnote).padding(.top, 12) }
                    }
                    .padding(.horizontal, 20)
                    .padding(.top, 24)
                    .padding(.bottom, locationFocus ? 280 : 24)
                }
                Button { Task { await create() } } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "arrow.up")
                        Text("Create event")
                    }
                    .font(.subheadline.weight(.semibold))
                    .frame(maxWidth: .infinity)
                    .frame(height: 48)
                    .background(DropTheme.blue, in: Capsule())
                    .opacity(ready ? 1 : 0.4)
                }
                .disabled(!ready)
                .padding(.horizontal, 20)
                .padding(.bottom, 16)
            }
            .foregroundStyle(.white)
            if let live {
                LiveMark(event: live) { dismiss() }
            }
        }
        .onChange(of: picker) { _, item in
            Task {
                if let data = try? await item?.loadTransferable(type: Data.self), let image = UIImage(data: data) {
                    covers.insert(image, at: 0)
                    selected = 0
                }
            }
        }
    }

    private func label(_ text: String) -> some View {
        Text(text.uppercased())
            .font(.system(size: 12, weight: .semibold))
            .tracking(1.4)
            .foregroundStyle(.white.opacity(0.5))
    }

    private func create() async {
        guard covers.indices.contains(selected), let data = covers[selected].jpegData(compressionQuality: 0.86) else { return }
        busy = true
        do {
            live = try await store.createEvent(name: name, coverJPEG: data, location: location, hours: hours)
        } catch {
            self.error = "Couldn't create the event. Try again."
        }
        busy = false
    }
}

private struct LiveMark: View {
    var event: DropEvent
    var onDone: () -> Void
    var body: some View {
        ZStack {
            DropTheme.ink.ignoresSafeArea()
            VStack {
                HStack {
                    Button(action: onDone) {
                        Image(systemName: "xmark").frame(width: 40, height: 40).background(.white.opacity(0.1), in: Circle())
                    }
                    Spacer()
                }
                Spacer()
            }
            .padding()
            VStack(spacing: 8) {
                DropThumb(url: event.coverURL).frame(width: 112, height: 112).clipShape(Circle()).overlay(Circle().stroke(.white, lineWidth: 4))
                Text("New event!").font(DropTheme.caveat(36)).padding(.top, 12)
                Text(event.name).font(.body.weight(.semibold))
                Text(event.location).font(.subheadline).foregroundStyle(.white.opacity(0.6))
            }
        }
        .foregroundStyle(.white)
        .task { try? await Task.sleep(for: .seconds(2)); onDone() }
    }
}

struct PickEventView: View {
    @Bindable var store: DropsStore
    var onOpen: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @State private var submitted = ""
    @State private var searching = false
    @FocusState private var focused: Bool

    private var results: [DropEvent] {
        let words = submitted.lowercased().split(separator: " ").map(String.init)
        if words.isEmpty { return store.events }
        return store.events.filter { event in
            let hay = "\(event.name) \(event.location)".lowercased()
            return words.allSatisfy { hay.contains($0) }
        }
    }

    private var suggestions: [String] {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty, query != submitted else { return [] }
        var hits: [String] = []
        var seen = Set<String>()
        for event in store.events {
            for label in [event.name, event.location] where label.lowercased().contains(q) && seen.insert(label.lowercased()).inserted {
                hits.append(label)
                if hits.count == 6 { return hits }
            }
        }
        return hits
    }

    var body: some View {
        ZStack {
            DropTheme.ink.ignoresSafeArea()
            VStack(spacing: 0) {
                HStack {
                    Button { dismiss() } label: {
                        Image(systemName: "xmark").frame(width: 40, height: 40).background(.white.opacity(0.1), in: Circle())
                    }
                    Spacer()
                    Text("Drop in event").font(.subheadline.weight(.semibold)).foregroundStyle(.white.opacity(0.7))
                    Spacer()
                    Color.clear.frame(width: 40, height: 40)
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)
                HStack(spacing: 0) {
                    TextField("search for events name or location", text: $query)
                        .focused($focused)
                        .onChange(of: query) { _, _ in }
                    if !submitted.isEmpty {
                        Button {
                            query = ""
                            focused = true
                        } label: { Image(systemName: "xmark").frame(width: 32, height: 32) }
                        .foregroundStyle(DropTheme.ink.opacity(0.55))
                    }
                    Button { runSearch(query) } label: {
                        Image(systemName: "arrow.right")
                            .font(.system(size: 15, weight: .bold))
                            .foregroundStyle(.white)
                            .frame(width: 36, height: 36)
                            .background(DropTheme.blue, in: Circle())
                    }
                    .disabled(searching)
                }
                .padding(.leading, 16)
                .padding(.trailing, 6)
                .frame(height: 48)
                .background(.white, in: Capsule())
                .foregroundStyle(DropTheme.ink)
                .padding(.horizontal, 16)
                .padding(.top, 16)
                .overlay {
                    if searching {
                        Capsule().stroke(DropTheme.blue.opacity(0.0))
                            .overlay(alignment: .leading) {
                                Rectangle().fill(LinearGradient(colors: [.clear, DropTheme.blue.opacity(0.45), .clear], startPoint: .leading, endPoint: .trailing))
                                    .frame(width: 80)
                                    .offset(x: searching ? 260 : -80)
                                    .animation(.linear(duration: 0.75).repeatForever(autoreverses: false), value: searching)
                            }
                            .clipShape(Capsule())
                            .padding(.horizontal, 16)
                            .allowsHitTesting(false)
                    }
                }
                if !suggestions.isEmpty {
                    VStack(spacing: 0) {
                        ForEach(suggestions, id: \.self) { label in
                            Button { runSearch(label) } label: {
                                Text(label).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 16).frame(height: 44)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .background(.white, in: RoundedRectangle(cornerRadius: 16))
                    .foregroundStyle(DropTheme.ink)
                    .padding(.horizontal, 16)
                    .padding(.top, 8)
                }
                Text(submitted.isEmpty ? "Choose the event to drop in" : DropRules.resultsLabel(results.count, submitted))
                    .font(.subheadline)
                    .foregroundStyle(.white.opacity(searching ? 0.4 : 0.7))
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 20)
                    .padding(.top, 16)
                ScrollView {
                    LazyVStack(spacing: 14) {
                        ForEach(searching ? [] : results) { event in
                            Button {
                                dismiss()
                                onOpen(event.id)
                            } label: {
                                HStack(spacing: 12) {
                                    DropRing(unseen: event.unseen) { DropThumb(url: event.coverURL) }
                                        .frame(width: 56, height: 56)
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(event.name).font(.subheadline.weight(.semibold))
                                        Text("\(event.location) · \(event.dropCountLabel)").font(.caption).foregroundStyle(.white.opacity(0.6))
                                    }
                                    Spacer()
                                }
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.top, 8)
                }
            }
            .foregroundStyle(.white)
        }
    }

    private func runSearch(_ raw: String) {
        let next = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        query = next
        searching = true
        focused = false
        Task {
            try? await Task.sleep(for: .milliseconds(800))
            submitted = next
            searching = false
        }
    }
}
