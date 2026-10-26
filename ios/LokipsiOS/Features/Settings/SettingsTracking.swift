import Foundation

/// D1 of `Lokips_Settings_iOS.md`, in one place.
///
/// The spec hands the store a `track` closure; the app has a typed
/// `AnalyticsEvent` with an exhaustive priority switch and a forbidden-key
/// guard that drops anything named like user text, so the settings screens
/// go through that instead — the same choice the Drops work made.
///
/// **Never** the search query, a typed value, an email, a code, a list
/// member or a name. Keys, counts, schema ids and enumerated choices only.
enum SettingsTracking {

    static func opened(source: String) {
        Task { await Analytics.shared.track(.settingsOpened, ["source": .string(source)]) }
    }

    /// `page` is the schema's page id (`drops`) or a screen destination
    /// (`screen:sessions`).
    static func pageViewed(_ page: String) {
        Task { await Analytics.shared.track(.settingsPageViewed, ["page": .string(page)]) }
    }

    /// A4: fired when a result is opened, or when the field is cleared after
    /// typing. The query itself never leaves the phone — only its length.
    static func searchUsed(queryLength: Int, results: Int, openedRow: String?) {
        var props: [String: AnalyticsValue] = [
            "query_length": .int(queryLength),
            "results": .int(results),
        ]
        if let openedRow { props["opened_row"] = .string(openedRow) }
        Task { await Analytics.shared.track(.settingsSearchUsed, props) }
    }

    /// `value` rides along only for switches and for choices, whose values
    /// are a fixed list in the schema. A time, a day list or free text never
    /// does.
    static func changed(key: String, value: JSONValue, from: String, device: Bool, isChoice: Bool) {
        var props: [String: AnalyticsValue] = ["key": .string(key), "from": .string(from)]
        if case .bool(let b) = value { props["value"] = .bool(b) }
        if case .string(let s) = value, isChoice { props["value"] = .string(s) }
        if device { props["scope"] = .string("device") }
        Task { await Analytics.shared.track(.settingChanged, props) }
    }

    /// A3.4/B10: the settings endpoint isn't deployed and today's screen
    /// opened instead. `status` is the code that said so (404 or 501).
    static func fellBackToOldScreen(status: Int) {
        Task { await Analytics.shared.track(.settingsV2Fallback, ["status": .int(status)]) }
    }

    static func saveFailed(key: String, error: String) {
        Task { await Analytics.shared.track(.settingSaveFailed, [
            "key": .string(key),
            "error": .string(error),
        ]) }
    }

    /// `from` is `card` or `row`.
    static func checkupStarted(from: String) {
        Task { await Analytics.shared.track(.privacyCheckupStarted, ["from": .string(from)]) }
    }

    static func checkupCompleted(from: String) {
        Task { await Analytics.shared.track(.privacyCheckupCompleted, ["from": .string(from)]) }
    }

    static func checkupCardDismissed() {
        Task { await Analytics.shared.track(.privacyCheckupCardDismissed) }
    }
}

/// D2: the one flag. **On by default** since 2026-10-25, at the app
/// owner's request.
///
/// What makes that safe is A3.4, not the backend: `GET /v1/me/settings`
/// does **not** exist yet, and a `404` or `501` from it hands the session
/// back to today's screen (`SettingsStore.serverMissing`). So this build
/// shows the old Settings & Privacy until the endpoint ships, and the new
/// one the moment it does — with rows appearing only for what the server
/// lists in `supported` (A1.6). Setting the key to `false` brings back the
/// old screen for good.
///
/// Two things this cannot do, because the app has no remote flag service
/// and this is a `UserDefaults` key with a shipped default:
/// **D2's staged rollout** (staff, then 10%, then everyone) and **a kill
/// switch short of another release.** `AnalyticsIdentity.isInternal` is
/// there if the staged version is wanted later.
enum SettingsFeatureFlags {
    static let key = "settings_v2"
    static let defaultOn = true
    static var isOn: Bool { (UserDefaults.standard.object(forKey: key) as? Bool) ?? defaultOn }
    static func set(_ on: Bool) { UserDefaults.standard.set(on, forKey: key) }
}
