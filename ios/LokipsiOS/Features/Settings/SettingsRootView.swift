import SwiftUI

/// B6. The one Settings & Privacy page: a search field over the root
/// schema page, pushed onto the app's existing `NavigationStack` exactly
/// where today's tabbed screen is pushed (`MoreRouteView`).
struct SettingsRootView: View {
    /// Today's deep links pass a tab name. The only one anyone passes is
    /// "Blocked" (`ProfileView`), which lands on the Blocked and muted page.
    var initialSection: String?

    @Environment(SettingsStore.self) private var store
    @State private var query = ""
    @State private var typedSomething = false
    @State private var highlightOnRoot: String?
    @State private var jumped = false
    /// `MoreRoute.settings(section: "Blocked")` pushes one page on open.
    @State private var deepLink: SettingsRoute?

    private var entries: [SettingsSearchEntry] { SettingsSearch.index(store.schema) }

    var body: some View {
        content
            .background(SettingsTheme.pageBackground)
            .navigationTitle("Settings & Privacy")
            .navigationBarTitleDisplayMode(.inline)
            .searchable(text: $query,
                        placement: .navigationBarDrawer(displayMode: .always),
                        prompt: "Search settings")
            .onChange(of: query) { _, new in
                if !new.isEmpty { typedSomething = true }
                // A4: clearing the field after typing is the other half of
                // `settings_search_used` — the query never rides along.
                if new.isEmpty && typedSomething {
                    typedSomething = false
                    SettingsTracking.searchUsed(queryLength: 0, results: 0, openedRow: nil)
                }
            }
            // **The store goes with every destination.** This is the crash
            // in 1.0.20 (60): the stack that hosts these closures is the
            // app's own, in `MoreRouteView`, *above* the
            // `.environment(SettingsStore.shared)` that `SettingsEntryView`
            // puts on this view — so a pushed page read
            // `@Environment(SettingsStore.self)` from an environment that
            // never had it, and SwiftUI's "No Observable object of type …
            // found" killed the app mid-push
            // (`NavigationStackCoordinator.update` →
            // `configurePreferredTransition(pushingFrom:)`). Forwarding
            // `store` rather than `.shared` keeps whatever instance this
            // view was given, so previews and tests still work.
            .navigationDestination(for: SettingsRoute.self) { route in
                destination(route).environment(store)
            }
            .navigationDestination(item: $deepLink) { route in
                destination(route).environment(store)
            }
            .overlay(alignment: .bottom) { noticeBar }
            .task {
                SettingsTracking.opened(source: "side_menu")
                await store.load()
            }
            .task { await SettingsStorage.shared.measure() }
    }

    @ViewBuilder private var content: some View {
        let trimmed = query.trimmingCharacters(in: .whitespaces)
        if !trimmed.isEmpty {
            SettingsSearchResults(query: trimmed,
                                  entries: entries.filter { store.isVisible($0.row) },
                                  onOpenRootRow: { rowId in
                                      query = ""
                                      typedSomething = false
                                      highlightOnRoot = rowId
                                  })
        } else if store.loadState == .failed {
            loadFailed
        } else if let page = store.schema.page("root") {
            VStack(spacing: 0) {
                if store.isOffline { offlineBanner }
                if store.loadState == .loading && store.values.isEmpty {
                    SettingsPlaceholderPage()
                } else {
                    SettingsPageView(page: page, highlight: highlightOnRoot)
                        .background(deepLinkJump)
                }
            }
        } else {
            // No root page: a schema that didn't load. Something to read
            // rather than a blank screen.
            SettingsNotAvailableView()
        }
    }

    /// `MoreRoute.settings(section: "Blocked")` still lands where it used to.
    @ViewBuilder private var deepLinkJump: some View {
        if let initialSection, !jumped {
            Color.clear
                .onAppear {
                    jumped = true
                    if initialSection.caseInsensitiveCompare("Blocked") == .orderedSame,
                       let page = store.schema.page("blocked"), store.isVisible(page) {
                        deepLink = .page("blocked")
                    }
                }
        }
    }

    private var offlineBanner: some View {
        Text("You're offline. Settings can't be changed right now.")
            .font(.system(size: 13))
            .foregroundStyle(SettingsTheme.textSecondary)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, SettingsTheme.sideInset)
            .padding(.vertical, 10)
            .background(SettingsTheme.groupBackground)
    }

    private var loadFailed: some View {
        VStack(spacing: 12) {
            Text("Couldn't load your settings.")
                .font(.system(size: 17))
                .foregroundStyle(SettingsTheme.textPrimary)
            Button("Try again") { Task { await store.load() } }
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(SettingsTheme.accentText)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    @ViewBuilder private var noticeBar: some View {
        if let notice = store.notice {
            Text(notice)
                .font(.system(size: 14))
                .foregroundStyle(.white)
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .background(Color.black.opacity(0.85))
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                .padding(.bottom, 24)
                .transition(.opacity)
                .onAppear {
                    Task {
                        try? await Task.sleep(for: .seconds(3))
                        if store.notice == notice { store.notice = nil }
                    }
                }
                .accessibilityAddTraits(.updatesFrequently)
        }
    }

    /// A route the schema no longer has — an old deep link, or a schema
    /// newer than this build — lands on a plain page rather than an empty
    /// one. Nothing here is allowed to be fatal: a lookup that misses is a
    /// page to read, not a crash.
    @ViewBuilder private func destination(_ route: SettingsRoute) -> some View {
        switch route {
        case .page(let id, let highlight):
            if let page = store.schema.page(id) {
                SettingsPageView(page: page, highlight: highlight)
            } else {
                SettingsNotAvailableView()
            }
        case .choice(let rowId, let from):
            if let row = store.schema.row(id: rowId) {
                ChoicePageView(row: row, from: from)
            } else {
                SettingsNotAvailableView()
            }
        case .screen(let name):
            SettingsScreen(name: name)
        }
    }
}

/// A3.4: grey placeholder rows on a first open with no cache.
struct SettingsPlaceholderPage: View {
    var body: some View {
        VStack(spacing: SettingsTheme.sectionSpacing) {
            ForEach(0..<3, id: \.self) { _ in
                SettingsGroupView(header: nil, footer: nil) {
                    ForEach(0..<4, id: \.self) { index in
                        if index > 0 { SettingsDivider(inset: SettingsTheme.sideInset) }
                        HStack {
                            RoundedRectangle(cornerRadius: 4)
                                .fill(SettingsTheme.divider)
                                .frame(width: 140, height: 14)
                            Spacer()
                        }
                        .padding(.horizontal, SettingsTheme.sideInset)
                        .frame(height: SettingsTheme.rowMinHeight)
                    }
                }
            }
        }
        .padding(.vertical, 16)
        .accessibilityHidden(true)
    }
}

/// A4's results list.
struct SettingsSearchResults: View {
    let query: String
    let entries: [SettingsSearchEntry]
    /// A row that lives on the root page itself is scrolled to in place
    /// rather than pushing a second root page.
    let onOpenRootRow: (String) -> Void

    @Environment(SettingsStore.self) private var store

    var body: some View {
        let results = SettingsSearch.results(query, in: entries)
        if results.isEmpty {
            VStack(spacing: 6) {
                Text("No settings match \"\(query)\".")
                    .font(.system(size: 17))
                    .foregroundStyle(SettingsTheme.textPrimary)
                    .multilineTextAlignment(.center)
                Text("Try another word.")
                    .font(.system(size: 14))
                    .foregroundStyle(SettingsTheme.textSecondary)
            }
            .padding(.horizontal, 32)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            ScrollView {
                SettingsGroupView(header: nil, footer: nil) {
                    ForEach(Array(results.enumerated()), id: \.element.id) { index, entry in
                        if index > 0 { SettingsDivider(inset: SettingsTheme.iconInset) }
                        resultRow(entry, count: results.count)
                    }
                }
                .padding(.vertical, 16)
            }
            .background(SettingsTheme.pageBackground)
        }
    }

    @ViewBuilder private func resultRow(_ entry: SettingsSearchEntry, count: Int) -> some View {
        // A switch result opens its page; it never toggles from here.
        if entry.pageId == "root" {
            Button {
                SettingsTracking.searchUsed(queryLength: query.count, results: count, openedRow: entry.id)
                onOpenRootRow(entry.id)
            } label: {
                SettingsResultLabel(entry: entry)
            }
            .buttonStyle(SettingsPressStyle())
        } else {
            NavigationLink(value: SettingsRoute.page(entry.pageId, highlight: entry.id)) {
                SettingsResultLabel(entry: entry)
            }
            .buttonStyle(SettingsPressStyle())
            .simultaneousGesture(TapGesture().onEnded {
                SettingsTracking.searchUsed(queryLength: query.count, results: count, openedRow: entry.id)
            })
        }
    }
}

struct SettingsResultLabel: View {
    let entry: SettingsSearchEntry
    @Environment(SettingsStore.self) private var store
    @Environment(\.authStore) private var authStore

    var body: some View {
        HStack(spacing: 0) {
            RowIcon(name: entry.row.icon ?? pageIcon)
            VStack(alignment: .leading, spacing: 2) {
                Text(entry.title).font(.system(size: 17)).foregroundStyle(SettingsTheme.textPrimary)
                Text(entry.breadcrumb).font(.system(size: 13)).foregroundStyle(SettingsTheme.textSecondary)
            }
            Spacer(minLength: 12)
            // A4: choice results also show their current value.
            if entry.row.type == .choice, let label = store.currentOption(entry.row)?.label {
                Text(label).font(.system(size: 15)).foregroundStyle(SettingsTheme.textSecondary).lineLimit(1)
            }
        }
        .padding(.leading, entry.row.icon == nil && pageIcon == nil ? SettingsTheme.sideInset : 0)
        .padding(.trailing, SettingsTheme.sideInset)
        .padding(.vertical, 8)
        .frame(maxWidth: .infinity, minHeight: SettingsTheme.rowMinHeight, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    /// A4: a row with no icon of its own borrows its page's.
    private var pageIcon: String? {
        guard let root = store.schema.page("root") else { return nil }
        for group in root.groups {
            for row in group.rows where row.to == "page:\(entry.pageId)" { return row.icon }
        }
        return nil
    }
}
