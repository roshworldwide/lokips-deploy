import XCTest
import StoreKit
import StoreKitTest
@testable import LokipsiOS

/// SubscriptionStore against a LOCAL StoreKit test session (`SKTestSession`
/// over the bundled `Lokips.storekit` configuration) — no App Store Connect,
/// no network, no signed-in API token. The backend redemption is injected as
/// a recorder closure so the REAL purchase path (StoreKit purchase →
/// on-device verification → redeem JWS → finish) runs end to end.
///
/// KNOWN APPLE REGRESSION (verified 2026-08): on the iOS 26.4/26.5 simulator
/// runtimes, storekitd denies SKTestSession's test-control requests when the
/// tests are driven by `xcodebuild` from the CLI — the log shows
/// "<bundle id> is not installed for development" / "not entitled for
/// OctaneSaveConfigurationRequest" and every StoreKit-testing call fails with
/// `notEntitled`, so products resolve against the (empty) sandbox instead of
/// the local configuration. `setUp` probes for exactly that denial and skips
/// the StoreKit-backed tests with a loud message; on unaffected runtimes the
/// probe succeeds and the tests run in full. Pure-logic tests always run.
@MainActor
final class SubscriptionStoreTests: XCTestCase {

    private var session: SKTestSession!
    /// JWS strings the store handed to the injected `redeem` closure.
    private var redeemedJWS: [String] = []

    override func setUp() async throws {
        try await super.setUp()
        // Load the configuration straight from the test bundle rather than
        // relying on the scheme's StoreKit-configuration wiring — unit tests
        // must stay deterministic however they're invoked.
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

    /// Probes storekitd with a session-driven purchase (cleared right after).
    /// A working StoreKit test environment fulfills it; the iOS 26.4/26.5 +
    /// CLI regression rejects it with `notEntitled`, which becomes an XCTSkip
    /// so the suite stays green and deterministic. Any OTHER error (e.g. a
    /// broken .storekit file) is rethrown and fails the test — only the known
    /// environment denial skips. Called by the StoreKit-backed tests; the
    /// pure-logic tests always run.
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

    // MARK: - Product ids (the App Store Connect contract)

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

    // MARK: - Test 1: product loading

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
            XCTAssertEqual(product.price, price)
            XCTAssertFalse(product.displayPrice.isEmpty)
            let period = try XCTUnwrap(product.subscription?.subscriptionPeriod,
                                       "\(product.id) must be auto-renewable")
            XCTAssertEqual(period.unit, yearly ? .year : .month)
            XCTAssertEqual(period.value, 1)
        }
    }

    // MARK: - Test 2: purchase → verified entitlement + backend redemption

    func test_purchasePortfolioMonthly_redeemsJWSAndLandsInCurrentEntitlements() async throws {
        try await skipIfStoreKitTestingIsBroken()
        let store = makeStore()
        await store.loadProducts()

        let outcome = await store.purchase(tier: .portfolio, yearly: false)
        guard case .success(let tier) = outcome else {
            XCTFail("expected .success, got \(outcome)")
            return
        }
        XCTAssertEqual(tier, .portfolio)

        // The injected backend call received exactly one signed transaction,
        // and it is JWS-shaped (three dot-separated base64 segments).
        XCTAssertEqual(redeemedJWS.count, 1)
        let jws = try XCTUnwrap(redeemedJWS.first)
        XCTAssertEqual(jws.split(separator: ".").count, 3, "not a JWS: \(jws.prefix(40))…")

        // A VERIFIED transaction for the purchased product is now an active
        // entitlement.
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
