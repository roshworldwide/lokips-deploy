import SwiftUI

/// Renders post body text with `#hashtag` and `@mention` tokens linkified
/// inline. Taps fire `onHashtag` / `onMention` callbacks — the parent view
/// is responsible for navigation (e.g., NavigationPath.append).
///
/// We use AttributedString rather than overlapping per-segment Text views
/// so the layout flows naturally inside the post card.
struct HashtagText: View {
    let content: String
    var onHashtag: ((String) -> Void)?
    var onMention: ((String) -> Void)?

    private static let linkColor = Color(red: 0x1D/255, green: 0x9B/255, blue: 0xF0/255)

    var body: some View {
        Text(attributed)
            .environment(\.openURL, OpenURLAction { url in
                handle(url: url)
                return .handled
            })
    }

    private var attributed: AttributedString {
        var attr = AttributedString(content)
        attr.foregroundColor = Color(.label)
        attr.font = .system(size: 15)

        annotateHashtags(into: &attr)
        annotateMentions(into: &attr)
        return attr
    }

    private func annotateHashtags(into attr: inout AttributedString) {
        let pattern = #"#([A-Za-z0-9_]{1,40})"#
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return }
        let raw = String(attr.characters)
        let nsRange = NSRange(raw.startIndex..., in: raw)
        for match in regex.matches(in: raw, range: nsRange) {
            guard
                let r = Range(match.range, in: raw),
                let rangeInAttr = attr.range(of: String(raw[r]))
            else { continue }
            attr[rangeInAttr].foregroundColor = Self.linkColor
            let tag = String(raw[r].dropFirst())
            attr[rangeInAttr].link = URL(string: "lokips://hashtag/\(tag)")
        }
    }

    private func annotateMentions(into attr: inout AttributedString) {
        let pattern = #"@([A-Za-z0-9_]{1,30})"#
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return }
        let raw = String(attr.characters)
        let nsRange = NSRange(raw.startIndex..., in: raw)
        for match in regex.matches(in: raw, range: nsRange) {
            guard
                let r = Range(match.range, in: raw),
                let rangeInAttr = attr.range(of: String(raw[r]))
            else { continue }
            attr[rangeInAttr].foregroundColor = Self.linkColor
            let user = String(raw[r].dropFirst())
            attr[rangeInAttr].link = URL(string: "lokips://user/\(user)")
        }
    }

    private func handle(url: URL) {
        guard url.scheme == "lokips" else { return }
        switch url.host {
        case "hashtag":
            let tag = url.pathComponents.dropFirst().joined(separator: "/")
            onHashtag?(tag)
        case "user":
            let user = url.pathComponents.dropFirst().joined(separator: "/")
            onMention?(user)
        default:
            break
        }
    }
}

#Preview {
    HashtagText(
        content: "Just shipped #SwiftUI for #iOS17 with @alex_johnson — feels great!",
        onHashtag: { print("tag:", $0) },
        onMention: { print("user:", $0) }
    )
    .padding()
}
