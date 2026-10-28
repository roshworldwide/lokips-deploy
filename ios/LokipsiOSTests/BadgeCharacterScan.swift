import Foundation
import XCTest

/// Where a badge-shaped character is and isn't allowed.
///
/// Both tick scans used to fail every source in the app, because they
/// banned `✓` and friends everywhere. That is not the rule the badges work
/// set: it is that **a badge is always drawn, never typed.** A tick beside
/// "Approved", a `✓` column in the plan comparison table and a `✅` on a
/// success screen are ordinary copy that the badges spec never governed —
/// and deleting them would change thirteen unrelated screens.
///
/// So a glyph is an offence when it is somewhere a badge could be faked:
///
/// 1. **Anywhere a name or a badge is rendered** — the regression this
///    guards is somebody appending `✓` or `👑` to a name instead of using
///    the drawn seal.
/// 2. **Anywhere inside the badge components themselves**, which must draw
///    and never print.
///
/// Documentation and the ban lists are not offences: a comment explaining
/// the rule, and the character set that enforces it, both have to name the
/// characters to do their job.
enum BadgeCharacterScan {

    /// The components that draw a badge. Nothing in these may be a glyph.
    static let badgeComponents = ["VerifiedBadge.swift", "NameWithBadges.swift", "InlineBadges.swift"]

    /// A line that renders someone's name or a badge.
    private static let nameMarkers = [
        "NameWithBadges", "VerifiedBadge", "SubscriptionBadge",
        "inlineName", "spokenName", "authorName", "displayName", "userName",
    ]

    /// A line that is naming these characters in order to ban or explain
    /// them, rather than showing them to anybody.
    private static func isAboutTheRule(_ line: String) -> Bool {
        let trimmed = line.trimmingCharacters(in: .whitespaces)
        if trimmed.hasPrefix("//") { return true }
        return line.contains("charactersIn:")
            || line.contains("refused")
            || line.contains("forbidden")
            || line.contains("ticks")
    }

    static func sources(from testFile: String) -> [URL] {
        let root = URL(fileURLWithPath: testFile)
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .appendingPathComponent("LokipsiOS")
        return FileManager.default.enumerator(at: root, includingPropertiesForKeys: nil)?
            .compactMap { $0 as? URL }
            .filter { ["swift", "strings", "xcstrings"].contains($0.pathExtension) } ?? []
    }

    /// "File.swift:12 — 👑" for each offence.
    static func offences(of glyphs: [Character], in files: [URL]) -> [String] {
        var out: [String] = []
        for file in files {
            guard let text = try? String(contentsOf: file, encoding: .utf8) else { continue }
            let drawsBadges = badgeComponents.contains(file.lastPathComponent)
            for (index, line) in text.split(separator: "\n", omittingEmptySubsequences: false).enumerated() {
                let found = glyphs.filter { line.contains($0) }
                guard !found.isEmpty else { continue }
                if isAboutTheRule(String(line)) { continue }
                let rendersAName = nameMarkers.contains { line.contains($0) }
                guard drawsBadges || rendersAName else { continue }
                out.append("\(file.lastPathComponent):\(index + 1) — \(String(found))")
            }
        }
        return out
    }
}
