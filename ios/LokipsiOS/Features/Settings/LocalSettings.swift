import Foundation

/// B3: device-only settings (schema scope `device`). They never leave the
/// phone and never reach the server (C1.4).
///
/// Keys live under `settings.<key>` in `UserDefaults`, with one exception.
/// **`display.theme` is today's `lokips_theme`.** The app has shipped a theme
/// picker storing exactly `light` / `dark` / `system` under that key since
/// before this screen existed, and `LokipsApp` reads it to set the window's
/// colour scheme. Pointing the new key at the old one means seeding is an
/// identity, the old screen and the new one stay in step while `settings_v2`
/// is still a flag, and `LokipsApp` needs no change at all.
final class LocalSettings {
    private let defaults: UserDefaults
    private let prefix = "settings."

    init(defaults: UserDefaults = .standard) { self.defaults = defaults }

    /// The theme the whole app already reads (`App/LokipsApp.swift`).
    static let themeKey = "display.theme"
    private static let themeDefaultsKey = "lokips_theme"

    private func defaultsKey(_ key: String) -> String {
        key == Self.themeKey ? Self.themeDefaultsKey : prefix + key
    }

    func all(keys: [String]) -> [String: JSONValue] {
        var out: [String: JSONValue] = [:]
        for key in keys {
            let k = defaultsKey(key)
            if let b = defaults.object(forKey: k) as? Bool { out[key] = .bool(b) }
            else if let s = defaults.string(forKey: k) { out[key] = .string(s) }
        }
        return out
    }

    func set(_ key: String, _ value: JSONValue) {
        let k = defaultsKey(key)
        switch value {
        case .bool(let b): defaults.set(b, forKey: k)
        case .string(let s): defaults.set(s, forKey: k)
        default: defaults.removeObject(forKey: k)
        }
        // For the B8 readers that aren't SwiftUI views observing the store.
        NotificationCenter.default.post(name: .lokipsLocalSettingChanged, object: key)
    }
}

extension Notification.Name {
    static let lokipsLocalSettingChanged = Notification.Name("lokipsLocalSettingChanged")
}

/// The last answer from the server, so Settings opens on real values instead
/// of placeholders (A3.4). Preferences only — nothing sensitive — but it is
/// per account and **deleted on log out** (`SettingsCache.removeAll`).
enum SettingsCache {
    private static var directory: URL? {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
        guard let base else { return nil }
        let dir = base.appendingPathComponent("LokipsSettings", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    private static func url(accountId: String) -> URL? {
        guard !accountId.isEmpty else { return nil }
        // An account id is the file name, so anything path-like is stripped.
        let safe = accountId.replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: ".", with: "_")
        return directory?.appendingPathComponent("settings-\(safe).json")
    }

    static func read(accountId: String) -> SettingsSnapshot? {
        guard let url = url(accountId: accountId), let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(SettingsSnapshot.self, from: data)
    }

    static func write(_ snapshot: SettingsSnapshot, accountId: String) {
        guard let url = url(accountId: accountId), let data = try? JSONEncoder().encode(snapshot) else { return }
        try? data.write(to: url, options: .atomic)
    }

    static func removeAll() {
        guard let directory else { return }
        try? FileManager.default.removeItem(at: directory)
    }
}
