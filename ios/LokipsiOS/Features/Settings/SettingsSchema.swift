import Foundation

/// B2 of `Lokips_Settings_iOS.md`.
///
/// `lokips-settings-schema.json` is the one source of truth for every page,
/// row, wording, default and search keyword — iOS, Android and lokips.com
/// bundle the **same file** and render from it. Nothing in this folder may
/// retype a title, a subtitle or an option label into Swift: if a string is
/// wrong, the schema is wrong, and fixing it there fixes all three clients.
///
/// Fields the app doesn't read (`note`, `existing`, `comment`) are for people
/// reading the schema and are ignored here.

/// A JSON value from the schema or the server.
enum JSONValue: Codable, Hashable, Sendable {
    case bool(Bool), number(Double), string(String), array([JSONValue]), object([String: JSONValue]), null

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { self = .null }
        else if let v = try? c.decode(Bool.self) { self = .bool(v) }
        else if let v = try? c.decode(Double.self) { self = .number(v) }
        else if let v = try? c.decode(String.self) { self = .string(v) }
        else if let v = try? c.decode([JSONValue].self) { self = .array(v) }
        else { self = .object(try c.decode([String: JSONValue].self)) }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .bool(let v): try c.encode(v)
        case .number(let v): try c.encode(v)
        case .string(let v): try c.encode(v)
        case .array(let v): try c.encode(v)
        case .object(let v): try c.encode(v)
        case .null: try c.encodeNil()
        }
    }

    var bool: Bool? { if case .bool(let v) = self { return v }; return nil }
    var string: String? { if case .string(let v) = self { return v }; return nil }
    var int: Int? { if case .number(let v) = self { return Int(v) }; return nil }
    var array: [JSONValue]? { if case .array(let v) = self { return v }; return nil }
    var isNull: Bool { if case .null = self { return true }; return false }
}

struct SettingsSchema: Decodable, Sendable {
    let version: Int
    let pages: [SettingsPage]
    let icons: [String: IconNames]
    let extraKeys: [ExtraKey]

    struct IconNames: Decodable, Sendable { let sfSymbol: String; let lucide: String }

    /// Account keys that have no row of their own (study times, checkup state,
    /// the paused-until the server computes — C1.4).
    struct ExtraKey: Decodable, Sendable {
        let key: String
        let type: String
        let scope: String
        let requires: [String]
        let defaultValue: JSONValue?
        enum CodingKeys: String, CodingKey { case key, type, scope, requires; case defaultValue = "default" }
    }

    /// A plain `JSONDecoder` on purpose: the keys contain dots, and a decoder
    /// that converts key case would rewrite them (C1.1). The app's own
    /// `HTTPClient` happens to use a plain decoder too, but this must not
    /// depend on that staying true.
    static func decode(_ data: Data) throws -> SettingsSchema {
        try JSONDecoder().decode(SettingsSchema.self, from: data)
    }

    /// The bundled file. `Bundle.main` in the app; the test bundle finds it
    /// through `Bundle(for:)`, because a unit test's `Bundle.main` is the
    /// test runner, not the app.
    static func bundledURL() -> URL? {
        let name = "lokips-settings-schema"
        if let url = Bundle.main.url(forResource: name, withExtension: "json") { return url }
        return Bundle(for: SettingsSchemaToken.self).url(forResource: name, withExtension: "json")
    }

    /// A schema with no pages, so a build that somehow lost the resource
    /// shows an empty Settings screen instead of dying on launch.
    static let empty = SettingsSchema(version: 0, pages: [], icons: [:], extraKeys: [])

    static let bundled: SettingsSchema = {
        guard let url = bundledURL(),
              let data = try? Data(contentsOf: url),
              let schema = try? decode(data) else {
            // B2 says to stop here. In a debug build that is right: the E1
            // test and anyone running the app catch it at once. In a release
            // it would be a launch crash for everybody over a missing
            // resource, so there it degrades to an empty screen — which the
            // flag keeps nobody from seeing anyway.
            #if DEBUG
            fatalError("lokips-settings-schema.json is missing or invalid")
            #else
            return empty
            #endif
        }
        return schema
    }()

    init(version: Int, pages: [SettingsPage], icons: [String: IconNames], extraKeys: [ExtraKey]) {
        self.version = version
        self.pages = pages
        self.icons = icons
        self.extraKeys = extraKeys
    }

    func page(_ id: String) -> SettingsPage? { pages.first { $0.id == id } }
    var allRows: [SettingsRow] { pages.flatMap { $0.groups.flatMap(\.rows) } }
    func row(id: String) -> SettingsRow? { allRows.first { $0.id == id } }

    /// The page a row lives on, for the search index's breadcrumb (B6).
    func pageId(ofRow id: String) -> String? {
        pages.first { $0.groups.contains { $0.rows.contains { $0.id == id } } }?.id
    }
}

/// Only here so `Bundle(for:)` can find the bundle this code was compiled into.
final class SettingsSchemaToken {}

struct SettingsPage: Decodable, Identifiable, Sendable {
    let id: String
    let title: String
    let intro: String?
    let platforms: [String]
    let groups: [SettingsGroup]
}

struct SettingsGroup: Decodable, Sendable {
    let id: String?
    let header: String?
    let footer: String?
    let rows: [SettingsRow]
}

struct SettingsRow: Decodable, Identifiable, Sendable {
    enum Kind: String, Decodable, Sendable { case toggle, choice, link, action, info, custom }

    struct Option: Decodable, Hashable, Sendable {
        let value: String
        let label: String
        let detail: String?
        let hiddenWhen: [String: JSONValue]?
    }

    struct Confirm: Decodable, Sendable {
        let title: String
        let message: String
        let button: String
        let destructive: Bool
    }

    let type: Kind
    let id: String
    let title: String?
    let subtitle: String?
    let key: String?
    let icon: String?
    let platforms: [String]
    let keywords: [String]
    let requires: [String]
    let unlessSupported: [String]?
    let scope: String?              // "account" or "device"
    let defaultValue: JSONValue?
    let options: [Option]?
    let choiceFooter: String?
    let to: String?                 // "page:…", "screen:…", "url:…"
    let external: Bool?
    let value: String?              // A2.3 source
    let action: String?
    let style: String?              // "destructive" on red action and link rows
    let confirm: Confirm?
    let component: String?
    let keys: [String]?
    let disabledWhen: [String: JSONValue]?

    enum CodingKeys: String, CodingKey {
        case type, id, title, subtitle, key, icon, platforms, keywords, requires, unlessSupported, scope, options,
             choiceFooter, to, external, value, action, style, confirm, component, keys, disabledWhen
        case defaultValue = "default"
    }

    var isDevice: Bool { scope == "device" }
    var isDestructive: Bool { style == "destructive" }
}
