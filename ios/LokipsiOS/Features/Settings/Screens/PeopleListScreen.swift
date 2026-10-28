import SwiftUI

/// A6.10. One screen for Close friends, Hide your drops from, Blocked,
/// Muted and Restricted.
///
/// **Blocked and Muted go through the app's own `BlockService`** (`/blocks`
/// and `/mutes`), which already exists and already works — C2 says the
/// list path may wrap today's endpoints, and A6.1 says Blocked keeps its
/// logic. The other three use `/me/lists/{list}` and only appear once the
/// server lists their capability.
///
/// Nobody is ever told they were added to or removed from a list.
struct PeopleListScreen: View {
    let kind: PeopleListKind

    @Environment(SettingsStore.self) private var store
    @State private var people: [SettingsPerson] = []
    @State private var query = ""
    @State private var cursor: String?
    @State private var loading = true
    @State private var adding = false
    @State private var working: Set<String> = []

    private let blockService = BlockService()

    var body: some View {
        SettingsScaffold(title: kind.title) {
            if kind.canAdd {
                SettingsGroupView(header: nil, footer: nil) {
                    Button { adding = true } label: {
                        SettingsStaticRow(title: "Add people", titleColor: SettingsTheme.accentText)
                    }
                    .buttonStyle(SettingsPressStyle())
                }
            }
            if loading && people.isEmpty {
                ProgressView().padding(40)
            } else if shown.isEmpty {
                SettingsEmptyText(text: query.isEmpty ? kind.emptyText : "No one matches \"\(query)\".")
            } else {
                Text("\(shown.count) \(shown.count == 1 ? "person" : "people")")
                    .font(.system(size: 13))
                    .foregroundStyle(SettingsTheme.textSecondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 20)
                SettingsGroupView(header: nil, footer: nil) {
                    ForEach(Array(shown.enumerated()), id: \.element.id) { index, person in
                        if index > 0 { SettingsDivider(inset: SettingsTheme.iconInset) }
                        row(person)
                    }
                }
            }
        }
        .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always),
                    prompt: "Search")
        .task { await load() }
        .sheet(isPresented: $adding) {
            AddPeopleSheet(title: kind.title) { picked in
                Task { await add(picked) }
            }
            .environment(store)
        }
    }

    private var shown: [SettingsPerson] {
        let trimmed = query.trimmingCharacters(in: .whitespaces).lowercased()
        guard !trimmed.isEmpty else { return people }
        return people.filter {
            $0.name.lowercased().contains(trimmed) || $0.handle.lowercased().contains(trimmed)
        }
    }

    private func row(_ person: SettingsPerson) -> some View {
        HStack(spacing: 12) {
            UserAvatar(name: person.name, imageURL: person.avatarUrl, size: 40)
            VStack(alignment: .leading, spacing: 1) {
                NameWithBadges(text: person.name, isVerified: person.isVerified, plan: person.tier,
                               nameFont: .system(15, .semibold), color: SettingsTheme.textPrimary)
                Text("@\(person.handle)")
                    .font(.system(size: 13))
                    .foregroundStyle(SettingsTheme.textSecondary)
            }
            Spacer(minLength: 8)
            if working.contains(person.id) {
                ProgressView()
            } else {
                Button(kind.actionTitle) { Task { await remove(person) } }
                    .font(.system(size: 14, weight: .medium))
                    .foregroundStyle(SettingsTheme.textPrimary)
                    .padding(.horizontal, 14)
                    .frame(height: 32)
                    .overlay(Capsule().stroke(SettingsTheme.divider, lineWidth: 1))
            }
        }
        .padding(.horizontal, SettingsTheme.sideInset)
        .padding(.vertical, 10)
        .accessibilityElement(children: .combine)
    }

    private func load() async {
        loading = true
        defer { loading = false }
        switch kind {
        case .blocked:
            let stubs = (try? await blockService.blockedUsers()) ?? []
            AccountBlockStore.replaceBlocked(stubs.map(BlockedAccount.init))
            people = stubs.map(Self.person)
        case .muted:
            let stubs = (try? await blockService.mutedUsers()) ?? []
            AccountBlockStore.replaceMuted(stubs.map(BlockedAccount.init))
            people = stubs.map(Self.person)
        default:
            let page = try? await store.api.list(kind.rawValue, query: nil, cursor: nil)
            people = page?.people ?? []
            cursor = page?.cursor
        }
    }

    private static func person(_ stub: UserStub) -> SettingsPerson {
        SettingsPerson(id: stub.id, name: stub.name, handle: stub.username,
                       avatarUrl: stub.avatar, isVerified: stub.verified,
                       plan: stub.plan.rawValue)
    }

    private func add(_ picked: [SettingsPerson]) async {
        for person in picked {
            try? await store.api.addToList(kind.rawValue, userId: person.id)
        }
        await load()
        await store.refreshSummaries()
    }

    private func remove(_ person: SettingsPerson) async {
        working.insert(person.id)
        defer { working.remove(person.id) }
        do {
            switch kind {
            case .blocked:
                try await blockService.unblock(person.id)
                AccountBlockStore.unblock(person.id)
            case .muted:
                try await blockService.unmute(person.id)
                AccountBlockStore.unmute(person.id)
            default:
                try await store.api.removeFromList(kind.rawValue, userId: person.id)
            }
            people.removeAll { $0.id == person.id }
            await store.refreshSummaries()
        } catch {
            store.show(notice: "Couldn't save. Try again.")
        }
    }
}

/// A6.10's "Add people": a people search with multi-select and Done.
struct AddPeopleSheet: View {
    let title: String
    let onDone: ([SettingsPerson]) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @State private var results: [User] = []
    @State private var picked: [SettingsPerson] = []
    @State private var searching = false
    @State private var task: Task<Void, Never>?

    private let userService = UserService()

    var body: some View {
        NavigationStack {
            ScrollView {
                if searching && results.isEmpty {
                    ProgressView().padding(40)
                } else if results.isEmpty {
                    SettingsEmptyText(text: query.isEmpty
                                      ? "Find someone by name or @handle."
                                      : "No one matches \"\(query)\".")
                } else {
                    SettingsGroupView(header: nil, footer: nil) {
                        ForEach(Array(results.enumerated()), id: \.element.id) { index, user in
                            if index > 0 { SettingsDivider(inset: SettingsTheme.iconInset) }
                            row(user)
                        }
                    }
                    .padding(.vertical, 16)
                }
            }
            .background(SettingsTheme.pageBackground)
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always),
                        prompt: "Search people")
            .onChange(of: query) { _, _ in schedule() }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { onDone(picked); dismiss() }
                        .disabled(picked.isEmpty)
                }
            }
        }
    }

    private func row(_ user: User) -> some View {
        let isPicked = picked.contains { $0.id == user.id }
        return Button {
            if isPicked { picked.removeAll { $0.id == user.id } }
            else {
                picked.append(SettingsPerson(id: user.id, name: user.name, handle: user.username,
                                             avatarUrl: user.avatar, isVerified: user.isVerified,
                                             plan: user.subscriptionTier.rawValue))
            }
        } label: {
            HStack(spacing: 12) {
                UserAvatar(name: user.name, imageURL: user.avatar, size: 40)
                VStack(alignment: .leading, spacing: 1) {
                    NameWithBadges(text: user.name, isVerified: user.isVerified,
                                   plan: user.subscriptionTier, nameFont: .system(15, .semibold),
                                   color: SettingsTheme.textPrimary, userType: user.type)
                    Text("@\(user.username)")
                        .font(.system(size: 13))
                        .foregroundStyle(SettingsTheme.textSecondary)
                }
                Spacer(minLength: 8)
                Image(systemName: isPicked ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 20))
                    .foregroundStyle(isPicked ? SettingsTheme.accent : SettingsTheme.textSecondary)
            }
            .padding(.horizontal, SettingsTheme.sideInset)
            .padding(.vertical, 10)
            .contentShape(Rectangle())
        }
        .buttonStyle(SettingsPressStyle())
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(isPicked ? .isSelected : [])
    }

    private func schedule() {
        task?.cancel()
        let q = query.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else { results = []; return }
        task = Task {
            try? await Task.sleep(for: .milliseconds(300))
            guard !Task.isCancelled else { return }
            searching = true
            defer { searching = false }
            results = (try? await userService.search(q, limit: 20)) ?? []
        }
    }
}
