import SwiftUI
import XCTest
@testable import LokipsiOS

/// Part E of `Lokips_Message_Actions_Reactions_iOS.md`: the overlay's
/// layout, the reaction arithmetic, what the pill shows, decoding, and the
/// menu's rows.
final class MessageActionsTests: XCTestCase {

    private let decoder = JSONDecoder()
    private let bar = CGSize(width: 256, height: 52)
    private let menu = CGSize(width: 240, height: 192)

    /// iPhone SE, and a tall modern phone.
    private let small = CGRect(x: 0, y: 0, width: 375, height: 667)
    private let large = CGRect(x: 0, y: 0, width: 430, height: 932)
    private let safe = EdgeInsets(top: 47, leading: 0, bottom: 34, trailing: 0)
    private let flat = EdgeInsets(top: 20, leading: 0, bottom: 0, trailing: 0)

    // MARK: - 1. layoutActions (A3)

    func test_aBubbleInTheMiddleKeepsItsPlaceWithEightEachSide() {
        let bubble = CGRect(x: 200, y: 400, width: 180, height: 44)
        let out = layoutActions(bubble: bubble, isMine: true, barSize: bar, menuSize: menu,
                                container: large, safe: safe)
        XCTAssertEqual(out.bubble.minY, bubble.minY, accuracy: 0.01, "the message does not move")
        XCTAssertEqual(bubble.minY - out.bar.maxY, 8, accuracy: 0.01)
        XCTAssertEqual(out.menu.minY - out.bubble.maxY, 8, accuracy: 0.01)
        XCTAssertFalse(out.bubbleClipped)
    }

    func test_ownMessagesAlignTrailing_othersLeading() {
        let bubble = CGRect(x: 200, y: 400, width: 180, height: 44)
        let mine = layoutActions(bubble: bubble, isMine: true, barSize: bar, menuSize: menu,
                                 container: large, safe: safe)
        XCTAssertEqual(mine.menu.maxX, bubble.maxX, accuracy: 0.01)
        XCTAssertEqual(mine.bar.maxX, bubble.maxX, accuracy: 0.01)

        let theirs = layoutActions(bubble: CGRect(x: 40, y: 400, width: 180, height: 44),
                                   isMine: false, barSize: bar, menuSize: menu,
                                   container: large, safe: safe)
        XCTAssertEqual(theirs.menu.minX, 40, accuracy: 0.01)
        XCTAssertEqual(theirs.bar.minX, 40, accuracy: 0.01)
    }

    func test_aBubbleNearTheTopShiftsTheStackDown() {
        let bubble = CGRect(x: 40, y: 60, width: 180, height: 44)
        let out = layoutActions(bubble: bubble, isMine: false, barSize: bar, menuSize: menu,
                                container: large, safe: safe)
        XCTAssertGreaterThan(out.bubble.minY, bubble.minY, "the stack moved down to fit")
        XCTAssertGreaterThanOrEqual(out.bar.minY, safe.top + 12 - 0.01)
    }

    func test_aBubbleNearTheBottomShiftsTheStackUp() {
        let bubble = CGRect(x: 200, y: 860, width: 180, height: 44)
        let out = layoutActions(bubble: bubble, isMine: true, barSize: bar, menuSize: menu,
                                container: large, safe: safe)
        XCTAssertLessThan(out.bubble.minY, bubble.minY, "the stack moved up to fit")
        XCTAssertLessThanOrEqual(out.menu.maxY, large.maxY - safe.bottom - 12 + 0.01)
    }

    func test_aBubbleTallerThanTheRoomIsCut() {
        let bubble = CGRect(x: 40, y: 100, width: 280, height: 900)
        let out = layoutActions(bubble: bubble, isMine: false, barSize: bar, menuSize: menu,
                                container: large, safe: safe)
        XCTAssertTrue(out.bubbleClipped)
        XCTAssertLessThan(out.bubble.height, bubble.height)
        XCTAssertGreaterThanOrEqual(out.bar.minY, safe.top + 12 - 0.01)
        XCTAssertLessThanOrEqual(out.menu.maxY, large.maxY - safe.bottom - 12 + 0.01)
    }

    func test_nothingLeavesTheSafeAreaOnEitherScreen() {
        for container in [small, large] {
            for safeArea in [safe, flat] {
                for y in stride(from: 0.0, through: container.height, by: 40) {
                    for isMine in [true, false] {
                        let bubble = CGRect(x: isMine ? container.width - 220 : 40,
                                            y: y, width: 180, height: 60)
                        let out = layoutActions(bubble: bubble, isMine: isMine,
                                                barSize: bar, menuSize: menu,
                                                container: container, safe: safeArea)
                        let top = container.minY + safeArea.top + 12
                        let bottom = container.maxY - safeArea.bottom - 12
                        XCTAssertGreaterThanOrEqual(out.bar.minY, top - 0.01, "\(container) \(y)")
                        XCTAssertLessThanOrEqual(out.menu.maxY, bottom + 0.01, "\(container) \(y)")
                        XCTAssertGreaterThanOrEqual(out.menu.minX, container.minX + 12 - 0.01)
                        XCTAssertLessThanOrEqual(out.menu.maxX, container.maxX - 12 + 0.01)
                    }
                }
            }
        }
    }

    func test_withoutABarTheGapGoesTooAndTheMessageStaysPut() {
        let bubble = CGRect(x: 40, y: 400, width: 180, height: 44)
        let out = layoutActions(bubble: bubble, isMine: false, barSize: .zero, menuSize: menu,
                                container: large, safe: safe)
        XCTAssertEqual(out.bubble.minY, bubble.minY, accuracy: 0.01)
        XCTAssertEqual(out.bar.height, 0)
    }

    // MARK: - 2. Reaction logic (A4)

    private let thumbs = QuickReactions.all[0].emoji
    private let heart = QuickReactions.all[1].emoji

    func test_noneToThumbsAddsIt() {
        let out = [MessageReaction]().togglingMine(thumbs)
        XCTAssertEqual(out.count, 1)
        XCTAssertEqual(out.first?.count, 1)
        XCTAssertTrue(out.first?.mine == true)
    }

    func test_thumbsToHeartReplacesIt() {
        let before = [MessageReaction(emoji: thumbs, count: 1, mine: true)]
        let out = before.togglingMine(heart)
        XCTAssertEqual(out.count, 1, "the thumbs tally is gone, not left at zero")
        XCTAssertTrue(QuickReactions.sameEmoji(out[0].emoji, heart))
        XCTAssertTrue(out[0].mine)
    }

    func test_heartToHeartRemovesIt() {
        let before = [MessageReaction(emoji: heart, count: 1, mine: true)]
        XCTAssertTrue(before.togglingMine(heart).isEmpty)
    }

    func test_theOtherPersonsReactionIsNeverTouched() {
        // They have the thumbs; I add one, change it, then take it away.
        let theirs = MessageReaction(emoji: thumbs, count: 1, mine: false)
        let added = [theirs].togglingMine(heart)
        XCTAssertEqual(added.first { QuickReactions.sameEmoji($0.emoji, thumbs) }?.count, 1)
        XCTAssertFalse(added.first { QuickReactions.sameEmoji($0.emoji, thumbs) }?.mine ?? true)

        let changed = added.togglingMine(thumbs)
        let both = changed.first { QuickReactions.sameEmoji($0.emoji, thumbs) }
        XCTAssertEqual(both?.count, 2, "mine joins theirs")
        XCTAssertTrue(both?.mine == true)

        let removed = changed.togglingMine(thumbs)
        XCTAssertEqual(removed.first { QuickReactions.sameEmoji($0.emoji, thumbs) }?.count, 1)
        XCTAssertFalse(removed.first { QuickReactions.sameEmoji($0.emoji, thumbs) }?.mine ?? true)
    }

    // MARK: - 3. What the pill shows (A4)

    func test_onePillEmojiAndNoCount() {
        let one = [MessageReaction(emoji: thumbs, count: 1, mine: true)]
        XCTAssertEqual(one.totalCount, 1)
        XCTAssertEqual(one.pillOrder.count, 1)
    }

    func test_twoDifferentShowBothAndTheTotal() {
        let two = [MessageReaction(emoji: thumbs, count: 1, mine: true),
                   MessageReaction(emoji: heart, count: 1, mine: false)]
        XCTAssertEqual(two.totalCount, 2)
        XCTAssertEqual(two.pillOrder.prefix(3).count, 2)
    }

    func test_fourDifferentShowThreeEmojisAndTheTotal() {
        let four = QuickReactions.all.prefix(4).map {
            MessageReaction(emoji: $0.emoji, count: 1, mine: false)
        }
        XCTAssertEqual(four.totalCount, 4)
        XCTAssertEqual(Array(four.pillOrder.prefix(3)).count, 3)
    }

    func test_theMostUsedComesFirst() {
        let mixed = [MessageReaction(emoji: thumbs, count: 1, mine: false),
                     MessageReaction(emoji: heart, count: 5, mine: false)]
        XCTAssertTrue(QuickReactions.sameEmoji(mixed.pillOrder.first!.emoji, heart))
    }

    // MARK: - 4. Decoding (B1)

    func test_aMessageWithoutReactionsDecodesToEmpty() throws {
        let message = try decoder.decode(Message.self, from: Data("""
        {"id":"m","conversationId":"c","senderId":"u","createdAt":1,"body":"hi"}
        """.utf8))
        XCTAssertEqual(message.reactions, [])
    }

    func test_reactionsDecode() throws {
        let message = try decoder.decode(Message.self, from: Data("""
        {"id":"m","conversationId":"c","senderId":"u","createdAt":1,"body":"hi",
         "reactions":[{"emoji":"\u{1F44D}","count":1,"mine":true},
                      {"emoji":"\u{2764}\u{FE0F}","count":1,"mine":false}]}
        """.utf8))
        XCTAssertEqual(message.reactions.count, 2)
        XCTAssertTrue(message.reactions.first?.mine == true)
        XCTAssertEqual(message.reactions.totalCount, 2)
    }

    func test_theHeartMatchesWithAndWithoutTheVariationSelector() {
        XCTAssertTrue(QuickReactions.sameEmoji("\u{2764}", "\u{2764}\u{FE0F}"))
        XCTAssertEqual(QuickReactions.slot(of: "\u{2764}"), 2)
        XCTAssertEqual(QuickReactions.slot(of: "\u{2764}\u{FE0F}"), 2)
        XCTAssertEqual(QuickReactions.name(for: "\u{2764}"), "red heart")
        XCTAssertNil(QuickReactions.slot(of: "\u{1F680}"), "a rocket is not one of the five")
    }

    func test_theFiveAreWhatsAppsFiveInOrder() {
        XCTAssertEqual(QuickReactions.all.map(\.emoji),
                       ["\u{1F44D}", "\u{2764}\u{FE0F}", "\u{1F602}", "\u{1F62E}", "\u{1F622}"])
        XCTAssertEqual(QuickReactions.all.map(\.name),
                       ["thumbs up", "red heart", "face with tears of joy",
                        "face with open mouth", "crying face"])
    }

    // MARK: - 5. Flags (D2)

    func test_bothActionFlagsShipOff() {
        for flag in [MessagesFeatureFlags.Flag.actionsV2, .reactions] {
            UserDefaults.standard.removeObject(forKey: flag.rawValue)
            XCTAssertFalse(MessagesFeatureFlags.isOn(flag), "\(flag.rawValue) ships off")
        }
    }
}
