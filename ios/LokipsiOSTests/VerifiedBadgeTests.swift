import SwiftUI
import XCTest
@testable import LokipsiOS

/// Part E of `Lokips_Verified_Badge_iOS.md`: the seal's geometry, the badge
/// sizes, what it renders as, the display-name rule, and that no tick
/// character has crept back into the UI.
@MainActor
final class VerifiedBadgeTests: XCTestCase {

    // MARK: - 1. The shape

    /// The seal stays inside its box and very nearly fills it.
    ///
    /// **Not all the way to the edge, and it can't be.** Each lobe is a
    /// quadratic curve whose control point *is* the star's vertex, and a
    /// quadratic never reaches its control point — it passes through
    /// `(P0 + 2·C + P2) / 4`. With `cornerCut = 0.5` the apex therefore
    /// lands about half a point inside a 24-point box, and the shape
    /// measures ~22.1 across rather than 24.
    ///
    /// This asked for 22.8 and so could never pass. Loosening it is right
    /// rather than reshaping the seal: the geometry is fixed by the badge
    /// spec and drawn identically on Android and web, and tuning
    /// `innerRatio` or `cornerCut` to satisfy a number here would put the
    /// three clients out of step.
    func test_theSealFillsIts24By24Box() {
        let rect = CGRect(x: 0, y: 0, width: 24, height: 24)
        let bounds = LokipsSeal().path(in: rect).boundingRect
        XCTAssertGreaterThanOrEqual(bounds.minX, -0.01)
        XCTAssertGreaterThanOrEqual(bounds.minY, -0.01)
        XCTAssertLessThanOrEqual(bounds.maxX, 24.01)
        XCTAssertLessThanOrEqual(bounds.maxY, 24.01)
        XCTAssertGreaterThanOrEqual(bounds.width, 24 * 0.9)
        XCTAssertGreaterThanOrEqual(bounds.height, 24 * 0.9)
    }

    /// Centred both ways, with the top lobe just inside the edge.
    func test_theTopPointIsCentred() {
        let rect = CGRect(x: 0, y: 0, width: 24, height: 24)
        let bounds = LokipsSeal().path(in: rect).boundingRect
        XCTAssertEqual(bounds.midX, 12, accuracy: 0.05)
        XCTAssertEqual(bounds.midY, 12, accuracy: 0.05)
        // The first vertex is straight up, so the top lobe is the highest
        // thing in the box — within a point of the edge, not on it (see
        // `test_theSealFillsIts24By24Box`).
        XCTAssertGreaterThan(bounds.minY, 0)
        XCTAssertLessThan(bounds.minY, 1)
        // And the bottom lobe mirrors it.
        XCTAssertEqual(24 - bounds.maxY, bounds.minY, accuracy: 0.05)
    }

    func test_theCheckStaysInsideTheSeal() {
        let rect = CGRect(x: 0, y: 0, width: 24, height: 24)
        let check = LokipsCheck().path(in: rect).boundingRect
        XCTAssertEqual(check.minX, 7.5, accuracy: 0.01)
        XCTAssertEqual(check.maxX, 16.5, accuracy: 0.01)
        XCTAssertEqual(check.minY, 9.2, accuracy: 0.01)
        XCTAssertEqual(check.maxY, 15.4, accuracy: 0.01)
    }

    // MARK: - 2. Badge sizes (A4)

    func test_badgeSizeIsTheNameSizeTimesPointEightEight() {
        XCTAssertEqual(NameFont.lokips(28, .bold).badgeSize, 24.5)
        XCTAssertEqual(NameFont.lokips(17, .semibold).badgeSize, 15)
        XCTAssertEqual(NameFont.lokips(16, .semibold).badgeSize, 14)
    }

    func test_theBadgeNeverGoesBelowThirteen() {
        XCTAssertEqual(NameFont.lokips(12, .semibold).badgeSize, 13)
        XCTAssertEqual(NameFont.lokips(8, .semibold).badgeSize, 13)
    }

    func test_theCapHeightIsAboutSeventyPercent() {
        // The badge centres on half the cap height above the baseline, so a
        // wrong cap height is a visibly low or high badge.
        let font = NameFont.lokips(28, .bold)
        XCTAssertGreaterThan(font.capHeight, 28 * 0.6)
        XCTAssertLessThan(font.capHeight, 28 * 0.8)
    }

    // MARK: - 3. What it draws

    func test_theSealIsBlueWithAWhiteCheckOnATransparentGround() throws {
        let renderer = ImageRenderer(content: VerifiedBadge(size: 48))
        renderer.scale = 1
        let image = try XCTUnwrap(renderer.uiImage)
        XCTAssertEqual(image.size.width, 48, accuracy: 1)

        let top = try XCTUnwrap(colour(of: image, x: 24, y: 4))
        XCTAssertGreaterThan(top.blue, 0.6, "the top lobe is Lokips blue")
        XCTAssertGreaterThan(top.blue, top.red)
        XCTAssertGreaterThan(top.alpha, 0.9)

        let onCheck = try XCTUnwrap(colour(of: image, x: 21, y: 30))
        XCTAssertGreaterThan(onCheck.red, 0.85, "the check is white")
        XCTAssertGreaterThan(onCheck.green, 0.85)
        XCTAssertGreaterThan(onCheck.blue, 0.85)

        let corner = try XCTUnwrap(colour(of: image, x: 0, y: 0))
        XCTAssertLessThan(corner.alpha, 0.1, "the corner is outside the seal")
    }

    func test_anOrganisationsSealIsGoldAndAnIndividualsIsBlue() throws {
        let blue = try XCTUnwrap(topLobeColour(of: .individual))
        XCTAssertGreaterThan(blue.blue, blue.red, "an individual's seal is blue")

        let gold = try XCTUnwrap(topLobeColour(of: .company))
        XCTAssertGreaterThan(gold.red, gold.blue, "an organisation's seal is gold")
        XCTAssertGreaterThan(gold.green, gold.blue)
    }

    private func topLobeColour(of type: UserType)
        -> (red: CGFloat, green: CGFloat, blue: CGFloat, alpha: CGFloat)? {
        let renderer = ImageRenderer(content: VerifiedBadge(size: 48, userType: type))
        renderer.scale = 1
        guard let image = renderer.uiImage else { return nil }
        return colour(of: image, x: 24, y: 4)
    }

    // MARK: - 4. No tick characters anywhere in the UI

    /// No tick may stand in for the seal where a name or a badge is
    /// drawn (`BadgeCharacterScan`). Ticks elsewhere — a form's "available"
    /// hint, the plan comparison table — are ordinary copy.
    func test_noTickCharactersInSwiftSources() throws {
        let ticks: [Character] = ["\u{2713}", "\u{2714}", "\u{2705}", "\u{2611}", "\u{221A}"]
        let files = BadgeCharacterScan.sources(from: #filePath)
        XCTAssertFalse(files.isEmpty, "the sources should be reachable from the test bundle")
        let offences = BadgeCharacterScan.offences(of: ticks, in: files)
        XCTAssertTrue(offences.isEmpty, "the seal is drawn, never typed: \(offences)")
    }

    // MARK: - The display name rule (C2)

    func test_tickLikeNamesAreRefused() {
        for name in ["Riya \u{2713}", "Riya \u{2714}", "Riya \u{2705}", "Riya \u{2611}",
                     "Riya \u{221A}", "Riya \u{1F535}", "Riya \u{1F4A0}"] {
            XCTAssertEqual(DisplayNameRules.refusal(for: name),
                           "Names can't include check marks or badge symbols.", name)
        }
    }

    func test_ordinaryNamesAreFine() {
        for name in ["Riya Sharma", "Bapu Seth", "محمد", "李雷", "Anne-Marie O'Neill"] {
            XCTAssertNil(DisplayNameRules.refusal(for: name), name)
        }
    }

    // MARK: Helpers

    /// The colour at `(x, y)` **measured from the top left**, as the view
    /// is drawn.
    ///
    /// A `CGContext`'s origin is the bottom left, so this used to sample
    /// `height - y` without saying so: every point in these tests was
    /// upside down. The top-lobe sample passed anyway because the seal is
    /// symmetric, while the check sample landed in blue sky well above the
    /// tick and reported "the check is not white" for weeks.
    private func colour(of image: UIImage, x: Int, y: Int)
        -> (red: CGFloat, green: CGFloat, blue: CGFloat, alpha: CGFloat)? {
        guard let cgImage = image.cgImage else { return nil }
        var pixel: [UInt8] = [0, 0, 0, 0]
        guard let context = CGContext(
            data: &pixel, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
            space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ) else { return nil }
        let flipped = cgImage.height - 1 - y
        context.translateBy(x: CGFloat(-x), y: CGFloat(-flipped))
        context.draw(cgImage, in: CGRect(x: 0, y: 0,
                                         width: cgImage.width, height: cgImage.height))
        let alpha = CGFloat(pixel[3]) / 255
        guard alpha > 0 else { return (0, 0, 0, 0) }
        // The context is premultiplied, so undo it before comparing.
        return (CGFloat(pixel[0]) / 255 / alpha,
                CGFloat(pixel[1]) / 255 / alpha,
                CGFloat(pixel[2]) / 255 / alpha,
                alpha)
    }
}
