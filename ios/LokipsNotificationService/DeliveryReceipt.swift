import Foundation

/// The delivery receipt a message push carries (`backend/src/lib/messageDelivery.ts`):
/// `conversationId` at the top of the payload and `deliveryReceipt: { u, exp, sig }`
/// beside it. Posting it marks the message delivered for its sender — the
/// second tick — as the push reaches the phone, app open or not.
///
/// Compiled into the Notification Service Extension and into the unit tests.
enum DeliveryReceipt {
    /// `POST {base}/conversations/{id}/delivered?u=…&exp=…&sig=…`, or nil when
    /// the push isn't a message push, or comes from a server that doesn't sign
    /// receipts yet.
    static func url(from userInfo: [AnyHashable: Any], base: URL) -> URL? {
        guard let conversationId = userInfo["conversationId"] as? String, !conversationId.isEmpty,
              let receipt = userInfo["deliveryReceipt"] as? [String: Any],
              let user = receipt["u"] as? String, !user.isEmpty,
              let sig = receipt["sig"] as? String, !sig.isEmpty,
              let exp = expiry(receipt["exp"])
        else { return nil }
        var components = URLComponents(
            url: base.appendingPathComponent("conversations").appendingPathComponent(conversationId)
                .appendingPathComponent("delivered"),
            resolvingAgainstBaseURL: false
        )
        components?.queryItems = [
            URLQueryItem(name: "u", value: user),
            URLQueryItem(name: "exp", value: exp),
            URLQueryItem(name: "sig", value: sig),
        ]
        return components?.url
    }

    /// Milliseconds since 1970, as JSON sent it: a number, or a string.
    private static func expiry(_ value: Any?) -> String? {
        if let n = value as? NSNumber { return String(n.int64Value) }
        if let s = value as? String, Int64(s) != nil { return s }
        return nil
    }
}
