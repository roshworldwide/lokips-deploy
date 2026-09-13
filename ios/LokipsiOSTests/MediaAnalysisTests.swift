import ImageIO
import UIKit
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

    // MARK: - userQuery cap (spec: "<=500 chars", counted as the server counts)

    func test_serverQueryIsNilForBlankAndUntouchedWhenShort() {
        XCTAssertNil(MediaGate.serverQuery(nil))
        XCTAssertNil(MediaGate.serverQuery("   \n"))
        XCTAssertEqual(MediaGate.serverQuery("  how was this shot?  "), "how was this shot?")
    }

    func test_serverQueryCapsByUTF16UnitsNotCharacters() {
        // One family emoji is a single Character but 11 UTF-16 units — zod's
        // max(500) counts the latter. 500 of them must not go up as-is.
        let family = "👨‍👩‍👧‍👦"
        let q = String(repeating: family, count: 500)
        let capped = MediaGate.serverQuery(q)!
        XCTAssertLessThanOrEqual(capped.utf16.count, 500)
        // Cut on a character boundary, never mid-glyph.
        XCTAssertEqual(capped.utf16.count % family.utf16.count, 0)
        // A plain 600-letter question keeps exactly 500.
        XCTAssertEqual(MediaGate.serverQuery(String(repeating: "a", count: 600))?.count, 500)
    }

    // MARK: - Failure → action (spec "Errors" table)

    func test_planLimit403OffersUpgrade() {
        let f = MediaFailure.from(APIError.forbidden(
            message: "You've used all 5 images this month. Upgrade to Portfolio for more.", code: nil))
        XCTAssertEqual(f.action, .upgrade)
        XCTAssertEqual(f.message, "You've used all 5 images this month. Upgrade to Portfolio for more.")
        XCTAssertFalse(f.uploadGone)
    }

    func test_expiredUpload400RetriesByReuploading() {
        let f = MediaFailure.from(APIError.server(
            statusCode: 400, message: "Upload not found or expired. Please attach the file again.", requestId: nil))
        XCTAssertEqual(f.action, .retry)
        XCTAssertTrue(f.uploadGone, "the mediaUrl is dead; the bytes on the phone are not")
        XCTAssertEqual(f.message, "Upload not found or expired. Please attach the file again.")
    }

    func test_contentFlagged400OnlyOffersAnotherFile() {
        let f = MediaFailure.from(APIError.server(
            statusCode: 400, message: "This type of content can't be analyzed. Try another file.", requestId: nil))
        XCTAssertEqual(f.action, .reattach)
        XCTAssertFalse(f.uploadGone)
        XCTAssertEqual(f.message, "This type of content can't be analyzed. Try another file.")
    }

    func test_grokFailure502IsRetryableVerbatim() {
        let f = MediaFailure.from(APIError.server(
            statusCode: 502, message: "Analysis failed. Try again in a moment.", requestId: nil))
        XCTAssertEqual(f.action, .retry)
        XCTAssertEqual(f.message, "Analysis failed. Try again in a moment.")
    }

    func test_rateLimitOfflineAndValidationMap() {
        XCTAssertEqual(MediaFailure.from(APIError.rateLimited(retryAfter: 30)).action, .retry)
        XCTAssertEqual(MediaFailure.from(APIError.network(URLError(.notConnectedToInternet))).action, .retry)
        let zod = MediaFailure.from(APIError.validation([FieldError(path: "userQuery", message: "Too long")]))
        XCTAssertEqual(zod.action, .reattach)
        XCTAssertEqual(zod.message, "Too long")
        XCTAssertEqual(MediaFailure.from(NSError(domain: "x", code: 1)).action, .retry)
    }

    func test_sessionAndLookupFailuresOnlyOfferAnotherFile() {
        XCTAssertEqual(MediaFailure.from(APIError.unauthorized).action, .reattach)
        XCTAssertEqual(MediaFailure.from(APIError.notFound(resource: nil)).action, .reattach)
        XCTAssertEqual(MediaFailure.from(APIError.conflict(message: "x")).action, .reattach)
    }

    func test_localGateFailureNeverOffersRetry() {
        let f = MediaFailure.local(MediaGate.videoTooBigMessage)
        XCTAssertEqual(f.action, .reattach)
        XCTAssertFalse(f.uploadGone)
    }

    // MARK: - Photo-library normalisation

    private func png(width: Int, height: Int) -> Data {
        UIGraphicsImageRenderer(size: CGSize(width: width, height: height)).pngData { ctx in
            UIColor.systemBlue.setFill(); ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
        }
    }

    func test_acceptedFormatUnderLimitPassesThroughUntouched() {
        let data = png(width: 40, height: 40)
        XCTAssertEqual(MediaImageNormalizer.normalize(data), .ready(data: data, ext: "png"))
    }

    func test_unsupportedButDecodableFormatIsRejectedLikeTheFilesPath() throws {
        // A GIF opens fine in ImageIO; the spec still says jpg/png/webp only.
        let src = try XCTUnwrap(CGImageSourceCreateWithData(png(width: 8, height: 8) as CFData, nil))
        let out = NSMutableData()
        let dest = try XCTUnwrap(CGImageDestinationCreateWithData(out, "com.compuserve.gif" as CFString, 1, nil))
        CGImageDestinationAddImageFromSource(dest, src, 0, nil)
        XCTAssertTrue(CGImageDestinationFinalize(dest))
        XCTAssertEqual(MediaImageNormalizer.normalize(out as Data), .unsupported)
        XCTAssertEqual(MediaImageNormalizer.normalize(Data("not an image".utf8)), .unsupported)
    }

    func test_heicIsTranscodedToJPEGAndFitsTheGate() throws {
        let src = try XCTUnwrap(CGImageSourceCreateWithData(png(width: 64, height: 64) as CFData, nil))
        let out = NSMutableData()
        // HEIC encoding needs hardware on device; the simulator can't always
        // write it, in which case the test is skipped rather than passed.
        guard let dest = CGImageDestinationCreateWithData(out, "public.heic" as CFString, 1, nil),
              CGImageDestinationAddImageFromSource(dest, src, 0, nil) == (),
              CGImageDestinationFinalize(dest), out.length > 0 else {
            throw XCTSkip("No HEIC encoder in this environment")
        }
        guard case .ready(let data, let ext) = MediaImageNormalizer.normalize(out as Data) else {
            return XCTFail("HEIC should transcode")
        }
        XCTAssertEqual(ext, "jpg")
        let type = CGImageSourceCreateWithData(data as CFData, nil).flatMap { CGImageSourceGetType($0) as String? }
        XCTAssertEqual(type, "public.jpeg")
    }

    func test_oversizeAcceptedFormatIsDownscaledToFit() throws {
        // A noisy 3000×3000 PNG is far over the 1 MB cap used here; the
        // normaliser must step it down rather than bounce it.
        let size = 3000
        var bytes = [UInt8](repeating: 0, count: size * size * 4)
        var seed: UInt32 = 12345
        for i in bytes.indices { seed = seed &* 1664525 &+ 1013904223; bytes[i] = UInt8(truncatingIfNeeded: seed >> 24) }
        let cg = try XCTUnwrap(CGImage(
            width: size, height: size, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: size * 4,
            space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
            provider: CGDataProvider(data: Data(bytes) as CFData)!, decode: nil, shouldInterpolate: false,
            intent: .defaultIntent))
        let pngData = try XCTUnwrap(UIImage(cgImage: cg).pngData())
        let cap = 1 * 1024 * 1024
        XCTAssertGreaterThan(pngData.count, cap)
        guard case .ready(let data, let ext) = MediaImageNormalizer.normalize(pngData, maxBytes: cap) else {
            return XCTFail("should downscale to fit")
        }
        XCTAssertEqual(ext, "jpg")
        XCTAssertLessThanOrEqual(data.count, cap)
    }

    func test_webPPassesThroughAsWebP() throws {
        // A 4×4 lossless WebP (Pillow-generated). ImageIO can read WebP but
        // not write it, so the fixture is embedded.
        let webp = try XCTUnwrap(Data(base64Encoded: "UklGRh4AAABXRUJQVlA4TBEAAAAvA8AAAAdQvHoUuf+BiOh/AAA="))
        XCTAssertEqual(MediaImageNormalizer.normalize(webp), .ready(data: webp, ext: "webp"))
        XCTAssertEqual(MediaGate.check(ext: "webp", byteCount: webp.count), .ok(.image))
        XCTAssertEqual(MediaGate.mime(forExt: "webp"), "image/webp")
    }

    func test_thumbnailIsSmall() {
        let thumb = MediaImageNormalizer.thumbnail(png(width: 2000, height: 1000), maxPixel: 160)
        let img = thumb.flatMap(UIImage.init)
        XCTAssertNotNil(img)
        XCTAssertLessThanOrEqual(img?.size.width ?? 999, 160)
    }

    // MARK: - Result view helpers

    func test_displayToolsAreDedupedAndCappedAtTwelve() throws {
        let json = """
        {"success":true,"aiInsight":"x","guidance":[],"tools":[\((0..<15).map { "{\"id\":\"t\($0 % 14)\",\"name\":\"n\",\"category\":\"c\"}" }.joined(separator: ","))]}
        """
        let r = try JSONDecoder().decode(MediaAnalysisResult.self, from: Data(json.utf8))
        XCTAssertEqual(r.tools.count, 15)
        XCTAssertEqual(r.displayTools.count, 12)
        XCTAssertEqual(Set(r.displayTools.map(\.id)).count, 12, "no id repeats")
    }

    func test_toolSectionsFollowGuidanceCategoriesThenTheRest() throws {
        let json = """
        {"success":true,"aiInsight":"x",
         "guidance":[{"step":1,"phase":"Start here","title":"a","description":"d","category":"Video Editing"},
                     {"step":2,"phase":"Next steps","title":"b","description":"d","category":"Design"}],
         "tools":[{"id":"t1","name":"A","category":"Design"},
                  {"id":"t2","name":"B","category":"Video Editing"},
                  {"id":"t3","name":"C","category":"Audio"},
                  {"id":"t4","name":"D","category":""}]}
        """
        let r = try JSONDecoder().decode(MediaAnalysisResult.self, from: Data(json.utf8))
        let sections = r.toolSections
        XCTAssertEqual(sections.map(\.category), ["Video Editing", "Design", "Audio", "More tools"])
        XCTAssertEqual(sections.map { $0.tools.map(\.id) }, [["t2"], ["t1"], ["t3"], ["t4"]])
    }

    func test_mediaResultMapsOntoTheSharedInsightBlock() throws {
        // The text search's StructuredInsightBlock takes AiInsightMeta; the
        // media result must arrive in that shape with its phases intact and
        // its tools grouped as sections.
        let json = """
        {"success":true,"aiInsight":"A short vertical video.",
         "guidance":[{"step":1,"phase":"Start here","title":"Plan","description":"Sketch it.","category":"Design"},
                     {"step":2,"phase":"Go deeper","title":"Grade","description":"Colour.","category":"Video Editing"},
                     {"step":3,"phase":"Next steps","title":"Cut","description":"Trim.","category":"Video Editing"}],
         "tools":[{"id":"t1","name":"A","category":"Design"},{"id":"t2","name":"B","category":"Video Editing"}]}
        """
        let r = try JSONDecoder().decode(MediaAnalysisResult.self, from: Data(json.utf8))
        let meta = r.asInsightMeta
        XCTAssertEqual(meta.insight, "A short vertical video.")
        // Spec phase order, not step order.
        XCTAssertEqual(meta.guidance.map(\.phase), ["Start here", "Next steps", "Go deeper"])
        XCTAssertEqual(meta.guidance.map(\.title), ["Plan", "Cut", "Grade"])
        XCTAssertEqual(meta.guidance.first?.body, "Sketch it.")
        XCTAssertEqual(meta.guidance.first?.category, "Design")
        XCTAssertEqual(meta.sections.map(\.category), ["Design", "Video Editing"])
        XCTAssertEqual(meta.sections.map(\.toolIds), [["t1"], ["t2"]])
        XCTAssertTrue(meta.recommendedTools.isEmpty)
    }

    func test_textSearchGuidanceStepStillDecodesWithoutPhase() throws {
        // A text search's steps have no phase/category; they must keep
        // decoding (and rendering as the flat list) after the fields were added.
        let step = try JSONDecoder().decode(GuidanceStep.self, from: Data(#"{"title":"t","body":"b"}"#.utf8))
        XCTAssertNil(step.phase)
        XCTAssertNil(step.category)
        XCTAssertEqual(step.title, "t")
    }

    func test_attachmentChipSizeCopy() {
        XCTAssertEqual(MediaAttachmentChip.size(2 * 1024 * 1024 + 512 * 1024), "2.5 MB")
        XCTAssertEqual(MediaAttachmentChip.size(300 * 1024), "300 KB")
        XCTAssertEqual(MediaAttachmentChip.size(10), "1 KB")
    }

    func test_toolCardHostFallback() {
        XCTAssertEqual(AIToolCard.host(of: "https://www.canva.com/pricing"), "canva.com")
        XCTAssertEqual(AIToolCard.host(of: "https://figma.com"), "figma.com")
        XCTAssertEqual(AIToolCard.host(of: nil), "")
        XCTAssertEqual(AIToolCard.host(of: "not a url"), "")
    }

    // MARK: - The return key while a file is attached

    func test_submitActionIgnoresWhileInFlightRegardlessOfAttachment() {
        // The pre-upload window: the pick is still being read, lastMedia is
        // nil — the pick must not be discarded for a text search.
        XCTAssertEqual(ToolsListView.submitAction(hasAttachment: false, mediaState: .uploading(.video)), .ignoreInFlight)
        XCTAssertEqual(ToolsListView.submitAction(hasAttachment: true, mediaState: .uploading(.image)), .ignoreInFlight)
        XCTAssertEqual(ToolsListView.submitAction(hasAttachment: true, mediaState: .analyzing(.video)), .ignoreInFlight)
    }

    func test_submitActionAsksTheAttachmentWhenOneIsShowing() throws {
        let result = try JSONDecoder().decode(MediaAnalysisResult.self, from: Data(#"{"success":true,"aiInsight":"x"}"#.utf8))
        XCTAssertEqual(ToolsListView.submitAction(hasAttachment: true, mediaState: .result(result, .image)), .askAttachment)
        let f = MediaFailure.from(APIError.server(statusCode: 502, message: "Analysis failed. Try again in a moment.", requestId: nil))
        XCTAssertEqual(ToolsListView.submitAction(hasAttachment: true, mediaState: .failed(f)), .askAttachment)
    }

    func test_submitActionIsATextSearchWithoutAnAttachment() {
        XCTAssertEqual(ToolsListView.submitAction(hasAttachment: false, mediaState: .idle), .textSearch)
        // A gate rejection on screen with nothing attached: text search, and
        // the caller clears the error card.
        XCTAssertEqual(ToolsListView.submitAction(hasAttachment: false, mediaState: .failed(.local(MediaGate.unsupportedMessage))), .textSearch)
    }

    // MARK: - api_error screen masking

    func test_apiErrorScreenKeepsTheMediaRoutesLiteral() {
        XCTAssertEqual(HTTPClient.apiErrorScreen(for: "/web-network/analyze-media"), "/web-network/analyze-media")
        XCTAssertEqual(HTTPClient.apiErrorScreen(for: "web-network/upload-media"), "/web-network/upload-media")
        XCTAssertEqual(HTTPClient.apiErrorScreen(for: "/notifications/unread-count"), "/notifications/unread-count")
        XCTAssertEqual(HTTPClient.apiErrorScreen(for: "/posts/reposts-by-user/usr_abc12_def"), "/posts/reposts-by-user/:id")
    }

    func test_apiErrorScreenMasksIdsSlugsAndUsernames() {
        XCTAssertEqual(HTTPClient.apiErrorScreen(for: "/tools/tool_m1abc_9f8e7d6c5b4a"), "/tools/:id")
        XCTAssertEqual(HTTPClient.apiErrorScreen(for: "/tools/ai-builders-guild"), "/tools/:id")
        XCTAssertEqual(HTTPClient.apiErrorScreen(for: "/tools/canva"), "/tools/:id")
        XCTAssertEqual(HTTPClient.apiErrorScreen(for: "/clubs/the-late-night-club/members"), "/clubs/:id/members")
        XCTAssertEqual(HTTPClient.apiErrorScreen(for: "/users/rosh"), "/users/:id")
        XCTAssertEqual(HTTPClient.apiErrorScreen(for: "/users/me"), "/users/me")
        XCTAssertEqual(HTTPClient.apiErrorScreen(for: "/tools/saved"), "/tools/saved")
        XCTAssertEqual(HTTPClient.apiErrorScreen(for: "/tools/collaborations/me"), "/tools/collaborations/me")
        XCTAssertEqual(HTTPClient.apiErrorScreen(for: "/conversations/conv_x1_y2/messages"), "/conversations/:id/messages")
        XCTAssertEqual(HTTPClient.apiErrorScreen(for: "/posts/by-hashtag/design"), "/posts/by-hashtag/:id")
    }
}
