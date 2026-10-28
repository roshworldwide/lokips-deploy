import Foundation
import Observation
import SwiftUI
import UIKit

/// A2.3: the short value some link rows show before the chevron. The schema
/// names the source; this turns it into text. 15 pt `textSecondary`, one
/// line, cut with "…", and never allowed to push a title onto two lines
/// (`LinkLabel` handles that part).
@MainActor
enum SettingsValues {

    static func text(_ source: String?, store: SettingsStore, user: User?) -> String? {
        guard let source else { return nil }
        let s = store.summaries

        switch source {
        case "me.handle": return user.map { "@\($0.username)" }
        case "me.name": return user?.name
        case "me.email": return user?.email.isEmpty == false ? user?.email : "Not set"
        case "me.phone":
            let phone = user?.phone ?? ""
            return phone.isEmpty ? "Not set" : phone

        case "two_step.state": return (s.two_step ?? "off") == "on" ? "On" : "Off"
        case "passkeys.count": return count(s.passkeys, hideZero: true)
        case "sessions.count": return s.sessions.map(String.init)
        case "identities.summary": return identities(s.identities)

        case "plan.name": return planName(s.plan)
        case "verification.state": return verificationState(s.verification)

        case "muted_words.count": return count(s.muted_words, hideZero: true)
        case "interests.count": return count(s.interests, hideZero: true)

        case "study.summary": return studySummary(store)
        case "notifications.pause_summary": return pauseSummary(store)
        case "display.theme": return themeLabel(store)
        case "storage.size": return SettingsStorage.shared.sizeText
        case "checkup.state": return store.value("checkup.completed_at").isNull ? "Not done" : "Done"
        case "account_status.standing": return standing(s.account_status)
        case "app.version": return BuildConfig.versionString
        case "always_on": return "Always on"

        default:
            if source.hasPrefix("lists."), source.hasSuffix(".count") {
                let name = String(source.dropFirst("lists.".count).dropLast(".count".count))
                return count(s.lists?[name], hideZero: true)
            }
            return nil
        }
    }

    /// A3.3: long-pressing an info row copies this instead of the shown value.
    static func copyText(_ row: SettingsRow, store: SettingsStore, user: User?) -> String? {
        if row.value == "app.version" {
            return "Lokips \(BuildConfig.versionString), iOS \(UIDevice.current.systemVersion)"
        }
        return text(row.value, store: store, user: user)
    }

    // MARK: Pieces

    private static func count(_ n: Int?, hideZero: Bool) -> String? {
        guard let n else { return nil }
        if hideZero && n == 0 { return nil }
        return String(n)
    }

    private static func identities(_ list: [String]?) -> String {
        guard let list, !list.isEmpty else { return "None" }
        return list.map { provider -> String in
            switch provider {
            case "google": return "Google"
            case "apple": return "Apple"
            default: return provider.capitalized
            }
        }.joined(separator: ", ")
    }

    /// A2.3: "Basic", "Portfolio", "Bureaucrat". The app's `free` is the
    /// wire's `basic`, which `SubscriptionTier(raw:)` already folds together.
    private static func planName(_ raw: String?) -> String? {
        guard let raw, !raw.isEmpty else { return nil }
        switch SubscriptionTier(raw: raw) {
        case .free: return "Basic"
        case .portfolio: return "Portfolio"
        case .bureaucrat: return "Bureaucrat"
        }
    }

    private static func verificationState(_ raw: String?) -> String? {
        switch raw {
        case "verified": return "Verified"
        case "in_review": return "In review"
        case "not_verified": return "Not verified"
        default: return nil
        }
    }

    private static func standing(_ raw: String?) -> String? {
        switch raw {
        case "good": return "Good standing"
        case "limited": return "Limited"
        case "at_risk": return "At risk"
        default: return nil
        }
    }

    private static func themeLabel(_ store: SettingsStore) -> String? {
        guard let row = store.schema.row(id: "display.theme") else { return nil }
        return store.currentOption(row)?.label
    }

    /// A6.9: "Off", "On until 18:30", or "Weekdays 09:00–17:00".
    static func studySummary(_ store: SettingsStore) -> String {
        if let until = store.string("study.manual_until") {
            if until == "forever" { return "On" }
            if let date = SettingsFormat.date(until), date > Date() {
                return "On until \(SettingsFormat.time(date))"
            }
        }
        guard store.bool("study.schedule_on") else { return "Off" }
        if let window = StudySchedule.activeWindow(store: store) {
            return "On until \(SettingsFormat.time(window.end))"
        }
        return StudySchedule.summary(store: store)
    }

    /// A2.3: "Off" when the pause is empty or past, otherwise "Until 14:30"
    /// — or "Until 8:00 tomorrow" when it lands on another day.
    /// `now` is injectable because the three branches below are decided by
    /// the time of day: a test written with "half an hour from now" passes
    /// all day and fails after 23:30, which is exactly what happened.
    static func pauseSummary(_ store: SettingsStore, now: Date = Date()) -> String {
        guard let raw = store.string("notifications.paused_until"),
              let until = SettingsFormat.date(raw), until > now else { return "Off" }
        let calendar = Calendar.current
        if calendar.isDate(until, inSameDayAs: now) { return "Until \(SettingsFormat.time(until))" }
        if let tomorrow = calendar.date(byAdding: .day, value: 1, to: now),
           calendar.isDate(until, inSameDayAs: tomorrow) {
            return "Until \(SettingsFormat.time(until)) tomorrow"
        }
        return "Until \(SettingsFormat.dayAndTime(until))"
    }
}

/// A7: dates read "12 Nov 2026"; times follow the phone's 12 or 24 hour
/// setting, which is what `DateFormatter`'s short time style does.
enum SettingsFormat {
    static func date(_ iso: String) -> Date? {
        let withFraction = ISO8601DateFormatter()
        withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = withFraction.date(from: iso) { return d }
        let plain = ISO8601DateFormatter()
        plain.formatOptions = [.withInternetDateTime]
        return plain.date(from: iso)
    }

    static func time(_ date: Date) -> String {
        let f = DateFormatter()
        f.timeStyle = .short
        f.dateStyle = .none
        return f.string(from: date)
    }

    static func day(_ date: Date) -> String {
        let f = DateFormatter()
        f.dateFormat = "d MMM yyyy"
        return f.string(from: date)
    }

    static func day(_ iso: String?) -> String? {
        guard let iso, let date = date(iso) else { return nil }
        return day(date)
    }

    static func dayAndTime(_ date: Date) -> String { "\(time(date)) on \(day(date))" }

    /// A7: "b•••@gmail.com".
    static func maskedEmail(_ email: String) -> String {
        let parts = email.split(separator: "@", maxSplits: 1)
        guard parts.count == 2, let first = parts[0].first else { return email }
        return "\(first)•••@\(parts[1])"
    }

    /// "HH:mm" in the phone's calendar, for `study.from` / `study.to`.
    static func clock(_ date: Date) -> String {
        let c = Calendar.current.dateComponents([.hour, .minute], from: date)
        return String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0)
    }

    static func clockDate(_ text: String?) -> Date? {
        guard let text, text.count == 5 else { return nil }
        let parts = text.split(separator: ":")
        guard parts.count == 2, let h = Int(parts[0]), let m = Int(parts[1]) else { return nil }
        return Calendar.current.date(bySettingHour: h, minute: m, second: 0, of: Date())
    }

    /// The label on a time written as "HH:mm", in the phone's 12 or 24 hour
    /// setting.
    static func clockLabel(_ text: String?) -> String {
        guard let date = clockDate(text) else { return text ?? "" }
        return time(date)
    }
}

/// A6.9's schedule maths, kept out of the views so it can be tested.
@MainActor
enum StudySchedule {
    /// Days are 1 (Monday) to 7 (Sunday), as C1.2 says.
    static func days(store: SettingsStore) -> [Int] {
        guard let raw = store.value("study.days").array else { return [1, 2, 3, 4, 5] }
        return raw.compactMap(\.int).sorted()
    }

    static let dayInitials = ["M", "T", "W", "T", "F", "S", "S"]
    static let dayNames = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

    /// "Weekdays 09:00–17:00", "Every day 21:00–07:00", "Mon, Wed 09:00–10:00".
    static func summary(store: SettingsStore) -> String {
        let picked = days(store: store)
        let from = SettingsFormat.clockLabel(store.string("study.from") ?? "09:00")
        let to = SettingsFormat.clockLabel(store.string("study.to") ?? "17:00")
        return "\(dayLabel(picked)) \(from)–\(to)"
    }

    static func dayLabel(_ picked: [Int]) -> String {
        if picked.count == 7 { return "Every day" }
        if picked == [1, 2, 3, 4, 5] { return "Weekdays" }
        if picked == [6, 7] { return "Weekends" }
        return picked.compactMap { $0 >= 1 && $0 <= 7 ? String(dayNames[$0 - 1].prefix(3)) : nil }
            .joined(separator: ", ")
    }

    /// The scheduled period happening right now, if there is one. A `to`
    /// earlier than `from` runs past midnight, so yesterday's period counts.
    static func activeWindow(store: SettingsStore, now: Date = Date(),
                             calendar: Calendar = .current) -> (start: Date, end: Date)? {
        guard store.bool("study.schedule_on") else { return nil }
        let picked = Set(days(store: store))
        guard let from = SettingsFormat.clockDate(store.string("study.from") ?? "09:00"),
              let to = SettingsFormat.clockDate(store.string("study.to") ?? "17:00") else { return nil }
        let fromParts = calendar.dateComponents([.hour, .minute], from: from)
        let toParts = calendar.dateComponents([.hour, .minute], from: to)

        // Today's period, and yesterday's when it runs past midnight.
        for offset in [0, -1] {
            guard let base = calendar.date(byAdding: .day, value: offset, to: now),
                  let start = calendar.date(bySettingHour: fromParts.hour ?? 0,
                                            minute: fromParts.minute ?? 0, second: 0, of: base)
            else { continue }
            let crossesMidnight = (toParts.hour ?? 0) * 60 + (toParts.minute ?? 0)
                <= (fromParts.hour ?? 0) * 60 + (fromParts.minute ?? 0)
            guard let endBase = crossesMidnight
                    ? calendar.date(byAdding: .day, value: 1, to: base) : base,
                  let end = calendar.date(bySettingHour: toParts.hour ?? 0,
                                          minute: toParts.minute ?? 0, second: 0, of: endBase)
            else { continue }
            guard picked.contains(isoDay(of: start, calendar: calendar)) else { continue }
            if start <= now && now < end {
                // "End now" inside a scheduled period skips the rest of it.
                if let skipRaw = store.string("study.skip_until"),
                   let skip = SettingsFormat.date(skipRaw), skip >= end { return nil }
                return (start, end)
            }
        }
        return nil
    }

    /// 1 (Monday) to 7 (Sunday) from a `Calendar`'s 1 (Sunday) to 7.
    static func isoDay(of date: Date, calendar: Calendar = .current) -> Int {
        let weekday = calendar.component(.weekday, from: date)
        return weekday == 1 ? 7 : weekday - 1
    }
}

/// A6.13's measurement, kept here so the root row's value and the Storage
/// screen read the same number.
@MainActor
@Observable
final class SettingsStorage {
    static let shared = SettingsStorage()

    private(set) var total: Int64?
    private(set) var media: Int64?
    private(set) var voiceAndFiles: Int64?
    private(set) var measuring = false

    var sizeText: String? { total.map(Self.format) }
    var other: Int64? {
        guard let total, let media, let voiceAndFiles else { return nil }
        return max(0, total - media - voiceAndFiles)
    }

    static func format(_ bytes: Int64) -> String {
        let f = ByteCountFormatter()
        f.countStyle = .file
        f.allowedUnits = [.useMB, .useGB, .useKB]
        return f.string(fromByteCount: bytes)
    }

    func measure() async {
        guard !measuring else { return }
        measuring = true
        defer { measuring = false }
        let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
        guard let caches else { return }
        // `URLCache.shared` and Nuke both keep their disk caches inside
        // Caches, so measuring Caches once counts them — adding them again
        // would double the number (B7).
        let chatMedia = caches.appendingPathComponent("LokipsChatMedia", isDirectory: true)
        let imageCaches = ["com.github.kean.Nuke.Cache", "com.apple.URLCache"]
            .map { caches.appendingPathComponent($0, isDirectory: true) }
        let (totalBytes, mediaBytes, chatBytes) = await Task.detached(priority: .utility) {
            (Self.size(of: caches), imageCaches.reduce(0) { $0 + Self.size(of: $1) }, Self.size(of: chatMedia))
        }.value
        total = totalBytes
        media = mediaBytes
        voiceAndFiles = chatBytes
    }

    /// A6.13: never the login, drafts, settings or unsent messages — all of
    /// which live outside Caches (Keychain, Application Support, the upload
    /// queue), so clearing Caches cannot touch them.
    func clear() async {
        let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
        URLCache.shared.removeAllCachedResponses()
        if let caches {
            await Task.detached(priority: .utility) {
                let fm = FileManager.default
                let items = (try? fm.contentsOfDirectory(at: caches, includingPropertiesForKeys: nil)) ?? []
                for item in items { try? fm.removeItem(at: item) }
            }.value
        }
        await measure()
    }

    nonisolated private static func size(of url: URL) -> Int64 {
        let fm = FileManager.default
        guard let walker = fm.enumerator(at: url, includingPropertiesForKeys: [.totalFileAllocatedSizeKey, .fileSizeKey]) else {
            return 0
        }
        var total: Int64 = 0
        for case let file as URL in walker {
            let values = try? file.resourceValues(forKeys: [.totalFileAllocatedSizeKey, .fileSizeKey])
            total += Int64(values?.totalFileAllocatedSize ?? values?.fileSize ?? 0)
        }
        return total
    }
}
