import XCTest

/// `DeliveryReceipt` is compiled into this target from
/// `LokipsNotificationService/` — the extension's only logic worth testing.
final class DeliveryReceiptTests: XCTestCase {
    private let base = URL(string: "https://api.lokips.com/api/v1")!

    func test_aMessagePush_buildsTheReceiptURL() throws {
        let userInfo: [AnyHashable: Any] = [
            "type": "message",
            "conversationId": "cnv_abc",
            "deliveryReceipt": ["u": "usr_1", "exp": NSNumber(value: 1_793_000_000_000 as Int64), "sig": "a+b/c="],
        ]
        let url = try XCTUnwrap(DeliveryReceipt.url(from: userInfo, base: base))
        let parts = try XCTUnwrap(URLComponents(url: url, resolvingAgainstBaseURL: false))
        XCTAssertEqual(parts.path, "/api/v1/conversations/cnv_abc/delivered")
        let query = Dictionary(uniqueKeysWithValues: (parts.queryItems ?? []).map { ($0.name, $0.value ?? "") })
        XCTAssertEqual(query["u"], "usr_1")
        XCTAssertEqual(query["exp"], "1793000000000")
        // The signature survives the query string intact.
        XCTAssertEqual(query["sig"], "a+b/c=")
    }

    func test_expiryAsAString_isAccepted() {
        let userInfo: [AnyHashable: Any] = [
            "conversationId": "cnv_abc",
            "deliveryReceipt": ["u": "usr_1", "exp": "1793000000000", "sig": "s"],
        ]
        XCTAssertNotNil(DeliveryReceipt.url(from: userInfo, base: base))
    }

    func test_otherPushes_andOlderServers_postNothing() {
        // A like push: no conversation, no receipt.
        XCTAssertNil(DeliveryReceipt.url(from: ["type": "like", "postId": "pst_1"], base: base))
        // A message push from a server that doesn't sign receipts yet.
        XCTAssertNil(DeliveryReceipt.url(from: ["type": "message", "conversationId": "cnv_abc"], base: base))
        // Malformed receipts.
        let broken: [[String: Any]] = [
            ["u": "", "exp": 1, "sig": "s"],
            ["u": "usr_1", "exp": "soon", "sig": "s"],
            ["u": "usr_1", "exp": 1, "sig": ""],
            ["u": "usr_1", "sig": "s"],
        ]
        for receipt in broken {
            XCTAssertNil(DeliveryReceipt.url(from: ["conversationId": "cnv_abc", "deliveryReceipt": receipt], base: base))
        }
    }
}
