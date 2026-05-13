import Foundation

/// Compact number formatting for engagement counts. 12 → "12", 1230 → "1.2K",
/// 1_500_000 → "1.5M". Matches the web's `formatCompactNumber`.
enum CompactNumber {
    private static let formatter: NumberFormatter = {
        let f = NumberFormatter()
        f.usesGroupingSeparator = true
        f.numberStyle = .decimal
        f.maximumFractionDigits = 1
        return f
    }()

    static func format(_ n: Int) -> String {
        let abs = Swift.abs(n)
        switch abs {
        case 0..<1_000:
            return "\(n)"
        case 1_000..<1_000_000:
            return formatScale(n, divisor: 1_000, suffix: "K")
        case 1_000_000..<1_000_000_000:
            return formatScale(n, divisor: 1_000_000, suffix: "M")
        default:
            return formatScale(n, divisor: 1_000_000_000, suffix: "B")
        }
    }

    private static func formatScale(_ n: Int, divisor: Int, suffix: String) -> String {
        let scaled = Double(n) / Double(divisor)
        // Drop the decimal when it's exactly an integer (e.g. 5K not 5.0K).
        if scaled.truncatingRemainder(dividingBy: 1) == 0 {
            return "\(Int(scaled))\(suffix)"
        }
        return String(format: "%.1f%@", scaled, suffix)
    }
}
