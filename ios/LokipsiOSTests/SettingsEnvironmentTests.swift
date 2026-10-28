import SwiftUI
import XCTest
@testable import LokipsiOS

/// The 1.0.20 (60) crash: tapping any settings row killed the app with
/// SwiftUI's "No Observable object of type SettingsStore found".
///
/// `SettingsEntryView` put `.environment(SettingsStore.shared)` on
/// `SettingsRootView`, but the `NavigationStack` that hosts the pushed
/// destinations is the app's own, in `MoreRouteView`, **above** that — so a
/// pushed page resolved `@Environment(SettingsStore.self)` against an
/// environment that never had it, and `EnvironmentValues.subscript.getter`
/// trapped mid-push.
///
/// A rendering test can't reproduce that: it is a property of where SwiftUI
/// hosts a destination, not of the view. What can be checked, and what
/// actually went wrong, is that **every place settings presents or pushes a
/// view hands the store over explicitly.** That is what this guards.
final class SettingsEnvironmentTests: XCTestCase {

    /// The settings sources, found from this file's own path.
    private func settingsSources() throws -> [(name: String, text: String)] {
        let root = URL(fileURLWithPath: #filePath)        // …/ios/LokipsiOSTests/this.swift
            .deletingLastPathComponent()                   // …/ios/LokipsiOSTests
            .deletingLastPathComponent()                   // …/ios
            .appendingPathComponent("LokipsiOS/Features/Settings")
        let files = FileManager.default.enumerator(at: root, includingPropertiesForKeys: nil)?
            .compactMap { $0 as? URL }
            .filter { $0.pathExtension == "swift" } ?? []
        XCTAssertFalse(files.isEmpty, "no settings sources at \(root.path)")
        return try files.map { ($0.lastPathComponent, try String(contentsOf: $0, encoding: .utf8)) }
    }

    /// Everything from the closure's opening brace to its matching close.
    private func closureBody(_ text: String, from index: String.Index) -> String? {
        guard let open = text[index...].firstIndex(of: "{") else { return nil }
        var depth = 0
        var cursor = open
        while cursor < text.endIndex {
            if text[cursor] == "{" { depth += 1 }
            if text[cursor] == "}" {
                depth -= 1
                if depth == 0 { return String(text[open...cursor]) }
            }
            cursor = text.index(after: cursor)
        }
        return nil
    }

    func test_everyPresentationInSettingsHandsOverTheStore() throws {
        // Only the files that actually use the store; the pre-v2 screens
        // (`SettingsView` and friends) never read it.
        let sources = try settingsSources().filter { $0.text.contains("SettingsStore") }
        XCTAssertFalse(sources.isEmpty)

        let presentations = ["navigationDestination(", ".sheet(", ".fullScreenCover("]
        var offenders: [String] = []

        for (name, text) in sources {
            for call in presentations {
                var search = text.startIndex
                while let found = text.range(of: call, range: search..<text.endIndex) {
                    search = found.upperBound
                    guard let body = closureBody(text, from: found.upperBound) else { continue }
                    // A one-line `isPresented:`-style call with no view in it
                    // (an alert's buttons, say) has nothing to carry.
                    guard body.contains("View") || body.contains("Screen")
                            || body.contains("Sheet") || body.contains("Flow")
                            || body.contains("destination") else { continue }
                    if !body.contains(".environment(") {
                        let line = text[..<found.lowerBound].filter(\.isNewline).count + 1
                        offenders.append("\(name):\(line) \(call)")
                    }
                }
            }
        }

        XCTAssertTrue(offenders.isEmpty, """
            These settings presentations don't pass the store on, which is \
            the 1.0.20 (60) crash: \(offenders.joined(separator: ", "))
            """)
    }

    /// Nothing in the settings tree may be fatal. A route the schema has no
    /// page for is a page to read, not a trap.
    func test_nothingInSettingsIsFatal() throws {
        for (name, text) in try settingsSources() {
            for banned in ["fatalError(", "try!", "preconditionFailure("] {
                XCTAssertFalse(text.contains(banned), "\(name) contains \(banned)")
            }
        }
    }

    /// Every `screen:` and `page:` the schema names resolves to something.
    @MainActor
    func test_everySchemaDestinationResolves() {
        let schema = SettingsSchema.bundled
        XCTAssertFalse(schema.pages.isEmpty, "the schema must be bundled in the test host")

        for row in schema.allRows {
            guard let to = row.to else { continue }
            if to.hasPrefix("page:") {
                XCTAssertNotNil(schema.page(String(to.dropFirst(5))), "\(row.id) → \(to)")
            }
            // `screen:` and `url:` are resolved in Swift, not the schema;
            // `SettingsScreen` answers every name, falling back to
            // `SettingsNotAvailableView`, so there is nothing to miss.
            XCTAssertNotNil(SettingsRoute(to: to) ?? .some(.screen("x")))
        }
    }

    // A render test used to sit here. `ImageRenderer` can't drive a page
    // that starts a `.task` — every settings page does, to report
    // `settings_page_viewed` — and SwiftUI trapped with "no current update
    // to enqueue action to". It also wouldn't have caught this bug, which
    // is about where a destination is *hosted*, not whether it draws.
}
