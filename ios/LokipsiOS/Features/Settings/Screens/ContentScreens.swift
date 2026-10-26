import SwiftUI

/// A6.11. Today's field and Add button, then the list.
///
/// Without `muted_words.v2` the screen is exactly today's: a local list in
/// `MutedWords`, which the feed already filters on and sends as
/// `GET /feed?muted=`. With it, words come from the server and each one
/// gains a duration and a "Mute in" choice.
struct MutedWordsScreen: View {
    @Environment(SettingsStore.self) private var store
    @State private var localWords: [String] = MutedWords.all
    @State private var serverWords: [SettingsAPI.MutedWord] = []
    @State private var newWord = ""
    @State private var loading = false
    @State private var editing: SettingsAPI.MutedWord?

    private var v2: Bool { store.supported.contains("muted_words.v2") }

    var body: some View {
        SettingsScaffold(title: "Muted words") {
            SettingsGroupView(
                header: nil,
                footer: "Posts containing these words are hidden from your feed."
            ) {
                HStack(spacing: 8) {
                    TextField("Add a word or phrase", text: $newWord)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .font(.system(size: 17))
                        .onSubmit { Task { await add() } }
                    Button("Add") { Task { await add() } }
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(canAdd ? SettingsTheme.accentText : SettingsTheme.textSecondary)
                        .disabled(!canAdd)
                }
                .padding(.horizontal, SettingsTheme.sideInset)
                .padding(.vertical, 12)
                .frame(minHeight: SettingsTheme.rowMinHeight)
            }

            if loading && serverWords.isEmpty && v2 {
                ProgressView().padding(40)
            } else if rowsAreEmpty {
                SettingsEmptyText(text: "You haven't muted any words.")
            } else {
                SettingsGroupView(header: "Muted", footer: nil) {
                    if v2 {
                        ForEach(Array(serverWords.enumerated()), id: \.element.id) { index, word in
                            if index > 0 { SettingsDivider(inset: SettingsTheme.sideInset) }
                            Button { editing = word } label: {
                                SettingsStaticRow(title: word.text, subtitle: detail(word)) {
                                    Image(systemName: "chevron.right")
                                        .font(.system(size: 13, weight: .semibold))
                                        .foregroundStyle(SettingsTheme.textSecondary)
                                }
                            }
                            .buttonStyle(SettingsPressStyle())
                        }
                    } else {
                        ForEach(Array(localWords.enumerated()), id: \.element) { index, word in
                            if index > 0 { SettingsDivider(inset: SettingsTheme.sideInset) }
                            SettingsStaticRow(title: word) {
                                Button("Remove") { remove(local: word) }
                                    .font(.system(size: 15, weight: .semibold))
                                    .foregroundStyle(SettingsTheme.danger)
                            }
                        }
                    }
                }
            }
        }
        .task { await load() }
        .sheet(item: $editing) { word in
            MutedWordDetailSheet(word: word) { await load() }
                .environment(store)
        }
    }

    private var rowsAreEmpty: Bool { v2 ? serverWords.isEmpty : localWords.isEmpty }

    private var canAdd: Bool {
        let trimmed = newWord.trimmingCharacters(in: .whitespaces)
        // A6.11: 1 to 50 characters, at most 200 words.
        return !trimmed.isEmpty && trimmed.count <= 50 && (v2 ? serverWords.count : localWords.count) < 200
    }

    private func detail(_ word: SettingsAPI.MutedWord) -> String {
        let when: String
        if let raw = word.expiresAt, let date = SettingsFormat.date(raw) {
            let days = max(0, Calendar.current.dateComponents([.day], from: Date(), to: date).day ?? 0)
            when = days == 1 ? "1 day left" : "\(days) days left"
        } else {
            when = "Forever"
        }
        return "\(when) · \(MutedWordScopes.label(word.scope ?? ["posts"]))"
    }

    private func load() async {
        localWords = MutedWords.all
        guard v2 else { return }
        loading = true
        defer { loading = false }
        serverWords = (try? await store.api.mutedWords()) ?? []
    }

    private func add() async {
        let trimmed = newWord.trimmingCharacters(in: .whitespaces).lowercased()
        guard canAdd else { return }
        newWord = ""
        if v2 {
            _ = try? await store.api.addMutedWord(text: trimmed, duration: "forever", scope: ["posts"])
            await load()
            await store.refreshSummaries()
        } else {
            guard !localWords.contains(trimmed) else { return }
            localWords.append(trimmed)
            MutedWords.all = localWords
        }
    }

    private func remove(local word: String) {
        localWords.removeAll { $0 == word }
        MutedWords.all = localWords
    }
}

enum MutedWordScopes {
    static func label(_ scope: [String]) -> String {
        var parts: [String] = []
        if scope.contains("posts") { parts.append("Posts and replies") }
        if scope.contains("message_requests") { parts.append("message requests") }
        return parts.isEmpty ? "Posts and replies" : parts.joined(separator: ", ")
    }
}

/// A6.11: one word's duration, where it applies, and Delete.
struct MutedWordDetailSheet: View {
    let word: SettingsAPI.MutedWord
    let onChanged: () async -> Void

    @Environment(SettingsStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var duration = "forever"
    @State private var inPosts = true
    @State private var inRequests = false

    private let durations = [("forever", "Forever"), ("24h", "24 hours"),
                             ("7d", "7 days"), ("30d", "30 days")]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: SettingsTheme.sectionSpacing) {
                    SettingsGroupView(header: "Duration", footer: nil) {
                        ForEach(Array(durations.enumerated()), id: \.element.0) { index, option in
                            if index > 0 { SettingsDivider(inset: SettingsTheme.sideInset) }
                            Button { duration = option.0; Task { await save() } } label: {
                                SettingsStaticRow(title: option.1) {
                                    if duration == option.0 {
                                        Image(systemName: "checkmark")
                                            .font(.system(size: 16, weight: .semibold))
                                            .foregroundStyle(SettingsTheme.accent)
                                    }
                                }
                            }
                            .buttonStyle(SettingsPressStyle())
                            .accessibilityAddTraits(duration == option.0 ? .isSelected : [])
                        }
                    }
                    SettingsGroupView(header: "Mute in", footer: nil) {
                        toggle("Posts and replies", isOn: $inPosts)
                        SettingsDivider(inset: SettingsTheme.sideInset)
                        toggle("Message requests", isOn: $inRequests)
                    }
                    SettingsGroupView(header: nil, footer: nil) {
                        Button { Task { await delete() } } label: {
                            SettingsStaticRow(title: "Delete", titleColor: SettingsTheme.danger)
                        }
                        .buttonStyle(SettingsPressStyle())
                    }
                }
                .padding(.vertical, 16)
            }
            .background(SettingsTheme.pageBackground)
            .navigationTitle(word.text)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Done") { dismiss() } } }
        }
        .task {
            duration = word.expiresAt == nil ? "forever" : duration
            inPosts = (word.scope ?? ["posts"]).contains("posts")
            inRequests = (word.scope ?? []).contains("message_requests")
        }
    }

    private func toggle(_ title: String, isOn: Binding<Bool>) -> some View {
        Button { isOn.wrappedValue.toggle(); Task { await save() } } label: {
            SettingsStaticRow(title: title) {
                Toggle("", isOn: .constant(isOn.wrappedValue))
                    .labelsHidden()
                    .tint(SettingsTheme.accent)
                    .allowsHitTesting(false)
            }
        }
        .buttonStyle(SettingsPressStyle())
        .accessibilityRepresentation { Toggle(title, isOn: isOn) }
    }

    private var scope: [String] {
        var out: [String] = []
        if inPosts { out.append("posts") }
        if inRequests { out.append("message_requests") }
        return out.isEmpty ? ["posts"] : out
    }

    private func save() async {
        try? await store.api.updateMutedWord(id: word.id, duration: duration, scope: scope)
        await onChanged()
    }

    private func delete() async {
        try? await store.api.deleteMutedWord(id: word.id)
        await onChanged()
        await store.refreshSummaries()
        dismiss()
    }
}

/// A6.12. Today's chips on their own page; the grouped catalog once the
/// server has one (C7).
struct InterestsScreen: View {
    @Environment(SettingsStore.self) private var store
    @Environment(\.authStore) private var authStore

    @State private var selected: Set<String> = []
    @State private var catalog: [SettingsAPI.InterestGroup] = []
    @State private var query = ""
    @State private var loading = false

    /// Today's list, kept exactly as `InterestsEditView` has it.
    private let topics: [String] = [
        "AI & ML", "Web Dev", "Mobile Dev", "Blockchain", "Data Science",
        "Design", "DevOps", "Security", "Open Source", "Startups",
        "Gaming", "Finance", "Science", "Education", "Photography",
        "Technology", "Business", "News", "Creative", "Lifestyle",
    ]

    private var hasCatalog: Bool { store.supported.contains("interests.catalog") }

    var body: some View {
        SettingsScaffold(title: "Interests") {
            if loading && catalog.isEmpty && hasCatalog {
                ProgressView().padding(40)
            } else if hasCatalog {
                ForEach(filteredCatalog) { group in
                    SettingsGroupView(header: group.title, footer: nil) {
                        chips(group.topics.map { ($0.id, $0.title) })
                    }
                }
            } else {
                SettingsGroupView(header: nil, footer: nil) {
                    chips(topics.map { ($0, $0) })
                }
            }
        }
        .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always),
                    prompt: "Search topics")
        .task {
            selected = Set(authStore.user?.interests ?? [])
            guard hasCatalog else { return }
            loading = true
            defer { loading = false }
            catalog = (try? await store.api.interestsCatalog()) ?? []
        }
    }

    private var filteredCatalog: [SettingsAPI.InterestGroup] {
        let trimmed = query.trimmingCharacters(in: .whitespaces).lowercased()
        guard !trimmed.isEmpty else { return catalog }
        return catalog.compactMap { group in
            let topics = group.topics.filter { $0.title.lowercased().contains(trimmed) }
            guard !topics.isEmpty else { return nil }
            return SettingsAPI.InterestGroup(id: group.id, title: group.title, topics: topics)
        }
    }

    private func chips(_ items: [(String, String)]) -> some View {
        FlowLayout(spacing: 8) {
            ForEach(items, id: \.0) { item in
                let on = selected.contains(item.0)
                Button { toggle(item.0) } label: {
                    HStack(spacing: 6) {
                        Text(item.1).font(.system(size: 14, weight: .medium))
                        if on { Image(systemName: "checkmark").font(.system(size: 11, weight: .semibold)) }
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 8)
                    .foregroundStyle(on ? SettingsTheme.accentText : SettingsTheme.textPrimary)
                    .background(on ? SettingsTheme.accentWash : SettingsTheme.pageBackground)
                    .clipShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(SettingsTheme.sideInset)
    }

    /// Tapping saves at once (A6.12), through today's call.
    private func toggle(_ topic: String) {
        if selected.contains(topic) { selected.remove(topic) } else { selected.insert(topic) }
        Task {
            await authStore.updateProfile(UpdateProfilePayload(interests: Array(selected)))
            await store.refreshSummaries()
        }
    }
}

/// A6.13. What Lokips is using on this device, and Clear cache.
struct StorageScreen: View {
    @Environment(SettingsStore.self) private var store
    private var usage: SettingsStorage { SettingsStorage.shared }
    @State private var confirming = false
    @State private var clearing = false

    var body: some View {
        SettingsScaffold(title: "Storage") {
            SettingsIntro(text: usage.sizeText.map { "Lokips is using \($0) on this device." }
                          ?? "Measuring how much Lokips is using on this device…")
            SettingsGroupView(header: nil, footer: nil) {
                line("Images and videos", usage.media)
                SettingsDivider(inset: SettingsTheme.sideInset)
                line("Voice notes and files", usage.voiceAndFiles)
                SettingsDivider(inset: SettingsTheme.sideInset)
                line("Other", usage.other)
            }
            SettingsGroupView(header: nil, footer: nil) {
                Button { confirming = true } label: {
                    SettingsStaticRow(title: "Clear cache", titleColor: SettingsTheme.accentText) {
                        if clearing { ProgressView() }
                    }
                }
                .buttonStyle(SettingsPressStyle())
                .disabled(clearing)
            }
        }
        .task { await usage.measure() }
        .alert("Clear cache?", isPresented: $confirming) {
            Button("Clear", role: .destructive) { Task { await clear() } }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Downloaded images, videos, voice notes and files will be removed from this device. They'll download again when you open them.")
        }
    }

    private func line(_ title: String, _ bytes: Int64?) -> some View {
        SettingsStaticRow(title: title) {
            SettingsValueText(text: bytes.map(SettingsStorage.format) ?? "—")
        }
    }

    private func clear() async {
        clearing = true
        defer { clearing = false }
        await usage.clear()
        store.show(notice: "Cache cleared.")
    }
}
