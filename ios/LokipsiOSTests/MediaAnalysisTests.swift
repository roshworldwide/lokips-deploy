import XCTest
@testable import LokipsiOS

/// Verifies the iOS client against the MEDIA_ANALYSIS spec: the gates and
/// their exact wording, the response contract including its degraded form,
/// and the mapping onto the shared tool card.
final class MediaAnalysisTests: XCTestCase {

    // MARK: - Client gates (spec: "the client checks the same things")

    func test_allowedImageTypesUnderLimitPass() {
        for ext in ["jpg", "jpeg", "png", "webp", "JPG", "PNG"] {
            XCTAssertEqual(MediaGate.check(ext: ext, byteCount: 5 * 1024 * 1024), .ok(.image), ext)
        }
    }

    func test_allowedVideoTypesUnderLimitPass() {
        for ext in ["mp4", "mov", "MP4", "MOV"] {
            XCTAssertEqual(MediaGate.check(ext: ext, byteCount: 25 * 1024 * 1024), .ok(.video), ext)
        }
    }

    func test_anythingElseIsRejectedWithTheSpecMessage() {
        for ext in ["gif", "heic", "pdf", "avi", "mkv", "webm", "txt", ""] {
            XCTAssertEqual(MediaGate.check(ext: ext, byteCount: 10),
                           .rejected("Only MP4/MOV videos or JPG/PNG/WebP images work."), ext)
        }
    }

    func test_oversizeUsesThePerKindMessage() {
        XCTAssertEqual(MediaGate.check(ext: "png", byteCount: 5 * 1024 * 1024 + 1),
                       .rejected("Image is too big. Max 5MB. Try compressing it."))
        XCTAssertEqual(MediaGate.check(ext: "mov", byteCount: 25 * 1024 * 1024 + 1),
                       .rejected("Video is too big. Max 25MB. Try compressing it."))
    }

    func test_limitsAreExactlyTheSpecs() {
        XCTAssertEqual(MediaGate.maxImageBytes, 5 * 1024 * 1024)
        XCTAssertEqual(MediaGate.maxVideoBytes, 25 * 1024 * 1024)
    }

    func test_mimeLabelsAreTruthful() {
        XCTAssertEqual(MediaGate.mime(forExt: "jpg"), "image/jpeg")
        XCTAssertEqual(MediaGate.mime(forExt: "webp"), "image/webp")
        XCTAssertEqual(MediaGate.mime(forExt: "mp4"), "video/mp4")
        XCTAssertEqual(MediaGate.mime(forExt: "mov"), "video/quicktime")
    }

    // MARK: - Plan limits (spec table; display only, server is authoritative)

    func test_monthlyLimitsMatchTheSpecTable() {
        XCTAssertEqual(MediaGate.monthlyLimit(for: .free).videos, 5)
        XCTAssertEqual(MediaGate.monthlyLimit(for: .free).images, 10)
        XCTAssertEqual(MediaGate.monthlyLimit(for: .portfolio).videos, 15)
        XCTAssertEqual(MediaGate.monthlyLimit(for: .portfolio).images, 50)
        XCTAssertEqual(MediaGate.monthlyLimit(for: .bureaucrat).videos, 50)
        XCTAssertEqual(MediaGate.monthlyLimit(for: .bureaucrat).images, 200)
    }

    // MARK: - Response contract

    private let decoder = JSONDecoder()

    func test_decodesTheSpecSuccessPayload() throws {
        // Verbatim from the spec's "Success:" block.
        let json = """
        {
          "success": true,
          "aiInsight": "1-2 sentences on what you uploaded and what it takes",
          "difficultyRealityCheck": {
            "level": "intermediate",
            "timeEstimate": "2-4 hours for a similar result",
            "budgetEstimate": "Free / ₹500-800 per month",
            "beginnerFriendly": false,
            "note": "optional honest warning"
          },
          "guidance": [
            { "step": 1, "phase": "Start here", "title": "T", "description": "D", "category": "Video Editing" }
          ],
          "tools": [
            { "id": "tol_1", "name": "CapCut", "category": "Video Editing",
              "description": "desc", "logo_url": "https://x/logo.png", "website": "https://capcut.com" }
          ],
          "beginnerFriendlyStartingPoint": "If you're new, start with CapCut on your phone",
          "usageRemaining": { "videos": 4, "images": 9 }
        }
        """
        let r = try decoder.decode(MediaAnalysisResult.self, from: Data(json.utf8))
        XCTAssertTrue(r.success)
        XCTAssertEqual(r.aiInsight, "1-2 sentences on what you uploaded and what it takes")
        XCTAssertEqual(r.difficultyRealityCheck?.level, "intermediate")
        XCTAssertEqual(r.difficultyRealityCheck?.beginnerFriendly, false)
        XCTAssertEqual(r.difficultyRealityCheck?.note, "optional honest warning")
        XCTAssertEqual(r.guidance.count, 1)
        XCTAssertEqual(r.guidance[0].phase, "Start here")
        XCTAssertEqual(r.guidance[0].category, "Video Editing")
        XCTAssertEqual(r.tools[0].name, "CapCut")
        // snake_case on the wire, camelCase in the model.
        XCTAssertEqual(r.tools[0].logoUrl, "https://x/logo.png")
        XCTAssertEqual(r.tools[0].website, "https://capcut.com")
        XCTAssertEqual(r.beginnerFriendlyStartingPoint, "If you're new, start with CapCut on your phone")
        XCTAssertEqual(r.usageRemaining?.videos, 4)
        XCTAssertEqual(r.usageRemaining?.images, 9)
    }

    func test_grokOnlyFallbackDecodesAndIsUsable() throws {
        // Spec "Degradation": success:true, guidance:[], a note, tools still
        // attached, and no difficultyRealityCheck at all.
        let json = """
        {
          "success": true,
          "aiInsight": "A short screen recording of a dashboard.",
          "guidance": [],
          "tools": [ { "id": "tol_2", "name": "Figma" } ],
          "note": "The full guide is temporarily unavailable."
        }
        """
        let r = try decoder.decode(MediaAnalysisResult.self, from: Data(json.utf8))
        XCTAssertTrue(r.success)
        XCTAssertNil(r.difficultyRealityCheck)
        XCTAssertTrue(r.guidance.isEmpty)
        XCTAssertTrue(r.guidanceByPhase.isEmpty)
        XCTAssertEqual(r.tools.count, 1)
        XCTAssertEqual(r.note, "The full guide is temporarily unavailable.")
    }

    func test_emptyToolsAndMissingOptionalsDecode() throws {
        let r = try decoder.decode(MediaAnalysisResult.self,
                                   from: Data(#"{"success":true,"aiInsight":"x","tools":[]}"#.utf8))
        XCTAssertTrue(r.tools.isEmpty)
        XCTAssertNil(r.usageRemaining)
        XCTAssertNil(r.beginnerFriendlyStartingPoint)
    }

    func test_uploadResponseDecodes() throws {
        let r = try decoder.decode(MediaUploadResponse.self, from: Data(
            #"{"mediaUrl":"https://bucket/web-network-uploads/wn_ab12_c3d4.mp4","expiresAt":1757721600000}"#.utf8))
        XCTAssertEqual(r.mediaUrl, "https://bucket/web-network-uploads/wn_ab12_c3d4.mp4")
        XCTAssertEqual(r.expiresAt, 1757721600000)
    }

    // MARK: - Guidance grouping

    func test_guidanceGroupsByPhaseInSpecOrderAndCapsAtEight() throws {
        var steps: [String] = []
        // 10 steps, deliberately delivered out of phase order.
        let phases = ["Go deeper", "Start here", "Next steps", "Start here", "Go deeper",
                      "Next steps", "Start here", "Go deeper", "Next steps", "Start here"]
        for (i, p) in phases.enumerated() {
            steps.append(#"{"step":\#(i + 1),"phase":"\#(p)","title":"s\#(i + 1)","description":"","category":"c"}"#)
        }
        let json = #"{"aiInsight":"x","guidance":[\#(steps.joined(separator: ","))]}"#
        let r = try decoder.decode(MediaAnalysisResult.self, from: Data(json.utf8))
        let grouped = r.guidanceByPhase
        XCTAssertEqual(grouped.map(\.phase), ["Start here", "Next steps", "Go deeper"])
        XCTAssertEqual(grouped.flatMap(\.steps).count, 8, "spec caps guidance at 8")
        // Steps inside a phase keep step order.
        XCTAssertEqual(grouped[0].steps.map(\.step), grouped[0].steps.map(\.step).sorted())
    }

    func test_unknownPhaseIsKeptAndSortedLast() throws {
        let json = #"{"aiInsight":"x","guidance":[{"step":1,"phase":"Bonus","title":"a"},{"step":2,"phase":"Start here","title":"b"}]}"#
        let r = try decoder.decode(MediaAnalysisResult.self, from: Data(json.utf8))
        XCTAssertEqual(r.guidanceByPhase.map(\.phase), ["Start here", "Bonus"])
    }

    // MARK: - Tool card mapping

    func test_toolMapsOntoTheSharedCard() throws {
        let t = try decoder.decode(MediaAnalysisTool.self, from: Data(
            #"{"id":"tol_9","name":"CapCut","category":"Video Editing","description":"Edit on phone","logo_url":"https://l/x.png","website":"https://capcut.com"}"#.utf8))
        let tool = Tool.fromMediaAnalysis(t)
        XCTAssertEqual(tool.id, "tol_9")
        XCTAssertEqual(tool.name, "CapCut")
        XCTAssertEqual(tool.category, "Video Editing")
        XCTAssertEqual(tool.description, "Edit on phone")
        XCTAssertEqual(tool.image, "https://l/x.png")
        XCTAssertEqual(tool.websiteUrl, "https://capcut.com")
        // The card shows "Unknown / @" for a nil publisher; a real tool
        // should never render that way.
        XCTAssertNotNil(tool.publisherName)
        XCTAssertTrue(tool.isPublished)
    }
}
