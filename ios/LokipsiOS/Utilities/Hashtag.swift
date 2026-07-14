import Foundation

/// Hashtag extraction + linkification helpers. The backend extracts hashtags
/// from post content on insert and stores them in `posts.hashtags_json`; we
/// re-extract here for inline highlighting in the UI.
///
/// Pattern: `#` followed by 1–40 word characters (alphanumeric + underscore).
/// Case-insensitive on storage; we preserve case as typed in display.
enum Hashtag {
    /// All hashtags in `content`, lowercase, deduped.
    static func extract(from content: String) -> [String] {
        let pattern = #"#([A-Za-z0-9_]{1,40})"#
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return [] }
        let range = NSRange(content.startIndex..., in: content)
        let matches = regex.matches(in: content, range: range)
        var seen: Set<String> = []
        var result: [String] = []
        for m in matches {
            if m.numberOfRanges < 2 { continue }
            guard let r = Range(m.range(at: 1), in: content) else { continue }
            let tag = String(content[r]).lowercased()
            if !seen.contains(tag) {
                seen.insert(tag)
                result.append(tag)
            }
        }
        return result
    }

    /// Mention extraction (`@username`). Same pattern as hashtags but
    /// underscores only inside username.
    static func mentions(from content: String) -> [String] {
        let pattern = #"@([A-Za-z0-9_]{1,30})"#
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return [] }
        let range = NSRange(content.startIndex..., in: content)
        var seen: Set<String> = []
        var result: [String] = []
        for m in regex.matches(in: content, range: range) {
            if m.numberOfRanges < 2 { continue }
            guard let r = Range(m.range(at: 1), in: content) else { continue }
            let u = String(content[r]).lowercased()
            if !seen.contains(u) {
                seen.insert(u)
                result.append(u)
            }
        }
        return result
    }
}
