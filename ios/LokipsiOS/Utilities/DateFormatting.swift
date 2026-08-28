import Foundation

/// Relative-time formatter for feed timestamps. Backend sends times as Unix
/// milliseconds; we format with the system's RelativeDateTimeFormatter and
/// then trim long suffixes ("5 minutes ago" → "5m") to match feed UX.
enum RelativeTime {
    private static let formatter: RelativeDateTimeFormatter = {
        let f = RelativeDateTimeFormatter()
        f.unitsStyle = .abbreviated
        f.dateTimeStyle = .numeric
        return f
    }()

    /// `1778600000000` → "5m" (abbreviated, no "ago" suffix).
    static func short(fromUnixMs ms: Int64) -> String {
        let date = Date(timeIntervalSince1970: Double(ms) / 1000.0)
        let interval = -date.timeIntervalSinceNow

        // RelativeDateTimeFormatter includes "ago" / "in N min" wording.
        // For dense feed timestamps we want bare abbreviations.
        switch interval {
        case ..<60:
            return "now"
        case ..<3600:
            return "\(Int(interval / 60))m"
        case ..<86_400:
            return "\(Int(interval / 3600))h"
        case ..<604_800:
            return "\(Int(interval / 86_400))d"
        default:
            // Older than a week — show a compact date instead.
            return Self.absolute(fromUnixMs: ms)
        }
    }

    /// `1778600000000` → "May 14".
    static func absolute(fromUnixMs ms: Int64) -> String {
        let date = Date(timeIntervalSince1970: Double(ms) / 1000.0)
        let f = DateFormatter()
        f.dateFormat = Calendar.current.isDate(date, equalTo: .now, toGranularity: .year)
            ? "MMM d"
            : "MMM d, yyyy"
        return f.string(from: date)
    }

    /// `1778600000000` → "Aug 26" — three-letter month plus a two-digit YEAR.
    ///
    /// For "joined" on a profile, which is a milestone rather than a recency:
    /// the meta row used to read "Joined 2d ago", which tells you nothing a
    /// month later. The two digits are the year (26 = 2026), not the day.
    /// Locale-fixed so it never renders as a localised month abbreviation the
    /// design was not built for.
    static func monthYear(fromUnixMs ms: Int64) -> String {
        let date = Date(timeIntervalSince1970: Double(ms) / 1000.0)
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "MMM yy"
        return f.string(from: date)
    }

    /// "3:49 PM · May 14, 2026" — time-then-date, matching the web post-detail header.
    static func fullDateTime(fromUnixMs ms: Int64) -> String {
        let date = Date(timeIntervalSince1970: Double(ms) / 1000.0)
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "h:mm a '·' MMM d, yyyy"
        return f.string(from: date)
    }
}
