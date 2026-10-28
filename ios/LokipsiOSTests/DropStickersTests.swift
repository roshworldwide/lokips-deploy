import ImageIO
import UIKit
import XCTest
@testable import LokipsiOS

/// The stickers' wire format against the server's strict `Stickers` schema
/// (backend/src/routes/drops.routes.ts): every type carries exactly the keys
/// the server takes, inside its limits, and Android's JSON reads back.
final class DropStickersTests: XCTestCase {

    private static let geometry: Set<String> = ["id", "x", "y", "scale", "rotation", "type"]

    /// The server's keys per type, beyond the geometry.
    private static let serverKeys: [String: Set<String>] = [
        "text": ["text", "font", "color", "align", "ground", "outline", "shadow", "glow", "motion", "size"],
        "gif": ["src", "title"],
        "image": ["src"],
        "time": ["label"],
        "hashtag": ["tag"],
        "location": ["name"],
        "poll": ["question", "options"],
        "link": ["href", "label"],
        "mention": ["handle", "name"],
        "giphy": ["src", "title", "ratio"],
    ]

    private static let everyFace: [DropSticker.Face] = [
        .text(DropTextStyle(text: "Hello", font: .neon, color: .pink, align: .left, ground: .ink,
                            outline: true, shadow: true, glow: true, motion: .wave, size: 40)),
        .gif(src: "lol", title: "LOL"),
        .art(src: "chai_peelo"),
        .time(label: "9:41 PM"),
        .hashtag(tag: "lokips"),
        .location(name: "Mumbai"),
        .poll(question: "Chai or coffee?", options: ["Chai", "Coffee"]),
        .link(href: "https://lokips.com", label: "lokips.com"),
        .mention(handle: "ravi", name: "Ravi"),
        .giphy(id: "zVs0a5PC2tioxlmqgJ", title: "Hello Sticker", ratio: 1.25),
    ]

    private func json(_ stickers: [DropSticker]) throws -> [[String: Any]] {
        let field = try XCTUnwrap(DropSticker.field(stickers))
        return try XCTUnwrap(JSONSerialization.jsonObject(with: Data(field.utf8)) as? [[String: Any]])
    }

    func test_everyTypeSendsExactlyTheServersKeys() throws {
        let sent = try json(Self.everyFace.map { DropSticker(face: $0) })
        XCTAssertEqual(sent.count, Self.everyFace.count)
        for object in sent {
            let type = try XCTUnwrap(object["type"] as? String)
            let expected = try XCTUnwrap(Self.serverKeys[type], "the server has no type \(type)")
            XCTAssertEqual(Set(object.keys), Self.geometry.union(expected), type)
        }
        XCTAssertEqual(Set(sent.compactMap { $0["type"] as? String }), Set(Self.serverKeys.keys))
    }

    func test_geometryIsClampedToTheServersLimits() throws {
        let wild = DropSticker(x: -20, y: 140, scale: 9, rotation: 1000, face: .hashtag(tag: "x"))
        let small = DropSticker(x: 50, y: 50, scale: 0.01, rotation: -1000, face: .hashtag(tag: "x"))
        let sent = try json([wild, small])
        XCTAssertEqual(sent[0]["x"] as? Double, 0)
        XCTAssertEqual(sent[0]["y"] as? Double, 100)
        XCTAssertEqual(sent[0]["scale"] as? Double, 4)
        XCTAssertEqual(sent[1]["scale"] as? Double, 0.2)
        for object in sent {
            let rotation = try XCTUnwrap(object["rotation"] as? Double)
            XCTAssertTrue((-180...180).contains(rotation), "\(rotation)")
        }
        XCTAssertEqual(sent[0]["rotation"] as? Double, -80)
    }

    func test_textIsTrimmedAndBoundedAndSizeClamped() throws {
        let long = String(repeating: "a", count: 600)
        let sent = try json([
            DropSticker(face: .text(DropTextStyle(text: "  hi  ", size: 4))),
            DropSticker(face: .text(DropTextStyle(text: long, size: 300))),
        ])
        XCTAssertEqual(sent[0]["text"] as? String, "hi")
        XCTAssertEqual(sent[0]["size"] as? Double, 12)
        XCTAssertEqual((sent[1]["text"] as? String)?.count, 500)
        XCTAssertEqual(sent[1]["size"] as? Double, 96)
    }

    func test_atMostTwentyAreSentAndNoneIsNoField() throws {
        let many = (0..<25).map { DropSticker(face: .hashtag(tag: "t\($0)")) }
        XCTAssertEqual(try json(many).count, DropSticker.maxCount)
        XCTAssertNil(DropSticker.field([]))
    }

    func test_bundledIdsMatchTheServersPatterns() {
        for gif in DropArtCatalog.gifs {
            XCTAssertNotNil(gif.range(of: "^[a-z0-9-]{1,32}$", options: .regularExpression), gif)
        }
        XCTAssertEqual(DropArtCatalog.gifs.count, 18)
        for art in DropArtCatalog.art {
            XCTAssertNotNil(art.id.range(of: "^[a-z0-9_]{1,40}$", options: .regularExpression), art.id)
        }
        XCTAssertEqual(DropArtCatalog.art.count, 40)
        XCTAssertEqual(Set(DropArtCatalog.art.map(\.id)).count, 40, "an art id is repeated")
    }

    func test_everyFaceSurvivesARoundTrip() throws {
        let stickers = Self.everyFace.map { DropSticker(x: 30, y: 60, scale: 1.5, rotation: 45, face: $0) }
        let field = try XCTUnwrap(DropSticker.field(stickers))
        let back = try JSONDecoder().decode([DropSticker].self, from: Data(field.utf8))
        XCTAssertEqual(back, stickers)
    }

    /// Android's sticker JSON (`DropsStickers.kt`), including a type this
    /// build doesn't know: that one is skipped, the rest read.
    func test_androidsJSONReadsAndAnUnknownTypeIsSkipped() throws {
        let android = """
        [{"id":"a1","x":20,"y":30,"scale":1.2,"rotation":-15,"type":"text","text":"Namaste","font":"serif",
          "color":"blue","align":"right","ground":"paper","outline":false,"shadow":true,"glow":false,"motion":"pop","size":28},
         {"id":"a2","x":50,"y":50,"scale":1,"rotation":0,"type":"sparkle","sparkle":"x"},
         {"id":"a3","x":70,"y":80,"scale":0.8,"rotation":10,"type":"gif","src":"wow","title":"WOW"}]
        """
        let read = try JSONDecoder().decode([LossyDropSticker].self, from: Data(android.utf8)).compactMap(\.sticker)
        XCTAssertEqual(read.map(\.id), ["a1", "a3"])
        let style = try XCTUnwrap(read[0].textStyle)
        XCTAssertEqual(style.text, "Namaste")
        XCTAssertEqual(style.font, .editor, "the prototype's serif reads as Editor")
        XCTAssertEqual(style.color, .blue)
        XCTAssertEqual(style.align, .right)
        XCTAssertEqual(style.ground, .paper)
        XCTAssertEqual(style.motion, .pop)
        XCTAssertEqual(read[0].rotation, -15)
        XCTAssertEqual(read[1].face, .gif(src: "wow", title: "WOW"))
    }

    // MARK: GIPHY

    func test_aGiphyStickerIsClampedAndOnlyEverAnId() throws {
        let sent = try json([
            DropSticker(face: .giphy(id: "abc123", title: String(repeating: "t", count: 120), ratio: 40)),
            DropSticker(face: .giphy(id: "abc123", title: "", ratio: .nan)),
        ])
        XCTAssertEqual(sent[0]["src"] as? String, "abc123")
        XCTAssertEqual((sent[0]["title"] as? String)?.count, 80)
        XCTAssertEqual(sent[0]["ratio"] as? Double, 5)
        XCTAssertEqual(sent[1]["ratio"] as? Double, 1)
        XCTAssertNil(sent[0]["url"], "a drop never carries a URL")
    }

    func test_aGiphyStickerThatIsNotAnIdIsSkipped() throws {
        let wire = """
        [{"id":"g1","x":50,"y":50,"scale":1,"rotation":0,"type":"giphy","src":"zVs0a5PC2tioxlmqgJ","title":"Hi","ratio":0.5},
         {"id":"g2","x":50,"y":50,"scale":1,"rotation":0,"type":"giphy","src":"https://evil.example/x.gif","title":"","ratio":1},
         {"id":"g3","x":50,"y":50,"scale":1,"rotation":0,"type":"giphy","src":"a-b","title":"","ratio":1}]
        """
        let read = try JSONDecoder().decode([LossyDropSticker].self, from: Data(wire.utf8)).compactMap(\.sticker)
        XCTAssertEqual(read.map(\.id), ["g1"])
        XCTAssertEqual(read[0].face, .giphy(id: "zVs0a5PC2tioxlmqgJ", title: "Hi", ratio: 0.5))
    }

    func test_giphyIdsAndURLs() {
        XCTAssertTrue(DropGiphy.isID("zVs0a5PC2tioxlmqgJ"))
        for bad in ["", "a-b", "a b", "a/b", "é1", String(repeating: "a", count: 65), "../x"] {
            XCTAssertFalse(DropGiphy.isID(bad), bad)
            XCTAssertNil(DropGiphy.url(id: bad), bad)
        }
        XCTAssertEqual(DropGiphy.url(id: "abc")?.absoluteString, "https://media.giphy.com/media/abc/giphy.webp")
        XCTAssertEqual(DropGiphy.size(ratio: 2, long: 160), CGSize(width: 160, height: 80))
        XCTAssertEqual(DropGiphy.size(ratio: 0.5, long: 160), CGSize(width: 80, height: 160))
        XCTAssertEqual(DropGiphy.size(ratio: 100, long: 160), CGSize(width: 160, height: 32))
    }

    /// GET /drops/gifs as the server sends it (backend test/drops-giphy.test.ts).
    func test_aGifPageReadsAndABadResultIsLeftOut() throws {
        let wire = """
        {"enabled":true,"next":24,"gifs":[
          {"id":"abc123XYZ","title":"abc123XYZ Sticker by Someone","url":"https://media2.giphy.com/media/abc123XYZ/200w.webp","width":200,"height":150},
          {"id":"bad id","title":"","url":"https://media2.giphy.com/media/x/200w.webp","width":200,"height":200},
          {"id":"nourl","title":"","width":200,"height":200}
        ]}
        """
        let page = try JSONDecoder().decode(DropGifPage.self, from: Data(wire.utf8))
        XCTAssertTrue(page.enabled)
        XCTAssertEqual(page.next, 24)
        XCTAssertEqual(page.gifs.map(\.id), ["abc123XYZ"])
        XCTAssertEqual(page.gifs[0].ratio, 200.0 / 150.0, accuracy: 0.0001)

        let off = try JSONDecoder().decode(DropGifPage.self, from: Data(#"{"enabled":false,"gifs":[],"next":null}"#.utf8))
        XCTAssertEqual(off, .off)
    }

    /// GIF frames keep their delays; a long one is thinned to 60 frames
    /// without losing its length.
    func test_animationsKeepTheirTimingAndAreCapped() throws {
        func gif(frames: Int, delay: Double) throws -> CGImageSource {
            let data = NSMutableData()
            let dest = try XCTUnwrap(CGImageDestinationCreateWithData(data, "com.compuserve.gif" as CFString, frames, nil))
            let pixel = try XCTUnwrap(UIGraphicsImageRenderer(size: CGSize(width: 4, height: 4)).image { ctx in
                UIColor.red.setFill(); ctx.fill(CGRect(x: 0, y: 0, width: 4, height: 4))
            }.cgImage)
            let props = [kCGImagePropertyGIFDictionary: [kCGImagePropertyGIFDelayTime: delay]] as CFDictionary
            for _ in 0..<frames { CGImageDestinationAddImage(dest, pixel, props) }
            XCTAssertTrue(CGImageDestinationFinalize(dest))
            return try XCTUnwrap(CGImageSourceCreateWithData(data, nil))
        }
        let short = try XCTUnwrap(DropAnimation.decode(try gif(frames: 10, delay: 0.05)).image)
        XCTAssertEqual(short.images?.count, 10)
        XCTAssertEqual(short.duration, 0.5, accuracy: 0.01)

        let long = try XCTUnwrap(DropAnimation.decode(try gif(frames: 130, delay: 0.04), maxPixel: 2).image)
        XCTAssertLessThanOrEqual(long.images?.count ?? 0, DropAnimation.maxFrames)
        XCTAssertEqual(long.duration, 5.2, accuracy: 0.05)
        XCTAssertLessThanOrEqual(long.size.width, 2)
    }

    /// For checking against the server's own schema: the test log carries the
    /// field this build sends for every face (`DROPSTICKERS_JSON:`).
    func test_printsTheFieldForTheServerCheck() throws {
        let stickers = Self.everyFace.map { DropSticker(x: 30, y: 60, scale: 1.5, rotation: 270, face: $0) }
        print("DROPSTICKERS_JSON: \(try XCTUnwrap(DropSticker.field(stickers)))")
    }
}
