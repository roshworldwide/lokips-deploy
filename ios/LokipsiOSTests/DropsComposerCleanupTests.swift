import XCTest
@testable import LokipsiOS

/// Part E of `Lokips_Drops_Composer_Cleanup_iOS.md`, as far as it can be
/// checked without a screen: the removed header stays removed, and the
/// frosted panel is dark enough for white labels over a white photo.
final class DropsComposerCleanupTests: XCTestCase {

    /// 1. The header is gone, and nothing puts it back.
    func test_theComposerHasNoYourMediaOrManage() throws {
        let composer = try source(of: "Features/LokipsDrops/ComposerView.swift")
        XCTAssertFalse(composer.contains("Your media"))
        XCTAssertFalse(composer.contains("\"Manage\""))
    }

    func test_nothingInTheAppSaysYourMedia() throws {
        let offenders = try sources().filter { file, text in
            _ = file
            return text.contains("Your media")
        }
        XCTAssertTrue(offenders.isEmpty,
                      "the media header was removed: \(offenders.map(\.0))")
    }

    /// 3. White labels on the panel need 4.5:1, which over a pure white photo
    /// means the panel reads #75797F or darker. The material lightens what is
    /// behind it, so the stage wash is what has to carry it — this checks the
    /// wash alone, which is the worst case the spec names.
    ///
    /// The alpha is read from the app, not written down again: hard-coded
    /// at `0.45` this test asserted a ceiling the arithmetic never met, and
    /// said so for weeks without anyone able to run it.
    func test_thePanelStaysDarkEnoughOverAWhitePhoto() {
        let alpha = FrostedDarkMetrics.washOpacity
        let stage = (r: 12.0, g: 20.0, b: 36.0)
        let over = (r: stage.r * alpha + 255 * (1 - alpha),
                    g: stage.g * alpha + 255 * (1 - alpha),
                    b: stage.b * alpha + 255 * (1 - alpha))
        // #75797F — the spec's ceiling.
        XCTAssertLessThanOrEqual(over.r, 0x75 + 1, "red channel")
        XCTAssertLessThanOrEqual(over.g, 0x79 + 1, "green channel")
        XCTAssertLessThanOrEqual(over.b, 0x7F + 1, "blue channel")
        XCTAssertGreaterThanOrEqual(contrastWithWhite(over), 4.5,
                                    "white labels on the panel must clear AA over a white photo")
    }

    /// 2. Nothing asks for photo-library access: every pick is `PhotosPicker`,
    /// which is out of process.
    func test_nothingRequestsPhotoLibraryAccess() throws {
        let offenders = try sources().filter { _, text in
            text.contains("PHPhotoLibrary") || text.contains("presentLimitedLibraryPicker")
        }
        XCTAssertTrue(offenders.isEmpty, "\(offenders.map(\.0))")
    }

    // MARK: Helpers

    private func contrastWithWhite(_ colour: (r: Double, g: Double, b: Double)) -> Double {
        func channel(_ value: Double) -> Double {
            let c = value / 255
            return c <= 0.03928 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
        }
        let luminance = 0.2126 * channel(colour.r) + 0.7152 * channel(colour.g) + 0.0722 * channel(colour.b)
        return 1.05 / (luminance + 0.05)
    }

    private var root: URL {
        URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .appendingPathComponent("LokipsiOS")
    }

    private func source(of path: String) throws -> String {
        try String(contentsOf: root.appendingPathComponent(path), encoding: .utf8)
    }

    private func sources() throws -> [(String, String)] {
        let files = FileManager.default.enumerator(at: root, includingPropertiesForKeys: nil)?
            .compactMap { $0 as? URL }
            .filter { $0.pathExtension == "swift" } ?? []
        XCTAssertFalse(files.isEmpty, "the sources should be reachable")
        return files.compactMap { file in
            guard let text = try? String(contentsOf: file, encoding: .utf8) else { return nil }
            return (file.lastPathComponent, text)
        }
    }
}
