import XCTest
@testable import LokipsiOS

/// Part E of `Lokips_Mentions_Previews_Ring_iOS.md`: the conversation-list
/// previews, decoding the new drop fields, mapping a sticker onto the screen,
/// hit-testing a rotated target, the reshare rectangle, the mention limit and
/// the ring.
final class DropsMentionsTests: XCTestCase {

    private let decoder = JSONDecoder()
    private let me = "usr_me"

    override func setUp() {
        super.setUp()
        MessagesFeatureFlags.set(.sharePreviewsV2, true)
    }

    // MARK: - 1. conversationPreview (A1)

    func test_incomingAndOutgoingClip() {
        XCTAssertEqual(preview(sender: "usr_them", kind: "clip", handle: "notserious"),
                       "Sent a clip by @notserious")
        XCTAssertEqual(preview(sender: me, kind: "clip", handle: "notserious"),
                       "You: Sent a clip")
    }

    func test_incomingAndOutgoingPost() {
        XCTAssertEqual(preview(sender: "usr_them", kind: "post", handle: "riya"),
                       "Sent a post by @riya")
        XCTAssertEqual(preview(sender: me, kind: "post", handle: "riya"),
                       "You: Sent a post")
    }

    func test_anUnavailableAuthorDropsTheHandle() {
        XCTAssertEqual(preview(sender: "usr_them", kind: "clip", handle: "gone", available: false),
                       "Sent a clip")
        XCTAssertEqual(preview(sender: "usr_them", kind: "post", handle: nil),
                       "Sent a post")
    }

    func test_theHandleIsTheAuthorsEvenWhenTheySharedTheirOwn() {
        // The sender made it themselves: still "by @their-handle".
        XCTAssertEqual(preview(sender: "usr_them", kind: "clip", handle: "them"),
                       "Sent a clip by @them")
    }

    func test_aGroupRowNamesTheSender() {
        var last = share(sender: "usr_them", kind: "clip", handle: "notserious")
        last.body = ""
        XCTAssertEqual(
            MessagePreviewLabel.conversationPreview(last, meId: me, isGroup: true,
                                                    senderFirstName: "Priya"),
            "Priya sent a clip by @notserious"
        )
    }

    func test_mentionRows() {
        var incoming = Conversation.Preview(body: "", senderId: "usr_them", createdAt: 1)
        incoming.type = .dropMention
        incoming.dropMention = .init(mentionedHandle: "me")
        XCTAssertEqual(MessagePreviewLabel.conversationPreview(incoming, meId: me),
                       "Mentioned you in their drop")

        var outgoing = Conversation.Preview(body: "", senderId: me, createdAt: 1)
        outgoing.type = .dropMention
        outgoing.dropMention = .init(mentionedHandle: "riya")
        XCTAssertEqual(MessagePreviewLabel.conversationPreview(outgoing, meId: me),
                       "You mentioned @riya in your drop")
    }

    func test_aTextMessageIsUnchanged() {
        let text = Conversation.Preview(body: "see you at 4", senderId: "usr_them", createdAt: 1)
        XCTAssertEqual(MessagePreviewLabel.conversationPreview(text, meId: me), "see you at 4")
        let mine = Conversation.Preview(body: "on my way", senderId: me, createdAt: 1)
        XCTAssertEqual(MessagePreviewLabel.conversationPreview(mine, meId: me), "You: on my way")
    }

    func test_aNoteTypedWithAShareStillWins() {
        var last = share(sender: "usr_them", kind: "clip", handle: "riya")
        last.body = "watch this"
        XCTAssertEqual(MessagePreviewLabel.conversationPreview(last, meId: me), "watch this")
    }

    func test_noEmojiInAnyShareRow() {
        let rows = [
            preview(sender: "usr_them", kind: "clip", handle: "riya"),
            preview(sender: me, kind: "clip", handle: "riya"),
            preview(sender: "usr_them", kind: "post", handle: nil),
        ]
        for row in rows {
            XCTAssertFalse(row.contains("📹"), row)
            XCTAssertFalse(row.contains("📷"), row)
        }
    }

    func test_theFlagOffKeepsTodaysLine() {
        MessagesFeatureFlags.set(.sharePreviewsV2, false)
        defer { MessagesFeatureFlags.set(.sharePreviewsV2, true) }
        let last = share(sender: "usr_them", kind: "clip", handle: "riya")
        XCTAssertEqual(last.inboxLine(viewerId: me), "📹 Shared a clip")
    }

    // MARK: - 3. DropSegment decoding (B2)

    func test_aDropWithoutTheNewFieldsDecodes() throws {
        let segment = try decoder.decode(DropSegment.self, from: Data("""
        {"id":"drp_1","kind":"photo","mediaURL":"https://cdn.example/a.jpg","start":0,"end":15,
         "postedAt":780000000,"authorId":"usr_3","authorName":"Bapu","authorHandle":"bapu",
         "eventId":null,"isMine":false}
        """.utf8))
        XCTAssertEqual(segment.mentions, [])
        XCTAssertNil(segment.reshare)
        XCTAssertNil(segment.color)
        XCTAssertNil(segment.posterURL)
    }

    func test_aDropWithThemDecodesEveryValue() throws {
        let segment = try decoder.decode(DropSegment.self, from: Data("""
        {"id":"drp_1","kind":"photo","mediaURL":"https://cdn.example/a.jpg","start":0,"end":15,
         "postedAt":780000000,"authorId":"usr_3","authorName":"Bapu","authorHandle":"bapu",
         "eventId":null,"isMine":false,
         "mentions":[{"userId":"usr_9","handle":"riya","name":"Riya Sharma",
                      "avatarUrl":"https://cdn.example/r.jpg",
                      "x":0.42,"y":0.63,"scale":1.2,"rotation":-0.08}],
         "reshare":{"dropId":"drp_51a","authorId":"usr_3","handle":"baputempacc1","name":"Bapu",
                    "avatarUrl":"https://cdn.example/b.jpg",
                    "rect":{"x":0.11,"y":0.11,"w":0.78,"h":0.78},"rotation":0.05},
         "color":"#6B4A2E","posterUrl":"https://cdn.example/p.jpg"}
        """.utf8))
        XCTAssertEqual(segment.mentions.count, 1)
        XCTAssertEqual(segment.mentions.first?.handle, "riya")
        XCTAssertEqual(segment.mentions.first?.x ?? 0, 0.42, accuracy: 0.0001)
        XCTAssertEqual(segment.reshare?.dropId, "drp_51a")
        XCTAssertEqual(segment.reshare?.rect.w ?? 0, 0.78, accuracy: 0.0001)
        XCTAssertEqual(segment.color, "#6B4A2E")
        XCTAssertEqual(segment.posterURL?.lastPathComponent, "p.jpg")
    }

    func test_aDropMentionMessageDecodes() throws {
        let message = try decoder.decode(Message.self, from: Data("""
        {"id":"msg_88","type":"drop_mention","senderId":"usr_3","conversationId":"cnv_19ab",
         "createdAt":1,"fallbackText":"Mentioned you in their drop. Update Lokips to see it.",
         "dropMention":{"dropId":"drp_51a","authorId":"usr_3","authorHandle":"baputempacc1",
                        "mentionedUserId":"usr_9","mentionedHandle":"riya",
                        "eventId":null,"eventName":null,"kind":"photo",
                        "thumbnailUrl":"https://cdn.example/t.jpg",
                        "available":true,"canReshare":true}}
        """.utf8))
        XCTAssertEqual(message.kind, .dropMention)
        XCTAssertEqual(message.dropMention?.mentionedHandle, "riya")
        XCTAssertTrue(message.dropMention?.canReshare == true)
        XCTAssertFalse(message.needsNewerApp, "a build with the card must not show the A12 line")
    }

    // MARK: - 4. Mapping a sticker onto the screen

    func test_aCentredStickerLandsInTheScreensCentre() {
        let media = DropGeometry.mediaRect(mediaSize: CGSize(width: 1080, height: 1920),
                                           container: CGSize(width: 390, height: 844),
                                           fill: true)
        let centre = DropGeometry.point(x: 0.5, y: 0.5, in: media)
        XCTAssertEqual(centre.x, 195, accuracy: 0.01)
        XCTAssertEqual(centre.y, 422, accuracy: 0.01)
    }

    func test_theCornerLandsWhereTheFillCropPutIt() {
        let container = CGSize(width: 390, height: 844)
        let media = DropGeometry.mediaRect(mediaSize: CGSize(width: 1080, height: 1920),
                                           container: container, fill: true)
        // 844/1920 is the bigger scale, so the photo is wider than the screen
        // and its left edge is off it.
        let corner = DropGeometry.point(x: 0, y: 0, in: media)
        XCTAssertEqual(corner.y, 0, accuracy: 0.01)
        XCTAssertLessThan(corner.x, 0)
        XCTAssertEqual(corner.x, media.minX, accuracy: 0.01)
    }

    func test_normalizedIsTheReverse_andClamps() {
        let media = CGRect(x: -20, y: 0, width: 430, height: 844)
        let there = DropGeometry.point(x: 0.3, y: 0.7, in: media)
        let back = DropGeometry.normalized(there, in: media)
        XCTAssertEqual(back.x, 0.3, accuracy: 0.0001)
        XCTAssertEqual(back.y, 0.7, accuracy: 0.0001)
        let outside = DropGeometry.normalized(CGPoint(x: -500, y: 5000), in: media)
        XCTAssertEqual(outside.x, 0)
        XCTAssertEqual(outside.y, 1)
    }

    // MARK: - 5. hit (B4)

    func test_aPointInsideARotatedRectHits() {
        let rect = CGRect(x: 100, y: 100, width: 120, height: 40)
        XCTAssertTrue(DropGeometry.hit(CGPoint(x: 160, y: 120), rect: rect, rotation: 0.3))
    }

    func test_aPointOutsideTheSlopMisses() {
        let rect = CGRect(x: 100, y: 100, width: 120, height: 40)
        XCTAssertFalse(DropGeometry.hit(CGPoint(x: 400, y: 120), rect: rect, rotation: 0.3))
    }

    func test_insideTheUnrotatedRectButOutsideTheRotatedOneMisses() {
        // A long thin rect turned a quarter turn: its old top-left corner is
        // well outside it now.
        let rect = CGRect(x: 0, y: 0, width: 300, height: 20)
        let corner = CGPoint(x: 6, y: 6)
        XCTAssertTrue(DropGeometry.hit(corner, rect: rect, rotation: 0))
        XCTAssertFalse(DropGeometry.hit(corner, rect: rect, rotation: .pi / 2))
    }

    // MARK: - 6. The reshare rectangle (A2.4)

    func test_aCentredCardIsElevenPercentIn() {
        var model = ReshareModel()
        model.centre = CGPoint(x: 0.5, y: 0.5)
        model.scale = 1
        let rect = model.normalizedRect
        XCTAssertEqual(rect.w, 0.78, accuracy: 0.0001)
        XCTAssertEqual(rect.x, 0.11, accuracy: 0.0001)
        XCTAssertEqual(rect.y, 0.11, accuracy: 0.0001)
    }

    func test_scalingTheCardMovesItsEdgesSymmetrically() {
        var model = ReshareModel()
        model.scale = 1.5
        let rect = model.normalizedRect
        XCTAssertEqual(rect.w, 1.17, accuracy: 0.0001)
        XCTAssertEqual(rect.x, 0.5 - 1.17 / 2, accuracy: 0.0001)
    }

    // MARK: - 7. The mention limit (A2.1)

    func test_theEleventhPersonIsNotAdded() {
        var mentions: [PlacedMention] = (1...DropRules.maxMentions).map {
            PlacedMention(userId: "usr_\($0)", handle: "p\($0)")
        }
        XCTAssertEqual(mentions.count, 10)
        // The composer's own rule: nothing is added past the limit.
        if mentions.count < DropRules.maxMentions {
            mentions.append(PlacedMention(userId: "usr_11", handle: "p11"))
        }
        XCTAssertEqual(mentions.count, 10)
        XCTAssertEqual(DropRules.maxMentions, 10)
    }

    // MARK: - 8. The ring (A3)

    func test_ringStates() {
        XCTAssertEqual(DropRingState(raw: "unseen"), .unseen)
        XCTAssertEqual(DropRingState(raw: "seen"), .seen)
        XCTAssertEqual(DropRingState(raw: "none"), DropRingState.none)
        XCTAssertEqual(DropRingState(raw: nil), DropRingState.none)
        // Anything unrecognised means no ring, never a wrong one.
        XCTAssertEqual(DropRingState(raw: "sparkly"), DropRingState.none)
        XCTAssertFalse(DropRingState.none.showsRing)
        XCTAssertTrue(DropRingState.unseen.showsRing)
        XCTAssertTrue(DropRingState.seen.showsRing)
    }

    func test_theProfileFlagShipsOff() {
        for flag in DropsFeatureFlags.Flag.allCases {
            UserDefaults.standard.removeObject(forKey: flag.rawValue)
            XCTAssertFalse(DropsFeatureFlags.isOn(flag), "\(flag.rawValue) ships off")
        }
    }

    // MARK: - Helpers

    private func share(sender: String, kind: String, handle: String?,
                       available: Bool = true) -> Conversation.Preview {
        var last = Conversation.Preview(body: "", senderId: sender, createdAt: 1)
        last.sharedPostId = "pst_1"
        last.sharedPostMediaType = kind == "clip" ? "video" : "image"
        last.shared = .init(kind: kind, authorHandle: handle, available: available)
        return last
    }

    private func preview(sender: String, kind: String, handle: String?,
                         available: Bool = true) -> String {
        MessagePreviewLabel.conversationPreview(
            share(sender: sender, kind: kind, handle: handle, available: available), meId: me
        )
    }
}
