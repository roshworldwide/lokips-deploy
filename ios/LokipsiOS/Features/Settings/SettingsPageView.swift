import SwiftUI

/// B5.4. Renders any schema page: groups with a shown row, dividers only
/// between shown rows, and the page's own intro and footers.
struct SettingsPageView: View {
    let page: SettingsPage
    /// A4: the row a search result opened, scrolled to and flashed.
    var highlight: String?

    @Environment(SettingsStore.self) private var store

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(spacing: SettingsTheme.sectionSpacing) {
                    if let intro = page.intro {
                        Text(intro)
                            .font(.system(size: 15))
                            .foregroundStyle(SettingsTheme.textSecondary)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.horizontal, 20)
                    }
                    SettingsGroups(page: page, highlight: highlight)
                }
                .padding(.vertical, 16)
                .padding(.bottom, 32)
            }
            .background(SettingsTheme.pageBackground)
            .navigationTitle(page.title)
            .navigationBarTitleDisplayMode(.inline)
            .onAppear {
                if let highlight { proxy.scrollTo(highlight, anchor: .center) }
            }
            .task { SettingsTracking.pageViewed(page.id) }
        }
    }
}

/// The groups of a page, on their own so the Privacy Checkup and the root
/// page can draw the same thing without repeating the rules.
struct SettingsGroups: View {
    let page: SettingsPage
    var highlight: String?
    var from = "page"

    @Environment(SettingsStore.self) private var store

    var body: some View {
        ForEach(Array(page.groups.enumerated()), id: \.offset) { _, group in
            let rows = store.visibleRows(group)
            if !rows.isEmpty {
                SettingsGroupView(header: group.header, footer: footer(group, rows: rows)) {
                    ForEach(Array(rows.enumerated()), id: \.element.id) { index, row in
                        if index > 0 {
                            SettingsDivider(inset: row.icon == nil ? SettingsTheme.sideInset
                                                                   : SettingsTheme.iconInset)
                        }
                        SettingsRowView(row: row, highlighted: row.id == highlight, from: from)
                            .id(row.id)
                    }
                }
            }
        }
    }

    /// A3.3: a disabled row explains itself in the group's footer. The
    /// schema already writes that sentence ("Private accounts are never
    /// shown in search engines."), so nothing extra is needed — but a group
    /// whose only reason for a footer has gone shouldn't keep it.
    private func footer(_ group: SettingsGroup, rows: [SettingsRow]) -> String? {
        group.footer
    }
}

/// B5.4. One group of options with a check on the chosen one. Tapping saves
/// at once and moves the check; it doesn't go back (A3.3).
struct ChoicePageView: View {
    let row: SettingsRow
    var from = "page"

    @Environment(SettingsStore.self) private var store

    var body: some View {
        let key = row.key ?? ""
        let current = store.currentOption(row)?.value
        ScrollView {
            SettingsGroupView(header: nil, footer: row.choiceFooter) {
                ForEach(Array(store.options(row).enumerated()), id: \.element.value) { index, option in
                    if index > 0 { SettingsDivider(inset: SettingsTheme.sideInset) }
                    Button {
                        Task { await store.set(key, .string(option.value), from: from) }
                    } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(option.label)
                                    .font(.system(size: 17))
                                    .foregroundStyle(SettingsTheme.textPrimary)
                                if let detail = option.detail {
                                    Text(detail)
                                        .font(.system(size: 14))
                                        .foregroundStyle(SettingsTheme.textSecondary)
                                        .fixedSize(horizontal: false, vertical: true)
                                }
                            }
                            Spacer(minLength: 12)
                            if option.value == current {
                                Image(systemName: "checkmark")
                                    .font(.system(size: 16, weight: .semibold))
                                    .foregroundStyle(SettingsTheme.accent)
                            }
                        }
                        .padding(.horizontal, SettingsTheme.sideInset)
                        .padding(.vertical, 12)
                        .frame(minHeight: SettingsTheme.rowMinHeight)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(SettingsPressStyle())
                    .disabled(!store.canEdit(row))
                    .accessibilityElement(children: .combine)
                    .accessibilityAddTraits(option.value == current ? .isSelected : [])
                }
            }
            .padding(.vertical, 16)
        }
        .background(SettingsTheme.pageBackground)
        .navigationTitle(row.title ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .task { SettingsTracking.pageViewed("choice:\(row.id)") }
    }
}
