import Foundation
import Network
import Observation

/// What the store knows about each key: a row's key, a custom row's keys, or
/// an extra key (C1.4).
struct SettingsKeyInfo: Sendable {
    let isDevice: Bool
    let defaultValue: JSONValue?
}

/// B3. One per signed-in session, created in the app shell and handed down
/// with `.environment`.
@MainActor
@Observable
final class SettingsStore {
    /// B10: one store for the signed-in session. Created on first touch,
    /// so a build with `settings_v2` off never parses the schema.
    static let shared = SettingsStore()

    enum LoadState: Equatable { case idle, loading, loaded, failed }

    let schema = SettingsSchema.bundled
    private(set) var values: [String: JSONValue] = [:]
    /// Device keys, observed so rows refresh when one changes.
    private(set) var localValues: [String: JSONValue] = [:]
    private(set) var supported: Set<String> = []
    private(set) var summaries = SettingsSummaries()
    private(set) var loadState: LoadState = .idle
    private(set) var isOffline = false
    /// A3.4: `GET /me/settings` answered 404 or 501, so this build is ahead
    /// of its backend. The entry point then hands the session back to
    /// today's screen — **for the rest of the session**, not just this
    /// visit, so nobody watches it fail once per trip into Settings. It
    /// deliberately survives an account switch: a missing endpoint is a
    /// property of the server, not of who is signed in.
    private(set) var serverMissing = false
    private(set) var serverTimeZone: String?
    /// Shown by the root view for 3 seconds (A3.4).
    var notice: String?

    @ObservationIgnored private let local: LocalSettings
    @ObservationIgnored let api: SettingsAPI
    @ObservationIgnored private(set) var accountId: String = ""
    /// Not `lazy`: `@Observable` doesn't allow it.
    @ObservationIgnored private let keyInfo: [String: SettingsKeyInfo]
    /// Saves in flight, by key, with a number so only the latest save of a
    /// key can roll it back.
    @ObservationIgnored private var pending: [String: (value: JSONValue, seq: Int)] = [:]
    @ObservationIgnored private var seq = 0
    @ObservationIgnored private var monitor: NWPathMonitor?

    init(api: SettingsAPI = SettingsAPI(), accountId: String = "") {
        self.api = api
        self.accountId = accountId
        self.local = LocalSettings()

        var info: [String: SettingsKeyInfo] = [:]
        for row in SettingsSchema.bundled.allRows {
            if let k = row.key { info[k] = SettingsKeyInfo(isDevice: row.isDevice, defaultValue: row.defaultValue) }
            for k in row.keys ?? [] where info[k] == nil { info[k] = SettingsKeyInfo(isDevice: false, defaultValue: nil) }
        }
        for extra in SettingsSchema.bundled.extraKeys {
            info[extra.key] = SettingsKeyInfo(isDevice: extra.scope == "device", defaultValue: extra.defaultValue)
        }
        keyInfo = info

        localValues = local.all(keys: info.filter { $0.value.isDevice }.map(\.key))
        readCache()
        startWatchingConnection()
    }

    /// One store for the signed-in session, as `DropsSession` does it: the
    /// app shell makes it once and tells it which account it is for, so
    /// nothing has to rebuild the key table on every account switch.
    func use(accountId: String) {
        guard accountId != self.accountId else { return }
        self.accountId = accountId
        values = [:]
        supported = []
        summaries = SettingsSummaries()
        loadState = .idle
        pending = [:]
        notice = nil
        // `serverMissing` is deliberately kept: see its declaration.
        readCache()
    }

    private func readCache() {
        guard let cached = SettingsCache.read(accountId: accountId) else { return }
        values = cached.values
        supported = Set(cached.supported)
    }

    deinit { monitor?.cancel() }

    // MARK: Loading

    func load() async {
        loadState = values.isEmpty ? .loading : .loaded
        do {
            apply(try await api.getSettings())
            loadState = .loaded
            isOffline = false
            let here = TimeZone.current.identifier
            if serverTimeZone != here { try? await api.setTimeZone(here) }
        } catch SettingsError.notDeployed(let status) {
            // Not an error state: there is a whole screen that works.
            serverMissing = true
            loadState = .loaded
            SettingsTracking.fellBackToOldScreen(status: status)
        } catch {
            if case SettingsError.offline = error { isOffline = true }
            if values.isEmpty { loadState = .failed }
        }
    }

    private func startWatchingConnection() {
        let monitor = NWPathMonitor()
        self.monitor = monitor
        monitor.pathUpdateHandler = { [weak self] path in
            let offline = path.status != .satisfied
            Task { @MainActor [weak self] in
                guard let self else { return }
                let wasOffline = self.isOffline
                self.isOffline = offline
                if wasOffline && !offline { await self.load() }
            }
        }
        monitor.start(queue: DispatchQueue(label: "lokips.settings.path"))
    }

    // MARK: Reading

    func bool(_ key: String) -> Bool { value(key).bool ?? false }
    func string(_ key: String) -> String? { value(key).string }
    func int(_ key: String) -> Int? { value(key).int }

    /// Device keys from this phone, account keys from the server, the
    /// schema's default otherwise.
    func value(_ key: String) -> JSONValue {
        let info = keyInfo[key]
        if info?.isDevice == true { return localValues[key] ?? info?.defaultValue ?? .null }
        return values[key] ?? info?.defaultValue ?? .null
    }

    func isDeviceKey(_ key: String) -> Bool { keyInfo[key]?.isDevice == true }

    // MARK: Writing

    /// Saves at once (A1.5). Account keys show the new value straight away
    /// and switch back if the server refuses.
    func set(_ key: String, _ new: JSONValue, from: String) async {
        guard let info = keyInfo[key] else { return }
        SettingsTracking.changed(key: key, value: new, from: from, device: info.isDevice,
                                 isChoice: isChoiceKey(key))
        if info.isDevice {
            localValues[key] = new
            local.set(key, new)
            return
        }
        let old = values[key]
        seq += 1
        let mine = seq
        pending[key] = (new, mine)
        values[key] = new
        do {
            let answer = try await api.patchSettings([key: new])
            if pending[key]?.seq == mine { pending[key] = nil }
            apply(answer)
        } catch {
            // A newer save of this key wins: it owns the rollback, not this one.
            if pending[key]?.seq == mine {
                pending[key] = nil
                if let old { values[key] = old } else { values.removeValue(forKey: key) }
                notice = "Couldn't save. Try again."
            }
            SettingsTracking.saveFailed(key: key, error: SettingsAPI.errorCode(error))
        }
    }

    /// Several keys in one request, for the flows that set a pair together
    /// (study's schedule). Same rollback rule.
    func set(_ changes: [String: JSONValue], from: String) async {
        let accountChanges = changes.filter { keyInfo[$0.key]?.isDevice == false }
        for (key, value) in changes where keyInfo[key]?.isDevice == true {
            await set(key, value, from: from)
        }
        guard !accountChanges.isEmpty else { return }
        for (key, value) in accountChanges {
            SettingsTracking.changed(key: key, value: value, from: from, device: false,
                                     isChoice: isChoiceKey(key))
        }
        let old = values
        seq += 1
        let mine = seq
        for (key, value) in accountChanges {
            pending[key] = (value, mine)
            values[key] = value
        }
        do {
            let answer = try await api.patchSettings(accountChanges)
            for key in accountChanges.keys where pending[key]?.seq == mine { pending[key] = nil }
            apply(answer)
        } catch {
            for (key, _) in accountChanges where pending[key]?.seq == mine {
                pending[key] = nil
                if let previous = old[key] { values[key] = previous } else { values.removeValue(forKey: key) }
            }
            notice = "Couldn't save. Try again."
            SettingsTracking.saveFailed(key: accountChanges.keys.sorted().joined(separator: ","),
                                        error: SettingsAPI.errorCode(error))
        }
    }

    func canEdit(_ row: SettingsRow) -> Bool { row.isDevice || !isOffline }

    /// Takes the server's answer, keeping any value whose save is still in
    /// flight — otherwise a slow answer would undo a change made since.
    private func apply(_ answer: SettingsAnswer) {
        var merged = answer.values
        for (key, p) in pending { merged[key] = p.value }
        values = merged
        supported = Set(answer.supported)
        summaries = answer.summaries
        serverTimeZone = answer.timeZone
        if !accountId.isEmpty {
            SettingsCache.write(SettingsSnapshot(values: answer.values, supported: answer.supported),
                                accountId: accountId)
        }
    }

    /// Only enumerated choices carry their value into analytics; never free
    /// text, a time or a list (D1).
    private func isChoiceKey(_ key: String) -> Bool {
        schema.allRows.contains { $0.key == key && $0.type == .choice }
    }

    /// Lets a screen refresh the counts on the rows it changed (list sizes,
    /// muted-word counts) without a full reload being visible.
    func refreshSummaries() async {
        if let answer = try? await api.getSettings() { apply(answer) }
    }

    /// A3.4: the notice shows for 3 seconds.
    func show(notice text: String) {
        notice = text
        Task { [weak self] in
            try? await Task.sleep(for: .seconds(3))
            if self?.notice == text { self?.notice = nil }
        }
    }

    #if DEBUG
    /// Previews and tests only.
    func seedForTest(values: [String: JSONValue], supported: [String],
                     summaries: SettingsSummaries = SettingsSummaries()) {
        self.values = values
        self.supported = Set(supported)
        self.summaries = summaries
        self.loadState = .loaded
    }
    #endif
}

// MARK: - B4: visibility and disabled rules

extension SettingsStore {
    /// A1.6: right platform, every requirement supported, and none of
    /// `unlessSupported` supported.
    func isVisible(_ row: SettingsRow) -> Bool {
        guard row.platforms.contains("ios") else { return false }
        guard row.requires.allSatisfy({ supported.contains($0) }) else { return false }
        if let unless = row.unlessSupported, unless.contains(where: { supported.contains($0) }) { return false }
        if row.component == "checkup_card",
           !value("checkup.completed_at").isNull || bool("checkup.card_dismissed") { return false }
        // No empty row and no stray divider while the schedule is off.
        if row.component == "study_schedule", !bool("study.schedule_on") { return false }
        return linkTargetVisible(row)
    }

    func visibleRows(_ group: SettingsGroup) -> [SettingsRow] { group.rows.filter(isVisible) }

    func isVisible(_ page: SettingsPage) -> Bool {
        page.platforms.contains("ios") && page.groups.contains { !visibleRows($0).isEmpty }
    }

    /// A link to a schema page shows only if that page has something to show.
    func linkTargetVisible(_ row: SettingsRow) -> Bool {
        guard let to = row.to, to.hasPrefix("page:") else { return true }
        return schema.page(String(to.dropFirst(5))).map(isVisible) ?? false
    }

    func matches(_ conditions: [String: JSONValue]?) -> Bool {
        guard let conditions else { return false }
        return conditions.allSatisfy { value($0.key) == $0.value }
    }

    func isDisabled(_ row: SettingsRow) -> Bool { matches(row.disabledWhen) }

    func options(_ row: SettingsRow) -> [SettingsRow.Option] {
        (row.options ?? []).filter { !matches($0.hiddenWhen) }
    }

    /// The chosen option, falling back to the schema's default, and then —
    /// when a rule hides the chosen one (Everyone on a private account) — to
    /// the first option still offered, which is what the row reads as.
    /// The option a choice row reads as — or **nil when the account's value
    /// isn't one the schema knows about**, which is the important case.
    ///
    /// Three different situations used to collapse into "show the default":
    ///
    /// 1. **No value yet.** The default is right.
    /// 2. **The value is an option a rule is hiding** — `drops.audience` set
    ///    to `everyone` on a private account. A5.4 says it reads as
    ///    Followers, so falling back is right.
    /// 3. **The value isn't in the schema at all.** Falling back here is a
    ///    lie, and on a privacy row it is the dangerous kind: the row would
    ///    state the *opposite* of what the server enforces. Saying nothing
    ///    beats saying something false.
    ///
    /// Case 3 shouldn't happen — the schema and the server agree today, and
    /// `messages.who` carries all four values the backend enforces,
    /// `followers` included. It is a guard against them drifting, which is
    /// a live risk while the same file has to reach three clients.
    func currentOption(_ row: SettingsRow) -> SettingsRow.Option? {
        let shown = options(row)
        let current = row.key.flatMap { string($0) }
        if let current {
            if let match = shown.first(where: { $0.value == current }) { return match }
            // Known to the schema but hidden by a rule: case 2.
            let known = (row.options ?? []).contains { $0.value == current }
            guard known else { return nil }
        }
        if let fallback = row.defaultValue?.string, let match = shown.first(where: { $0.value == fallback }) {
            return match
        }
        return shown.first
    }

    /// True when the account's value for this row isn't in the schema, so
    /// the row can't honestly offer it (see `currentOption`).
    func valueIsUnknownToSchema(_ row: SettingsRow) -> Bool {
        guard row.type == .choice, let key = row.key, let current = string(key) else { return false }
        return !(row.options ?? []).contains { $0.value == current }
    }
}
