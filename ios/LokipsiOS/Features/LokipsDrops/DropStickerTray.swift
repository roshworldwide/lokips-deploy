import SwiftUI

/// GIPHY search for the GIF panel: (query, offset) → a page (DropsStore.gifs).
typealias DropGifSearch = @MainActor (String, Int) async throws -> DropGifPage

/// The Stickers tool's tray (the prototype's `StickerDesk`, as Android has
/// it): tiles for GIF, Poll, Time, Hashtag, Location and Link, then the
/// bundled pack in its sections. A tile opens its panel; a panel's back
/// returns to the tiles. Choosing something places it and closes the tray.
///
/// No Mention tile: on iOS a mention is the Mention tool's, which its
/// `drops_mentions_v1` flag decides.
struct DropStickerTray: View {
    /// GIPHY for the GIF panel; the default answers "no GIPHY".
    var gifs: DropGifSearch = { _, _ in .off }
    let place: (DropSticker.Face) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var panel: Panel = .menu

    enum Panel: String {
        case menu = "Stickers"
        case gif = "GIF"
        case poll = "Poll"
        case time = "Time"
        case hashtag = "Hashtag"
        case location = "Location"
        case link = "Link"
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            ScrollView {
                Group {
                    switch panel {
                    case .menu: menu
                    case .gif: GifPanel(gifs: gifs, place: choose)
                    case .poll: PollPanel(place: choose)
                    case .time: TimePanel(place: choose)
                    case .hashtag: SuggestPanel(placeholder: "Hashtag", suggestions: DropArtCatalog.hashtags,
                                                shown: { "#\($0)" }, clean: { $0.replacingOccurrences(of: "#", with: "") },
                                                limit: 40, place: { choose(.hashtag(tag: $0)) })
                    case .location: SuggestPanel(placeholder: "Mumbai", suggestions: DropArtCatalog.locations,
                                                 shown: { $0 }, clean: { $0 }, limit: 60,
                                                 place: { choose(.location(name: $0)) })
                    case .link: LinkPanel(place: choose)
                    }
                }
                .padding(16)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .background(DropTheme.paper)
        .presentationDetents([.fraction(0.78), .large])
        .presentationDragIndicator(.visible)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("drops.stickers.tray")
    }

    private func choose(_ face: DropSticker.Face) {
        place(face)
        dismiss()
    }

    private var header: some View {
        HStack(spacing: 8) {
            if panel != .menu {
                Button { panel = .menu } label: {
                    Image(systemName: "chevron.left")
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundStyle(DropTheme.ink)
                        .frame(width: 44, height: 44)
                }
                .accessibilityLabel("Back")
            }
            Text(panel.rawValue)
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(DropTheme.ink)
                .frame(maxWidth: .infinity, alignment: panel == .menu ? .center : .leading)
            Button { dismiss() } label: {
                Image(systemName: "xmark")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(DropTheme.ink)
                    .frame(width: 44, height: 44)
            }
            .accessibilityLabel("Close")
            .accessibilityIdentifier("drops.stickers.close")
        }
        .padding(.horizontal, 8)
        .padding(.top, 12)
    }

    private var menu: some View {
        VStack(alignment: .leading, spacing: 0) {
            let tiles: [(Panel, String)] = [
                (.gif, "photo.stack"), (.poll, "chart.bar"), (.time, "clock"),
                (.hashtag, "number"), (.location, "mappin.and.ellipse"), (.link, "link"),
            ]
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 4), spacing: 8) {
                ForEach(tiles, id: \.0) { tile, icon in
                    Button { panel = tile } label: {
                        VStack(spacing: 6) {
                            Image(systemName: icon)
                                .font(.system(size: 19, weight: .medium))
                                .foregroundStyle(DropTheme.ink)
                                .frame(width: 44, height: 44)
                                .background(DropTheme.wash, in: Circle())
                            Text(tile.rawValue)
                                .font(.system(size: 12, weight: .medium))
                                .foregroundStyle(DropTheme.ink)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("drops.stickers.\(tile.rawValue.lowercased())")
                }
            }
            ForEach(DropArtCatalog.groups, id: \.name) { group in
                Text(group.name)
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(DropTheme.ink)
                    .padding(.top, 20)
                    .padding(.bottom, 12)
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 4), spacing: 8) {
                    ForEach(group.art) { art in
                        Button { choose(.art(src: art.id)) } label: {
                            Group {
                                if let image = DropArtImages.art(art.id) {
                                    Image(uiImage: image).resizable().scaledToFit()
                                } else {
                                    Color.clear
                                }
                            }
                            .padding(4)
                            .aspectRatio(1, contentMode: .fit)
                            .background(DropTheme.wash, in: RoundedRectangle(cornerRadius: 6))
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(art.label)
                        .accessibilityIdentifier("drops.art.\(art.id)")
                    }
                }
            }
        }
    }
}

// MARK: - Panels

/// GIPHY's stickers when the server has a key: trending, a search as you type,
/// another page as you reach the end, and GIPHY's attribution under them (its
/// API terms ask for it). Otherwise, or while GIPHY isn't answering, the GIFs
/// the app bundles.
private struct GifPanel: View {
    let gifs: DropGifSearch
    let place: (DropSticker.Face) -> Void
    @State private var query = ""
    @State private var source: Source = .loading
    @State private var results: [DropGiphyResult] = []
    @State private var next: Int?
    @State private var paging = false
    /// The server has no GIPHY: stop asking.
    @State private var off = false

    private enum Source: Equatable {
        case loading, giphy
        case bundled(note: String?)
    }

    var body: some View {
        VStack(spacing: 12) {
            TrayField(text: $query, placeholder: source == .giphy || source == .loading ? "Search GIPHY" : "Search GIFs")
            switch source {
            case .loading:
                ProgressView().padding(.vertical, 32)
            case .giphy:
                giphy
            case .bundled(let note):
                if let note {
                    Text(note)
                        .font(.system(size: 13))
                        .foregroundStyle(DropTheme.muted)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                bundled
            }
        }
        .task(id: query) { await search() }
    }

    private var giphy: some View {
        VStack(spacing: 12) {
            if results.isEmpty {
                Text("No GIFs for that.")
                    .font(.system(size: 14))
                    .foregroundStyle(DropTheme.muted)
                    .padding(.vertical, 24)
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
                ForEach(results) { gif in
                    Button { place(.giphy(id: gif.id, title: gif.title, ratio: gif.ratio)) } label: {
                        DropRemoteGifView(url: gif.url, maxPixel: 240, placeholder: DropTheme.wash)
                            .padding(6)
                            .aspectRatio(1, contentMode: .fit)
                            .background(DropTheme.wash.opacity(0.5))
                            .clipShape(RoundedRectangle(cornerRadius: 6))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(gif.title.isEmpty ? "GIF" : gif.title)
                    .accessibilityIdentifier("drops.giphy.\(gif.id)")
                    .onAppear {
                        if gif.id == results.last?.id { Task { await more() } }
                    }
                }
            }
            if paging { ProgressView() }
            Text("Powered by GIPHY")
                .font(.system(size: 11, weight: .bold))
                .foregroundStyle(DropTheme.muted)
                .padding(.top, 4)
                .accessibilityIdentifier("drops.giphy.attribution")
        }
    }

    /// Trending at once; a search after a pause in the typing.
    private func search() async {
        guard !off else { return }
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines)
        if source != .loading {
            try? await Task.sleep(for: .milliseconds(350))
            guard !Task.isCancelled else { return }
        }
        do {
            let page = try await gifs(q, 0)
            guard !Task.isCancelled else { return }
            guard page.enabled else {
                off = true
                source = .bundled(note: nil)
                return
            }
            results = page.gifs
            next = page.next
            source = .giphy
        } catch {
            guard !Task.isCancelled else { return }
            source = .bundled(note: "GIPHY isn't answering right now. Here are ours.")
        }
    }

    private func more() async {
        guard let offset = next, !paging else { return }
        paging = true
        defer { paging = false }
        let asked = query
        guard let page = try? await gifs(asked.trimmingCharacters(in: .whitespacesAndNewlines), offset),
              page.enabled, asked == query else { return }
        let have = Set(results.map(\.id))
        results += page.gifs.filter { !have.contains($0.id) }
        next = page.next
    }

    @ViewBuilder
    private var bundled: some View {
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        let hits = DropArtCatalog.gifs.filter { q.isEmpty || $0.contains(q) }
        VStack(spacing: 12) {
            if hits.isEmpty {
                Text("No GIFs for that.")
                    .font(.system(size: 14))
                    .foregroundStyle(DropTheme.muted)
                    .padding(.vertical, 24)
            }
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)], spacing: 8) {
                ForEach(hits, id: \.self) { name in
                    Button { place(.gif(src: name, title: name.uppercased())) } label: {
                        DropGifView(id: name)
                            .aspectRatio(1, contentMode: .fit)
                            .background(DropTheme.wash)
                            .clipShape(RoundedRectangle(cornerRadius: 6))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("\(name.uppercased()) GIF")
                    .accessibilityIdentifier("drops.gif.\(name)")
                }
            }
        }
    }
}

private struct PollPanel: View {
    let place: (DropSticker.Face) -> Void
    @State private var question = ""
    @State private var options = ["", ""]

    var body: some View {
        let filled = options.map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        let ready = !question.trimmingCharacters(in: .whitespaces).isEmpty && filled.count >= 2
        VStack(spacing: 8) {
            TrayField(text: $question, placeholder: "Question", limit: 120)
            ForEach(options.indices, id: \.self) { index in
                TrayField(text: $options[index], placeholder: "Option \(index + 1)", limit: 60)
            }
            if options.count < 4 {
                Button("Add option") { options.append("") }
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(DropTheme.blue)
                    .frame(minHeight: 44)
            }
            PlaceButton(enabled: ready) {
                place(.poll(question: question.trimmingCharacters(in: .whitespaces), options: filled))
            }
        }
    }
}

private struct TimePanel: View {
    let place: (DropSticker.Face) -> Void
    @State private var onDate = false
    @State private var picked = Date()

    var body: some View {
        let time = picked.formatted(date: .omitted, time: .shortened)
        let label = onDate ? "\(picked.formatted(.dateTime.day().month(.abbreviated))), \(time)"
                           : Date().formatted(date: .omitted, time: .shortened)
        VStack(spacing: 12) {
            HStack(spacing: 8) {
                toggle("Now", on: !onDate) { onDate = false }
                toggle("Date", on: onDate) { onDate = true }
            }
            if onDate {
                DatePicker("Date and time", selection: $picked)
                    .labelsHidden()
                    .tint(DropTheme.blue)
            }
            Text(label)
                .font(.system(size: 18, weight: .semibold))
                .foregroundStyle(DropTheme.ink)
            PlaceButton(enabled: true) { place(.time(label: label)) }
        }
    }

    private func toggle(_ title: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(on ? .white : DropTheme.ink)
                .frame(maxWidth: .infinity, minHeight: 44)
                .background(on ? DropTheme.ink : DropTheme.wash, in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// Hashtag and Location: type, or pick a suggestion.
private struct SuggestPanel: View {
    let placeholder: String
    let suggestions: [String]
    let shown: (String) -> String
    let clean: (String) -> String
    let limit: Int
    let place: (String) -> Void
    @State private var value = ""

    var body: some View {
        let typed = clean(value).trimmingCharacters(in: .whitespaces)
        let hits = suggestions.filter { typed.isEmpty || $0.lowercased().contains(typed.lowercased()) }
        VStack(alignment: .leading, spacing: 0) {
            TrayField(text: $value, placeholder: placeholder, limit: limit)
                .padding(.bottom, 8)
            if !typed.isEmpty && !suggestions.contains(where: { $0.caseInsensitiveCompare(typed) == .orderedSame }) {
                row("Use \(shown(typed))", tint: DropTheme.blue) { place(typed) }
            }
            ForEach(hits, id: \.self) { item in
                row(shown(item), tint: DropTheme.ink) { place(item) }
            }
        }
    }

    private func row(_ text: String, tint: Color, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(text)
                .font(.system(size: 15, weight: .medium))
                .foregroundStyle(tint)
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

private struct LinkPanel: View {
    let place: (DropSticker.Face) -> Void
    @State private var value = ""

    var body: some View {
        let raw = value.trimmingCharacters(in: .whitespaces)
        let href = raw.isEmpty ? "" : (raw.lowercased().hasPrefix("http://") || raw.lowercased().hasPrefix("https://") ? raw : "https://\(raw)")
        let host = URL(string: href)?.host().map { $0.hasPrefix("www.") ? String($0.dropFirst(4)) : $0 } ?? ""
        VStack(alignment: .leading, spacing: 12) {
            TrayField(text: $value, placeholder: "lokips.com", limit: 280)
                .keyboardType(.URL)
                .textInputAutocapitalization(.never)
            if !host.isEmpty {
                Text("Sticker shows \(host)")
                    .font(.system(size: 14))
                    .foregroundStyle(DropTheme.muted)
            }
            PlaceButton(enabled: !host.isEmpty) { place(.link(href: href, label: host)) }
        }
    }
}

// MARK: - Bits

private struct TrayField: View {
    @Binding var text: String
    let placeholder: String
    var limit = 100

    var body: some View {
        TextField(placeholder, text: $text)
            .font(.system(size: 15))
            .foregroundStyle(DropTheme.ink)
            .padding(.horizontal, 14)
            .frame(height: 44)
            .background(DropTheme.wash, in: RoundedRectangle(cornerRadius: 10))
            .onChange(of: text) { _, new in
                if new.count > limit { text = String(new.prefix(limit)) }
            }
    }
}

private struct PlaceButton: View {
    let enabled: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text("Place")
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(DropTheme.blue.opacity(enabled ? 1 : 0.4), in: Capsule())
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
        .padding(.top, 4)
        .accessibilityIdentifier("drops.stickers.place")
    }
}
