import XCTest
@testable import LokipsiOS

/// Round-trip contract with the web app's `src/lib/composer/attachments.ts`
/// (and Android `ReplyContentTest.kt`): build → parse must recover prose,
/// code snippets, and media URLs exactly.
final class ReplyContentTests: XCTestCase {

    func test_plainTextPassesThroughUntouched() {
        let parsed = ReplyContent.parse("just a plain reply")
        XCTAssertEqual(parsed.text, "just a plain reply")
        XCTAssertTrue(parsed.images.isEmpty)
        XCTAssertTrue(parsed.videos.isEmpty)
        XCTAssertTrue(parsed.codeSnippets.isEmpty)
    }

    func test_proseCodeImageVideoRoundTrips() {
        let code = ReplyContent.CodeSnippet(language: "kotlin", code: "fun main() {\n    println(\"hi\")\n}")
        let built = ReplyContent.build(
            text: "Here you go",
            images: ["https://cdn.lokips.com/uploads/pic.jpg"],
            videos: ["https://cdn.lokips.com/uploads/clip.mp4"],
            codeSnippets: [code]
        )
        // Web format: parts joined by blank lines — prose, code, then media.
        XCTAssertEqual(
            built,
            "Here you go\n\n```kotlin\nfun main() {\n    println(\"hi\")\n}\n```\n\n"
                + "https://cdn.lokips.com/uploads/pic.jpg\n\nhttps://cdn.lokips.com/uploads/clip.mp4"
        )

        let parsed = ReplyContent.parse(built)
        XCTAssertEqual(parsed.text, "Here you go")
        XCTAssertEqual(parsed.images, ["https://cdn.lokips.com/uploads/pic.jpg"])
        XCTAssertEqual(parsed.videos, ["https://cdn.lokips.com/uploads/clip.mp4"])
        XCTAssertEqual(parsed.codeSnippets, [code])
    }

    func test_codeContainingFenceWidensOuterFenceAndRoundTrips() {
        let tricky = ReplyContent.CodeSnippet(language: "md", code: "````\nnested\n````")
        let built = ReplyContent.build(text: "", codeSnippets: [tricky])
        XCTAssertTrue(built.hasPrefix("`````md\n"))
        let parsed = ReplyContent.parse(built)
        XCTAssertEqual(parsed.codeSnippets, [tricky])
        XCTAssertEqual(parsed.text, "")
    }

    func test_urlsInsideCodeBlocksAreNotTreatedAsMedia() {
        let built = ReplyContent.build(
            text: "see snippet",
            codeSnippets: [ReplyContent.CodeSnippet(language: "text", code: "https://x.com/a.png")]
        )
        let parsed = ReplyContent.parse(built)
        XCTAssertTrue(parsed.images.isEmpty)
        XCTAssertEqual(parsed.codeSnippets.count, 1)
    }

    func test_imageAndVideoExtensionsAreClassifiedLikeTheWeb() {
        for url in ["https://a.b/x.png", "https://a.b/x.jpeg?w=1", "https://a.b/x.webp"] {
            let parsed = ReplyContent.parse(url)
            XCTAssertEqual(parsed.images, [url])
        }
        for url in ["https://a.b/x.mp4", "https://a.b/x.mov", "https://a.b/x.webm"] {
            let parsed = ReplyContent.parse(url)
            XCTAssertEqual(parsed.videos, [url])
        }
    }
}
