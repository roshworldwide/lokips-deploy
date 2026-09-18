import Foundation

enum RelativeTime {
    private static let formatter: RelativeDateTimeFormatter = {
        let f = RelativeDateTimeFormatter()
        f.unitsStyle = .abbreviated
        f.dateTimeStyle = .numeric
        return f
    }()

    static func short(fromUnixMs ms: Int64) -> String {
        let date = Date(timeIntervalSince1970: Double(ms) / 1000.0)
        let interval = -date.timeIntervalSinceNow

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
            return Self.absolute(fromUnixMs: ms)
        }
    }

    static func absolute(fromUnixMs ms: Int64) -> String {
        let date = Date(timeIntervalSince1970: Double(ms) / 1000.0)
        let f = DateFormatter()
        f.dateFormat = Calendar.current.isDate(date, equalTo: .now, toGranularity: .year)
            ? "MMM d"
            : "MMM d, yyyy"
        return f.string(from: date)
    }

    static func monthYear(fromUnixMs ms: Int64) -> String {
        let date = Date(timeIntervalSince1970: Double(ms) / 1000.0)
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "MMM yy"
        return f.string(from: date)
    }

    static func fullDateTime(fromUnixMs ms: Int64) -> String {
        let date = Date(timeIntervalSince1970: Double(ms) / 1000.0)
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "h:mm a '·' MMM d, yyyy"
        return f.string(from: date)
    }
}
