import Foundation
import StoreKit
import SwiftUI

/// The four auto-renewable subscription products configured in App Store
/// Connect (subscription group "Lokips Premium Plans"). The raw values ARE the
/// App Store Connect product ids — do not rename.
enum LokipsProduct: String, CaseIterable {
    case portfolioMonthly = "com.lokips.portfolio.monthly"
    case portfolioYearly = "com.lokips.portfolio.yearly"
    case bureaucratMonthly = "com.lokips.bureaucrat.monthly"
    case bureaucratYearly = "com.lokips.bureaucrat.yearly"

    var tier: SubscriptionTier {
        switch self {
        case .portfolioMonthly, .portfolioYearly: return .portfolio
        case .bureaucratMonthly, .bureaucratYearly: return .bureaucrat
        }
    }

    /// "monthly" | "yearly" — mirrors the backend's `period`.
    var period: String {
        switch self {
        case .portfolioMonthly, .bureaucratMonthly: return "monthly"
        case .portfolioYearly, .bureaucratYearly: return "yearly"
        }
    }

    /// Product id for a paid tier + billing period. `nil` for `.free` (there
    /// is no free product).
    static func id(for tier: SubscriptionTier, yearly: Bool) -> String? {
        switch tier {
        case .portfolio: return (yearly ? portfolioYearly : portfolioMonthly).rawValue
        case .bureaucrat: return (yearly ? bureaucratYearly : bureaucratMonthly).rawValue
        case .free: return nil
        }
    }
}

/// StoreKit 2 purchase flow for the Premium subscription.
///
/// Responsibilities:
///   - Load + cache the `Product`s so the paywall can show real localized
///     prices (`displayPrice`).
///   - Run purchases: StoreKit purchase → on-device cryptographic verification
///     (`VerificationResult`) → redeem the signed transaction (JWS) with the
///     Lokips backend (`POST /premium/apple`) so the tier exists server-side —
///     surviving reinstalls and applying on web/Android too — → `finish()`.
///   - Restore: `AppStore.sync()` + walk `StoreKit.Transaction.currentEntitlements`.
///   - Listen for out-of-band transactions (renewals, Ask-to-Buy approvals,
///     purchases completed on another device) via `StoreKit.Transaction.updates`.
///
/// The backend call is injectable (`redeem`) so unit tests can run the real
/// StoreKit-testing purchase path without a signed-in API token.
@MainActor
@Observable
final class SubscriptionStore {
    /// Posts the signed transaction (JWS) to the backend. Defaults to
    /// `PremiumService.redeemAppleTransaction`; tests inject a recorder.
    typealias Redeemer = @MainActor (String) async throws -> Void

    enum PurchaseOutcome: Equatable {
        case success(SubscriptionTier)
        /// User backed out of the payment sheet — stay silent.
        case cancelled
        /// Deferred (e.g. Ask to Buy). The transaction arrives later through
        /// `StoreKit.Transaction.updates`.
        case pending
        case failed(String)
    }

    enum RestoreOutcome: Equatable {
        case restored(SubscriptionTier)
        case nothingToRestore
        case failed(String)
    }

    /// Loaded products keyed by product id. Empty until `loadProducts()`
    /// succeeds — the paywall falls back to its hardcoded prices while empty.
    private(set) var products: [String: Product] = [:]
    /// True once a product load has been ATTEMPTED (success or failure), so the
    /// paywall can tell "not fetched yet" apart from "fetched and empty".
    private(set) var didAttemptLoad = false
    private(set) var isPurchasing = false
    private(set) var isRestoring = false

    private let redeem: Redeemer
    private var updatesTask: Task<Void, Never>?

    init(redeem: Redeemer? = nil) {
        self.redeem = redeem ?? { jws in
            _ = try await PremiumService().redeemAppleTransaction(jws)
        }
    }

    // MARK: - Products

    /// Fetch the four subscription products. Cached after the first success;
    /// a failure (offline, products not configured) leaves the cache empty and
    /// the paywall on its fallback prices.
    func loadProducts() async {
        // Re-fetch only while we have nothing; once loaded, keep the cache.
        guard products.isEmpty else { return }
        do {
            let loaded = try await Product.products(for: LokipsProduct.allCases.map(\.rawValue))
            products = Dictionary(uniqueKeysWithValues: loaded.map { ($0.id, $0) })
        } catch {
            // Non-fatal: the paywall shows hardcoded ₹ prices until a retry.
        }
        didAttemptLoad = true
    }

    /// StoreKit returned no products after a real attempt. In production this
    /// means the App Store subscriptions aren't purchasable yet — typically
    /// because they are still in "Missing Metadata" / not approved, or the
    /// Paid Applications Agreement isn't active. The paywall shows a notice
    /// rather than letting a tap fail silently.
    var productsUnavailable: Bool { didAttemptLoad && products.isEmpty }

    /// The loaded product for a paid tier + period, if products have loaded.
    func product(for tier: SubscriptionTier, yearly: Bool) -> Product? {
        LokipsProduct.id(for: tier, yearly: yearly).flatMap { products[$0] }
    }

    // MARK: - Purchase

    /// Full purchase flow for a paid tier. On `.success` the tier is already
    /// redeemed server-side — the call site refreshes `/auth/me` + `/premium/me`.
    func purchase(tier: SubscriptionTier, yearly: Bool) async -> PurchaseOutcome {
        guard let id = LokipsProduct.id(for: tier, yearly: yearly) else {
            return .failed("This plan can't be purchased.")
        }
        await loadProducts()
        guard let product = products[id] else {
            return .failed("Subscription is unavailable right now. Please try again later.")
        }
        guard !isPurchasing else { return .cancelled }
        isPurchasing = true
        defer { isPurchasing = false }

        do {
            let result = try await product.purchase()
            switch result {
            case .success(let verification):
                // StoreKit 2's on-device cryptographic check. `.unverified`
                // means the JWS didn't validate against Apple's certificate
                // chain — treat as failure, never redeem it.
                guard case .verified(let transaction) = verification else {
                    return .failed("Purchase could not be verified. You have not been charged for anything unverified — please try again.")
                }
                // Server-side redemption BEFORE finish() — if redemption
                // fails, the transaction stays unfinished and is retried via
                // `StoreKit.Transaction.updates` on next launch.
                try await redeem(verification.jwsRepresentation)
                await transaction.finish()
                return .success(tier)
            case .userCancelled:
                return .cancelled
            case .pending:
                return .pending
            @unknown default:
                return .failed("Purchase did not complete. Please try again.")
            }
        } catch let error as APIError {
            // Backend redemption failed (409 = subscription already linked to
            // another Lokips account, etc.) — surface the server's message.
            return .failed(error.errorDescription ?? "Couldn't activate your subscription. Please try Restore Purchases.")
        } catch {
            return .failed("Purchase failed. Please try again.")
        }
    }

    // MARK: - Restore

    /// App-Review-required restore: sync with the App Store, then redeem the
    /// newest verified subscription entitlement with the backend.
    func restorePurchases() async -> RestoreOutcome {
        guard !isRestoring else { return .nothingToRestore }
        isRestoring = true
        defer { isRestoring = false }

        do {
            // Forces an App Store sign-in refresh; throws if the user cancels.
            try await AppStore.sync()
        } catch {
            return .failed("Couldn't reach the App Store. Please try again.")
        }

        // `currentEntitlements` only yields active (unexpired, unrevoked)
        // transactions. Pick the newest one for our products.
        var newest: (transaction: StoreKit.Transaction, jws: String)?
        for await result in StoreKit.Transaction.currentEntitlements {
            guard case .verified(let transaction) = result,
                  LokipsProduct(rawValue: transaction.productID) != nil else { continue }
            if newest.map({ transaction.purchaseDate > $0.transaction.purchaseDate }) ?? true {
                newest = (transaction, result.jwsRepresentation)
            }
        }
        guard let newest,
              let product = LokipsProduct(rawValue: newest.transaction.productID) else {
            return .nothingToRestore
        }

        do {
            try await redeem(newest.jws)
            return .restored(product.tier)
        } catch let error as APIError {
            return .failed(error.errorDescription ?? "Couldn't restore your subscription.")
        } catch {
            return .failed("Couldn't restore your subscription.")
        }
    }

    /// Report a plan the user has switched off auto-renew for.
    ///
    /// Turning off auto-renew produces no transaction — it is a renewal-state
    /// change — so `Transaction.updates` never sees it and the only signal is
    /// `SubscriptionInfo.Status`. Without this, subscription_cancelled could
    /// only ever catch refunds, and the spec's churn number would be wrong in
    /// the direction that flatters us.
    ///
    /// `trackOnce` keys on the product id, so a user who cancels and then keeps
    /// opening the app during the paid-through period is counted once.
    func reportCancellationsIfAny() async {
        for product in products.values {
            guard let statuses = try? await product.subscription?.status else { continue }
            for status in statuses {
                guard case .verified(let renewal) = status.renewalInfo else { continue }
                guard !renewal.willAutoRenew,
                      status.state == .subscribed || status.state == .inGracePeriod,
                      let known = LokipsProduct(rawValue: product.id) else { continue }
                await Analytics.shared.trackOnce(
                    .subscriptionCancelled, key: product.id,
                    ["plan": .string(known.tier.rawValue)]
                )
            }
        }
    }

    // MARK: - Transaction updates

    /// Start the app-lifetime `StoreKit.Transaction.updates` listener: renewals,
    /// Ask-to-Buy approvals, purchases finished on another device, and
    /// transactions left unfinished because a redemption failed mid-purchase.
    /// Call once from `LokipsApp`; subsequent calls are no-ops.
    func startTransactionListener() {
        guard updatesTask == nil else { return }
        updatesTask = Task.detached(priority: .background) { [weak self] in
            for await update in StoreKit.Transaction.updates {
                await self?.handle(update: update)
            }
        }
    }

    private func handle(update verification: VerificationResult<StoreKit.Transaction>) async {
        // Unverified payloads are never redeemed or finished — finishing would
        // permanently discard a transaction we couldn't validate.
        guard case .verified(let transaction) = verification else { return }
        if transaction.revocationDate != nil,
           let product = LokipsProduct(rawValue: transaction.productID) {
            // Refunded or removed from Family Sharing — the entitlement is
            // gone, which is a cancellation as far as the spec is concerned.
            await Analytics.shared.trackOnce(
                .subscriptionCancelled, key: transaction.productID,
                ["plan": .string(product.tier.rawValue)]
            )
        }
        guard LokipsProduct(rawValue: transaction.productID) != nil else {
            // Not one of ours (shouldn't happen) — finish so it stops looping.
            await transaction.finish()
            return
        }
        do {
            try await redeem(verification.jwsRepresentation)
            await transaction.finish()
        } catch APIError.conflict {
            // Permanently unredeemable for THIS account (linked to another
            // Lokips account) — finish so it doesn't retry forever.
            await transaction.finish()
        } catch {
            // Transient (offline, signed out): leave unfinished so
            // `StoreKit.Transaction.updates` re-delivers it on the next launch.
        }
    }

    #if DEBUG
    /// Test hook: cancel the listener so test instances don't leak tasks.
    func stopTransactionListener() {
        updatesTask?.cancel()
        updatesTask = nil
    }
    #endif
}

// MARK: - Environment plumbing

private struct SubscriptionStoreKey: EnvironmentKey {
    @MainActor static let defaultValue = SubscriptionStore()
}

extension EnvironmentValues {
    var subscriptionStore: SubscriptionStore {
        get { self[SubscriptionStoreKey.self] }
        set { self[SubscriptionStoreKey.self] = newValue }
    }
}
