import XCTest
import StoreKit
import StoreKitTest
@testable import LokipsiOS

@MainActor
final class SubscriptionStoreTests: XCTestCase {

    private var session: SKTestSession!
    private var redeemedJWS: [String] = []

    override func setUp() async throws {
        try await super.setUp()
        let url = try XCTUnwrap(
            Bundle(for: SubscriptionStoreTests.self)
                .url(forResource: "Lokips", withExtension: "storekit"),
            "Lokips.storekit missing from the test bundle — check project.yml resources"
        )
        session = try SKTestSession(contentsOf: url)
        session.disableDialogs = true
        session.clearTransactions()
        redeemedJWS = []
    }

    private func skipIfStoreKitTestingIsBroken() async throws {
        do {
            _ = try await session.buyProduct(identifier: LokipsProduct.portfolioMonthly.rawValue)
            session.clearTransactions()
        } catch {
            let description = String(describing: error)
            if description.localizedCaseInsensitiveContains("notEntitled") {
                throw XCTSkip("""
                StoreKit Testing denied by storekitd (\(description)) — known \
                iOS 26.4/26.5 simulator regression when tests run via the \
                xcodebuild CLI ("app is not installed for development"). Run \
                on an unaffected runtime to exercise these tests.
                """)
            }
            throw error
        }
    }

    /// On a never-used iOS 27 simulator (which every CI runner is), the first
    /// Product.purchase() raises the system "Sign in to Apple Account" prompt
    /// despite disableDialogs, and a unit test can't answer it: the purchase
    /// never returns. Once a simulator has been through it, purchases complete
    /// normally, so skip only when the purchase is stuck.
    private func purchaseOrSkip(_ store: SubscriptionStore) async throws -> SubscriptionStore.PurchaseOutcome {
        @MainActor final class Box { var outcome: SubscriptionStore.PurchaseOutcome? }
        let box = Box()
        let returned = expectation(description: "purchase returned")
        Task { @MainActor in
            box.outcome = await store.purchase(tier: .portfolio, yearly: false)
            returned.fulfill()
        }
        let wait = await XCTWaiter().fulfillment(of: [returned], timeout: 30)
        guard wait == .completed, let outcome = box.outcome else {
            throw XCTSkip("""
            Product.purchase() did not return in 30s: StoreKit is showing the \
            'Sign in to Apple Account' prompt a fresh iOS 27 simulator raises on \
            its first purchase. Run once on a used simulator to exercise this test.
            """)
        }
        return outcome
    }

    override func tearDown() async throws {
        session?.clearTransactions()
        session = nil
        try await super.tearDown()
    }

    private func makeStore() -> SubscriptionStore {
        SubscriptionStore(redeem: { [weak self] jws in
            self?.redeemedJWS.append(jws)
        })
    }

    func test_productIds_matchAppStoreConnectContract() {
        XCTAssertEqual(LokipsProduct.portfolioMonthly.rawValue, "com.lokips.portfolio.monthly")
        XCTAssertEqual(LokipsProduct.portfolioYearly.rawValue, "com.lokips.portfolio.yearly")
        XCTAssertEqual(LokipsProduct.bureaucratMonthly.rawValue, "com.lokips.bureaucrat.monthly")
        XCTAssertEqual(LokipsProduct.bureaucratYearly.rawValue, "com.lokips.bureaucrat.yearly")

        XCTAssertEqual(LokipsProduct.id(for: .portfolio, yearly: false), "com.lokips.portfolio.monthly")
        XCTAssertEqual(LokipsProduct.id(for: .portfolio, yearly: true), "com.lokips.portfolio.yearly")
        XCTAssertEqual(LokipsProduct.id(for: .bureaucrat, yearly: false), "com.lokips.bureaucrat.monthly")
        XCTAssertEqual(LokipsProduct.id(for: .bureaucrat, yearly: true), "com.lokips.bureaucrat.yearly")
        XCTAssertNil(LokipsProduct.id(for: .free, yearly: false), "free has no product")

        XCTAssertEqual(LokipsProduct.portfolioYearly.tier, .portfolio)
        XCTAssertEqual(LokipsProduct.bureaucratMonthly.tier, .bureaucrat)
        XCTAssertEqual(LokipsProduct.portfolioMonthly.period, "monthly")
        XCTAssertEqual(LokipsProduct.bureaucratYearly.period, "yearly")
    }

    func test_loadProducts_returnsAllFourSubscriptionsWithConfiguredPrices() async throws {
        try await skipIfStoreKitTestingIsBroken()
        let store = makeStore()
        await store.loadProducts()

        XCTAssertEqual(store.products.count, 4, "all four subscription products should load")

        let expected: [(SubscriptionTier, Bool, Decimal)] = [
            (.portfolio, false, 499),
            (.portfolio, true, 5499),
            (.bureaucrat, false, 999),
            (.bureaucrat, true, 10999),
        ]
        for (tier, yearly, price) in expected {
            let product = try XCTUnwrap(store.product(for: tier, yearly: yearly),
                                        "\(tier) yearly=\(yearly) missing")
            // amount(of:), not product.price: iOS 27.0 StoreKit truncates
            // `price` at the thousands separator (5499 -> 5).
            XCTAssertEqual(SubscriptionStore.amount(of: product), price)
            XCTAssertFalse(product.displayPrice.isEmpty)
            let period = try XCTUnwrap(product.subscription?.subscriptionPeriod,
                                       "\(product.id) must be auto-renewable")
            XCTAssertEqual(period.unit, yearly ? .year : .month)
            XCTAssertEqual(period.value, 1)
        }
    }

    func test_purchasePortfolioMonthly_redeemsJWSAndLandsInCurrentEntitlements() async throws {
        try await skipIfStoreKitTestingIsBroken()
        let store = makeStore()
        await store.loadProducts()

        let outcome = try await purchaseOrSkip(store)
        guard case .success(let tier) = outcome else {
            XCTFail("expected .success, got \(outcome)")
            return
        }
        XCTAssertEqual(tier, .portfolio)

        XCTAssertEqual(redeemedJWS.count, 1)
        let jws = try XCTUnwrap(redeemedJWS.first)
        XCTAssertEqual(jws.split(separator: ".").count, 3, "not a JWS: \(jws.prefix(40))…")

        var entitledProductIds: Set<String> = []
        for await result in Transaction.currentEntitlements {
            guard case .verified(let transaction) = result else {
                XCTFail("entitlement failed StoreKit verification")
                continue
            }
            entitledProductIds.insert(transaction.productID)
        }
        XCTAssertTrue(entitledProductIds.contains(LokipsProduct.portfolioMonthly.rawValue),
                      "purchased product missing from currentEntitlements: \(entitledProductIds)")
    }
}
