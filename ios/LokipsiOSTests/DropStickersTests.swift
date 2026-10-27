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

    /// For checking against the server's own schema: the test log carries the
    /// field this build sends for every face (`DROPSTICKERS_JSON:`).
    func test_printsTheFieldForTheServerCheck() throws {
        let stickers = Self.everyFace.map { DropSticker(x: 30, y: 60, scale: 1.5, rotation: 270, face: $0) }
        print("DROPSTICKERS_JSON: \(try XCTUnwrap(DropSticker.field(stickers)))")
    }
}
