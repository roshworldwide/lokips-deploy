import XCTest
@testable import LokipsiOS

/// Part E1 and E2 of `Lokips_Settings_iOS.md`.
final class SettingsSchemaTests: XCTestCase {

    private var schema: SettingsSchema { SettingsSchema.bundled }

    // MARK: E1 — the bundled file

    func test_schemaIsBundledAndDecodes() {
        XCTAssertNotNil(SettingsSchema.bundledURL(),
                        "lokips-settings-schema.json must ship in the app target")
        XCTAssertFalse(schema.pages.isEmpty)
        XCTAssertGreaterThan(schema.version, 0)
    }

    func test_everyPageLinkPointsAtAPageThatExists() {
        let ids = Set(schema.pages.map(\.id))
        for row in schema.allRows {
            guard let to = row.to, to.hasPrefix("page:") else { continue }
            let target = String(to.dropFirst(5))
            XCTAssertTrue(ids.contains(target), "\(row.id) links to a missing page \(target)")
        }
    }

    func test_everyChoiceDefaultIsOneOfItsOptions() {
        for row in schema.allRows where row.type == .choice {
            guard let fallback = row.defaultValue?.string else {
                XCTFail("\(row.id) has no default")
                continue
            }
            let values = (row.options ?? []).map(\.value)
            XCTAssertTrue(values.contains(fallback), "\(row.id) defaults to \(fallback), not in \(values)")
        }
    }

    func test_everyRowIdIsUnique() {
        var seen: Set<String> = []
        for row in schema.allRows {
            XCTAssertTrue(seen.insert(row.id).inserted, "two rows share the id \(row.id)")
        }
    }

    /// A9: every icon the schema names has a mapping.
    func test_everyIconNameIsMapped() {
        for row in schema.allRows {
            guard let icon = row.icon else { continue }
            XCTAssertNotNil(schema.icons[icon], "no icon mapping for \(icon)")
        }
    }

    /// A5: a row with a key also needs that key supported, which the schema
    /// expresses by listing the key in `requires`.
    func test_keyedAccountRowsRequireTheirKey() {
        for row in schema.allRows {
            guard let key = row.key, !row.isDevice else { continue }
            XCTAssertTrue(row.requires.contains(key),
                          "\(row.id) must require \(key), otherwise it could show while unenforced")
        }
    }

    /// Device rows must need nothing from the server, or they'd never show
    /// before the backend lands (E2).
    func test_deviceRowsRequireNothing() {
        for row in schema.allRows where row.isDevice {
            XCTAssertTrue(row.requires.isEmpty, "\(row.id) is a device row but requires \(row.requires)")
        }
    }
}

/// E2 — visibility.
@MainActor
final class SettingsVisibilityTests: XCTestCase {

    private func store(supported: [String] = [], values: [String: JSONValue] = [:]) -> SettingsStore {
        let store = SettingsStore(api: SettingsAPI(), accountId: "")
        store.seedForTest(values: values, supported: supported)
        return store
    }

    func test_withNothingSupportedOnlyDeviceAndAlwaysAvailableRowsShow() {
        let store = store()
        let shown = store.schema.allRows.filter(store.isVisible)
        for row in shown where !row.isDevice {
            XCTAssertTrue(row.requires.isEmpty,
                          "\(row.id) shows with nothing supported but requires \(row.requires)")
        }
        // The rows that must survive: today's flows and the documents.
        let ids = Set(shown.map(\.id))
        for expected in ["display.theme", "media.autoplay"] {
            XCTAssertTrue(ids.contains(expected), "\(expected) should show with nothing supported")
        }
    }

    func test_sessionsRowAppearsWhenTheServerSupportsIt() {
        guard let row = store().schema.allRows.first(where: { $0.to == "screen:sessions" }) else {
            return XCTFail("no sessions row")
        }
        XCTAssertFalse(store().isVisible(row))
        XCTAssertTrue(store(supported: ["sessions"]).isVisible(row))
    }

    /// A5.2: the info row shows only until `email_change` exists, and the
    /// link row only once it does. Never both, never neither.
    func test_exactlyOneEmailRowShowsEitherWay() {
        let emailRows = store().schema.allRows.filter {
            $0.value == "me.email" && ($0.type == .info || $0.to == "screen:change_email")
        }
        XCTAssertEqual(emailRows.count, 2)

        let before = store()
        XCTAssertEqual(emailRows.filter(before.isVisible).count, 1)
        let after = store(supported: ["email_change"])
        XCTAssertEqual(emailRows.filter(after.isVisible).count, 1)
        XCTAssertNotEqual(emailRows.filter(before.isVisible).first?.id,
                          emailRows.filter(after.isVisible).first?.id)
    }

    func test_aPageWithNoShownRowsIsHidden() {
        let store = store()
        for page in store.schema.pages where page.groups.allSatisfy({ store.visibleRows($0).isEmpty }) {
            XCTAssertFalse(store.isVisible(page), "\(page.id) has nothing to show but is visible")
        }
    }

    func test_aLinkToAnEmptyPageIsHidden() {
        let store = store()
        for row in store.schema.allRows {
            guard let to = row.to, to.hasPrefix("page:"),
                  let page = store.schema.page(String(to.dropFirst(5))),
                  !store.isVisible(page) else { continue }
            XCTAssertFalse(store.isVisible(row), "\(row.id) links to an empty page but shows")
        }
    }

    func test_noWebOnlyRowShowsOnIOS() {
        let store = store(supported: Array(allCapabilities))
        for row in store.schema.allRows where !row.platforms.contains("ios") {
            XCTAssertFalse(store.isVisible(row), "\(row.id) is not an iOS row but shows")
        }
    }

    // MARK: E7 — rules

    func test_searchEnginesIsOffAndDisabledWithAPrivateAccount() {
        guard let row = store().schema.row(id: "privacy.search_engines") else {
            return XCTFail("no search engines row")
        }
        let open = store(supported: ["privacy.search_engines", "privacy.private_account"],
                         values: ["privacy.private_account": .bool(false),
                                  "privacy.search_engines": .bool(true)])
        XCTAssertFalse(open.isDisabled(row))
        XCTAssertTrue(open.bool("privacy.search_engines"))

        let shut = store(supported: ["privacy.search_engines", "privacy.private_account"],
                         values: ["privacy.private_account": .bool(true),
                                  "privacy.search_engines": .bool(true)])
        XCTAssertTrue(shut.isDisabled(row), "a private account disables the row")
        // The saved value is untouched, so turning private off brings it back.
        XCTAssertTrue(shut.bool("privacy.search_engines"))
    }

    func test_everyoneIsNotOfferedForDropsOnAPrivateAccount() {
        guard let row = store().schema.row(id: "drops.audience") else {
            return XCTFail("no drops audience row")
        }
        let open = store(supported: ["drops.audience"], values: ["privacy.private_account": .bool(false)])
        XCTAssertTrue(open.options(row).contains { $0.value == "everyone" })

        let shut = store(supported: ["drops.audience"],
                         values: ["privacy.private_account": .bool(true),
                                  "drops.audience": .string("everyone")])
        XCTAssertFalse(shut.options(row).contains { $0.value == "everyone" })
        // A5.4: it reads as Followers instead of as nothing.
        XCTAssertEqual(shut.currentOption(row)?.value, "followers")
    }

    // MARK: A value the schema doesn't know about

    /// A value the schema has no option for must not be drawn as a
    /// different option — least of all the default. On a privacy row that
    /// would state the opposite of what the server enforces.
    func test_aChoiceValueTheSchemaLacksIsNotReportedAsSomethingElse() {
        let store = store(supported: ["messages.who"], values: ["messages.who": .string("mutuals")])
        guard let row = store.schema.row(id: "messages.who") else { return XCTFail("no row") }
        XCTAssertNil(store.currentOption(row),
                     "the row read as \(store.currentOption(row)?.label ?? "nil") for a value it doesn't offer")
        XCTAssertTrue(store.valueIsUnknownToSchema(row))
    }

    /// And the four the server actually enforces all read correctly —
    /// `followers` above all, which is the one that was at risk.
    func test_everyValueTheServerEnforcesForMessagesWhoHasAnOption() {
        guard let row = SettingsSchema.bundled.row(id: "messages.who") else { return XCTFail("no row") }
        let offered = Set((row.options ?? []).map(\.value))
        // `backend/src/routes/settings.routes.ts`, KEYS['messages.who'].
        for value in ["everyone", "following", "followers", "no_one"] {
            XCTAssertTrue(offered.contains(value), "the schema has no option for \(value)")
        }
        let store = store(supported: ["messages.who"], values: ["messages.who": .string("followers")])
        XCTAssertEqual(store.currentOption(row)?.value, "followers")
        XCTAssertFalse(store.valueIsUnknownToSchema(row))
    }

    /// Case 2 still works: a value the schema has but a rule is hiding
    /// falls back as A5.4 says.
    func test_aHiddenOptionStillFallsBack() {
        let store = store(supported: ["drops.audience"],
                          values: ["privacy.private_account": .bool(true),
                                   "drops.audience": .string("everyone")])
        guard let row = store.schema.row(id: "drops.audience") else { return XCTFail("no row") }
        XCTAssertEqual(store.currentOption(row)?.value, "followers")
        XCTAssertFalse(store.valueIsUnknownToSchema(row))
    }

    /// And no value at all still reads as the default.
    func test_noValueReadsAsTheDefault() {
        let store = store(supported: ["messages.who"])
        guard let row = store.schema.row(id: "messages.who") else { return XCTFail("no row") }
        XCTAssertEqual(store.currentOption(row)?.value, row.defaultValue?.string)
    }

    private var allCapabilities: Set<String> {
        var out: Set<String> = []
        for row in SettingsSchema.bundled.allRows {
            out.formUnion(row.requires)
            out.formUnion(row.unlessSupported ?? [])
        }
        return out
    }
}
