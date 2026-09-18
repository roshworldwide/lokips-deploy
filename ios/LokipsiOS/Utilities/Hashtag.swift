import Foundation

enum Hashtag {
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
