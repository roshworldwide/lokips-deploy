import Foundation
import StoreKit
import SwiftUI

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

    var period: String {
        switch self {
        case .portfolioMonthly, .bureaucratMonthly: return "monthly"
        case .portfolioYearly, .bureaucratYearly: return "yearly"
        }
    }

    static func id(for tier: SubscriptionTier, yearly: Bool) -> String? {
        switch tier {
        case .portfolio: return (yearly ? portfolioYearly : portfolioMonthly).rawValue
        case .bureaucrat: return (yearly ? bureaucratYearly : bureaucratMonthly).rawValue
        case .free: return nil
        }
    }
}

@MainActor
@Observable
final class SubscriptionStore {
    typealias Redeemer = @MainActor (String) async throws -> Void

    enum PurchaseOutcome: Equatable {
        case success(SubscriptionTier)
        case cancelled
        case pending
        case failed(String)
    }

    enum RestoreOutcome: Equatable {
        case restored(SubscriptionTier)
        case nothingToRestore
        case failed(String)
    }

    private(set) var products: [String: Product] = [:]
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

    func loadProducts() async {
        guard products.isEmpty else { return }
        do {
            let loaded = try await Product.products(for: LokipsProduct.allCases.map(\.rawValue))
            products = Dictionary(uniqueKeysWithValues: loaded.map { ($0.id, $0) })
        } catch {
        }
        didAttemptLoad = true
    }

    var productsUnavailable: Bool { didAttemptLoad && products.isEmpty }

    func product(for tier: SubscriptionTier, yearly: Bool) -> Product? {
        LokipsProduct.id(for: tier, yearly: yearly).flatMap { products[$0] }
    }

    /// The product's price as a number. Use this, not `product.price`: on
    /// iOS 27.0 StoreKit truncates `price` at the thousands separator
    /// (₹5,499.00 comes back as 5) while `displayPrice` stays right — seen
    /// with local StoreKit configurations; production is unconfirmed. When
    /// the two disagree, trust the value parsed back from `displayPrice`.
    nonisolated static func amount(of product: Product) -> Decimal {
        if let parsed = try? product.priceFormatStyle.parseStrategy.parse(product.displayPrice),
           parsed != product.price {
            return parsed
        }
        return product.price
    }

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
                guard case .verified(let transaction) = verification else {
                    return .failed("Purchase could not be verified. You have not been charged for anything unverified — please try again.")
                }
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
            return .failed(error.errorDescription ?? "Couldn't activate your subscription. Please try Restore Purchases.")
        } catch {
            return .failed("Purchase failed. Please try again.")
        }
    }

    func restorePurchases() async -> RestoreOutcome {
        guard !isRestoring else { return .nothingToRestore }
        isRestoring = true
        defer { isRestoring = false }

        do {
            try await AppStore.sync()
        } catch {
            return .failed("Couldn't reach the App Store. Please try again.")
        }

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

    func startTransactionListener() {
        guard updatesTask == nil else { return }
        updatesTask = Task.detached(priority: .background) { [weak self] in
            for await update in StoreKit.Transaction.updates {
                await self?.handle(update: update)
            }
        }
    }

    private func handle(update verification: VerificationResult<StoreKit.Transaction>) async {
        guard case .verified(let transaction) = verification else { return }
        if transaction.revocationDate != nil,
           let product = LokipsProduct(rawValue: transaction.productID) {
            await Analytics.shared.trackOnce(
                .subscriptionCancelled, key: transaction.productID,
                ["plan": .string(product.tier.rawValue)]
            )
        }
        guard LokipsProduct(rawValue: transaction.productID) != nil else {
            await transaction.finish()
            return
        }
        do {
            try await redeem(verification.jwsRepresentation)
            await transaction.finish()
        } catch APIError.conflict {
            await transaction.finish()
        } catch {
        }
    }

    #if DEBUG
    func stopTransactionListener() {
        updatesTask?.cancel()
        updatesTask = nil
    }
    #endif
}

private struct SubscriptionStoreKey: @preconcurrency EnvironmentKey {
    @MainActor static let defaultValue = SubscriptionStore()
}

extension EnvironmentValues {
    var subscriptionStore: SubscriptionStore {
        get { self[SubscriptionStoreKey.self] }
        set { self[SubscriptionStoreKey.self] = newValue }
    }
}
