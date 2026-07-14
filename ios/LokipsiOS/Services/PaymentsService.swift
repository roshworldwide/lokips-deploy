import Foundation
import SafariServices
import UIKit

// MARK: - Order models (mirror the backend payment envelope)

struct PaymentOrder: Decodable, Sendable {
    let id: String
    let kind: String
    let amountInr: Int
    let currency: String
    let status: String   // created | paid | failed | refunded
}

struct RazorpayHandoff: Decodable, Sendable {
    let keyId: String?
    let orderId: String?
    let amount: Int
    let currency: String
}

/// Returned by the purchase endpoints (`/premium/subscribe`,
/// `/me/job-credits/buy`, `/payments/orders`). In dev (`PAYMENTS_ENABLED=false`)
/// the order comes back already `paid` and `razorpay` is nil.
struct OrderResponse: Decodable, Sendable {
    let order: PaymentOrder
    let razorpay: RazorpayHandoff?
}

enum PaymentOutcome: Sendable { case paid, failed, cancelled, timedOut }

private struct OrderEnvelope: Decodable { let order: PaymentOrder }
private struct CreateOrderBody: Encodable { let kind: String; let ref: [String: String] }

/// Razorpay checkout + order polling — the native mirror of `src/lib/payments.ts`:
///   - dev: the order is already `paid` → resolve immediately, no Safari.
///   - prod: open Razorpay checkout in `SFSafariViewController`, then poll
///     `GET /payments/orders/:id` every 2s until `paid` / `failed` / timeout.
///     The order poll is the source of truth (the server grants entitlements
///     only on a verified webhook).
@MainActor
final class PaymentsService {
    private let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    /// Create an order (`POST /payments/orders`) then settle it. Used for ad
    /// campaigns, which are activated by paying for them.
    func purchase(kind: String, ref: [String: String]) async -> PaymentOutcome {
        do {
            let resp = try await client.request(
                Endpoint(path: "/payments/orders", method: .POST, body: CreateOrderBody(kind: kind, ref: ref)),
                as: OrderResponse.self
            )
            return await settle(resp)
        } catch {
            return .failed
        }
    }

    /// Settle an order already created by a purchase endpoint.
    func settle(_ response: OrderResponse) async -> PaymentOutcome {
        switch response.order.status {
        case "paid": return .paid       // dev auto-settle → skip Safari entirely
        case "failed": return .failed
        default: break
        }
        if let url = Self.checkoutURL(for: response) {
            Self.presentCheckout(url)
        }
        return await pollUntilSettled(orderId: response.order.id)
    }

    private func pollUntilSettled(orderId: String, timeout: TimeInterval = 120) async -> PaymentOutcome {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if let env = try? await client.request(
                Endpoint(path: "/payments/orders/\(orderId)", method: .GET),
                as: OrderEnvelope.self
            ) {
                switch env.order.status {
                case "paid": return .paid
                case "failed": return .failed
                default: break
                }
            }
            try? await Task.sleep(nanoseconds: 2_000_000_000)
        }
        return .timedOut
    }

    // MARK: - Checkout presentation

    /// The Lokips-hosted Razorpay checkout page for this order. In production
    /// this page mounts Razorpay Checkout with the handoff; the order poll above
    /// confirms settlement. (Derived from the API origin; adjust the host here
    /// if the web checkout is served from a different domain.)
    private static func checkoutURL(for response: OrderResponse) -> URL? {
        guard let rp = response.razorpay, let keyId = rp.keyId, let orderId = rp.orderId else { return nil }
        var origin = BuildConfig.apiBaseURL
        origin.deleteLastPathComponent() // drop "v1"
        origin.deleteLastPathComponent() // drop "api"
        var comps = URLComponents(url: origin.appendingPathComponent("checkout"), resolvingAgainstBaseURL: false)
        comps?.queryItems = [
            .init(name: "order_id", value: orderId),
            .init(name: "key_id", value: keyId),
            .init(name: "amount", value: String(rp.amount)),
            .init(name: "currency", value: rp.currency),
        ]
        return comps?.url
    }

    private static func presentCheckout(_ url: URL) {
        guard let scene = UIApplication.shared.connectedScenes
                .compactMap({ $0 as? UIWindowScene })
                .first(where: { $0.activationState == .foregroundActive }),
              let root = scene.keyWindow?.rootViewController else { return }
        var top = root
        while let presented = top.presentedViewController { top = presented }
        top.present(SFSafariViewController(url: url), animated: true)
    }
}
