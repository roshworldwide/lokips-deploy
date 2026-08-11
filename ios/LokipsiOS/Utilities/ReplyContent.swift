import Foundation

/// Reply attachment encoding — a faithful port of the web app's
/// `src/lib/composer/attachments.ts` (and Android `ReplyContent.kt`), so
/// replies round-trip between platforms.
///
/// The reply endpoint body is strict `{content, parentReplyId, mentionedUsers}`,
/// so attachments travel INSIDE `content`:
///  - code snippets  → markdown fenced blocks  ```lang … ``` (fence widened to
///    one more backtick than the longest run inside the code)
///  - images/videos  → the hosted upload URL on a line of its own
///  - parts joined by BLANK lines: prose first, then code blocks, then media URLs
enum ReplyContent {

    struct CodeSnippet: Equatable, Hashable, Sendable {
        let language: String
        let code: String
    }

    struct Parsed: Equatable, Sendable {
        /// The human-written prose, with attachment markup removed.
        let text: String
        let images: [String]
        let videos: [String]
        let codeSnippets: [CodeSnippet]

        var hasAttachments: Bool {
            !images.isEmpty || !videos.isEmpty || !codeSnippets.isEmpty
        }
    }

    private static let mediaExtensions = try! NSRegularExpression(
        pattern: "\\.(png|jpe?g|gif|webp|avif|bmp|svg|mp4|webm|ogg|mov|m4v)(\\?\\S*)?$",
        options: [.caseInsensitive]
    )
    private static let videoExtensions = try! NSRegularExpression(
        pattern: "\\.(mp4|webm|ogg|mov|m4v)(\\?\\S*)?$",
        options: [.caseInsensitive]
    )
    private static let fencedBlock = try! NSRegularExpression(
        pattern: "(`{3,})([\\w+#.-]*)\\n?([\\s\\S]*?)\\1",
        options: []
    )
    private static let backtickRun = try! NSRegularExpression(pattern: "`{3,}", options: [])
    private static let urlPrefix = try! NSRegularExpression(
        pattern: "^(https?://|/)",
        options: [.caseInsensitive]
    )

    private static func fullRange(_ s: String) -> NSRange {
        NSRange(s.startIndex..<s.endIndex, in: s)
    }

    static func isVideoUrl(_ url: String) -> Bool {
        if videoExtensions.firstMatch(in: url, options: [], range: fullRange(url)) != nil { return true }
        if url.hasPrefix("data:video/") { return true }
        return url.range(of: "/video/", options: .caseInsensitive) != nil
    }

    private static func isMediaUrl(_ candidate: String) -> Bool {
        guard urlPrefix.firstMatch(in: candidate, options: [], range: fullRange(candidate)) != nil else {
            return false
        }
        if candidate.contains(where: { $0.isWhitespace }) { return false }
        return mediaExtensions.firstMatch(in: candidate, options: [], range: fullRange(candidate)) != nil
    }

    /// Builds the `content` string sent to POST /posts/:id/replies.
    static func build(
        text: String,
        images: [String] = [],
        videos: [String] = [],
        codeSnippets: [CodeSnippet] = []
    ) -> String {
        var parts: [String] = []
        let prose = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if !prose.isEmpty { parts.append(prose) }

        for snippet in codeSnippets {
            let lang = snippet.language.trimmingCharacters(in: .whitespacesAndNewlines)
            var code = snippet.code
            while code.hasSuffix("\n") { code.removeLast() }
            // If the code itself contains a fence, widen ours so it still closes
            // in the right place (standard markdown behaviour).
            var longest = 0
            backtickRun.enumerateMatches(in: code, options: [], range: fullRange(code)) { m, _, _ in
                if let m { longest = max(longest, m.range.length) }
            }
            let fence = String(repeating: "`", count: max(3, longest + 1))
            parts.append("\(fence)\(lang)\n\(code)\n\(fence)")
        }

        for url in images + videos where !url.trimmingCharacters(in: .whitespaces).isEmpty {
            parts.append(url)
        }

        return parts.joined(separator: "\n\n")
    }

    /// Inverse of `build` — used when rendering a reply. Tolerant: plain text
    /// passes through untouched.
    static func parse(_ content: String) -> Parsed {
        var images: [String] = []
        var videos: [String] = []
        var codeSnippets: [CodeSnippet] = []

        // Pull fenced code blocks out first so URLs inside them aren't treated
        // as media. Blank runs left behind are collapsed at the end.
        let ns = content as NSString
        var withoutCode = ""
        var lastEnd = 0
        for m in fencedBlock.matches(in: content, options: [], range: NSRange(location: 0, length: ns.length)) {
            withoutCode += ns.substring(with: NSRange(location: lastEnd, length: m.range.location - lastEnd))
            var lang = ns.substring(with: m.range(at: 2)).trimmingCharacters(in: .whitespacesAndNewlines)
            if lang.isEmpty { lang = "text" }
            var code = ns.substring(with: m.range(at: 3))
            if code.hasSuffix("\n") { code.removeLast() }
            codeSnippets.append(CodeSnippet(language: lang, code: code))
            withoutCode += "\n"
            lastEnd = m.range.location + m.range.length
        }
        withoutCode += ns.substring(from: lastEnd)

        var keptLines: [String] = []
        for line in withoutCode.components(separatedBy: "\n") {
            let trimmed = line.trimmingCharacters(in: .whitespaces)
            if isMediaUrl(trimmed) {
                if isVideoUrl(trimmed) { videos.append(trimmed) } else { images.append(trimmed) }
                continue
            }
            keptLines.append(line)
        }

        var text = keptLines.joined(separator: "\n")
        if let collapse = try? NSRegularExpression(pattern: "\n{3,}", options: []) {
            text = collapse.stringByReplacingMatches(
                in: text, options: [], range: fullRange(text), withTemplate: "\n\n"
            )
        }
        text = text.trimmingCharacters(in: .whitespacesAndNewlines)

        return Parsed(text: text, images: images, videos: videos, codeSnippets: codeSnippets)
    }
}
