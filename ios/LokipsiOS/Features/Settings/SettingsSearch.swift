import Foundation

/// One searchable row (A4).
struct SettingsSearchEntry: Identifiable, Sendable {
    let id: String              // the row's id
    let row: SettingsRow
    let pageId: String
    let breadcrumb: String      // "Privacy › Drops"
    let title: String
    /// Folded keywords, ranked on their own.
    let keywords: [String]
    /// Folded title, subtitle, keywords, page title, group header and option
    /// labels — everything a word can match.
    let fields: [String]
}

/// A4. Built once from the schema, filtered by `isVisible` on every query,
/// so a row the server doesn't support can never be found.
enum SettingsSearch {

    static func fold(_ s: String) -> String {
        s.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: .current)
    }

    /// Splits on spaces and punctuation, for the query and the fields alike,
    /// so "two-step" and "wi-fi" match.
    static func words(_ s: String) -> [String] {
        fold(s).split(whereSeparator: { !$0.isLetter && !$0.isNumber }).map(String.init)
    }

    /// Every word typed must match the start of a word in one of the fields:
    /// "read rec" finds Read receipts.
    static func results(_ query: String, in entries: [SettingsSearchEntry]) -> [SettingsSearchEntry] {
        let queryWords = words(query)
        guard !queryWords.isEmpty else { return [] }

        func hasWordPrefix(_ text: String, _ w: String) -> Bool {
            words(text).contains { $0.hasPrefix(w) }
        }
        let matched = entries.filter { entry in
            queryWords.allSatisfy { w in entry.fields.contains { hasWordPrefix($0, w) } }
        }

        let q = fold(query)
        func rank(_ e: SettingsSearchEntry) -> Int {
            let title = fold(e.title)
            if title.hasPrefix(q) { return 0 }
            if title.contains(q) { return 1 }
            if e.keywords.contains(where: { $0.contains(q) }) { return 2 }
            return 3
        }
        return Array(matched
            .enumerated()
            .sorted { a, b in
                let (ra, rb) = (rank(a.element), rank(b.element))
                // A stable order inside a rank: schema order, which is the
                // order of the pages themselves.
                return ra == rb ? a.offset < b.offset : ra < rb
            }
            .map(\.element)
            .prefix(30))
    }

    /// The whole index, in schema order. Visibility is applied by the caller
    /// each time, because `supported` changes while the screen is open.
    static func index(_ schema: SettingsSchema) -> [SettingsSearchEntry] {
        // "Privacy" for `page:drops`, from the root row that links to it.
        var headerForPage: [String: String] = [:]
        if let root = schema.page("root") {
            for group in root.groups {
                for row in group.rows {
                    guard let to = row.to, to.hasPrefix("page:"), let header = group.header else { continue }
                    headerForPage[String(to.dropFirst(5))] = header
                }
            }
        }

        var entries: [SettingsSearchEntry] = []
        for page in schema.pages {
            for group in page.groups {
                for row in group.rows {
                    // A4: custom rows aren't searchable on their own, and a
                    // root link to a page would list "Drops" twice — the
                    // page's own rows already carry its title.
                    if row.type == .custom { continue }
                    if page.id == "root", let to = row.to, to.hasPrefix("page:") { continue }

                    let keywords = row.keywords.map(fold)
                    var fields: [String] = []
                    if let title = row.title { fields.append(title) }
                    if let subtitle = row.subtitle { fields.append(subtitle) }
                    fields.append(contentsOf: row.keywords)
                    fields.append(page.title)
                    if let header = group.header { fields.append(header) }
                    fields.append(contentsOf: (row.options ?? []).map(\.label))

                    entries.append(SettingsSearchEntry(
                        id: row.id,
                        row: row,
                        pageId: page.id,
                        breadcrumb: breadcrumb(page: page, group: group, headerForPage: headerForPage),
                        title: row.title ?? "",
                        keywords: keywords,
                        fields: fields.map(fold)
                    ))
                }
            }
        }
        return entries
    }

    /// Root rows read as their group header; a sub-page reads "Privacy ›
    /// Drops"; the Account page, which no root row links to, reads "Account".
    private static func breadcrumb(page: SettingsPage, group: SettingsGroup,
                                   headerForPage: [String: String]) -> String {
        if page.id == "root" { return group.header ?? page.title }
        if let header = headerForPage[page.id] { return "\(header) › \(page.title)" }
        return page.title
    }
}
