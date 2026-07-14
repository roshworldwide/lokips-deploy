import Foundation

/// 25 popular countries with flag emoji + ISO + dial code + accepted length.
/// Mirrors `src/lib/phoneCountries.ts` exactly — keep in sync if web list
/// changes. Length can be a single integer or a range (e.g., UK supports
/// 10–11).
struct PhoneCountry: Identifiable, Hashable, Sendable {
    let code: String       // ISO-3166 alpha-2 (e.g., "IN")
    let name: String       // "India"
    let flag: String       // "🇮🇳"
    let dialCode: String   // "+91"
    let length: ClosedRange<Int>  // 10...10, UK is 10...11

    var id: String { code }

    func isValidLength(_ digits: Int) -> Bool {
        length.contains(digits)
    }

    var lengthHint: String {
        if length.count == 1 {
            return "Enter a valid \(name) number (\(length.lowerBound) digits)."
        }
        return "Enter a valid \(name) number (\(length.lowerBound)–\(length.upperBound) digits)."
    }

    /// Short form for placeholders — web `lengthHint(country)` → "10 digits".
    var digitsHint: String {
        length.count == 1 ? "\(length.lowerBound) digits"
                          : "\(length.lowerBound)–\(length.upperBound) digits"
    }
}

extension PhoneCountry {
    static let india = all.first { $0.code == "IN" }!

    /// Default selected country when the user opens the gate.
    static var `default`: PhoneCountry { .india }

    static let all: [PhoneCountry] = [
        .init(code: "IN", name: "India",          flag: "🇮🇳", dialCode: "+91",  length: 10...10),
        .init(code: "US", name: "United States",  flag: "🇺🇸", dialCode: "+1",   length: 10...10),
        .init(code: "GB", name: "United Kingdom", flag: "🇬🇧", dialCode: "+44",  length: 10...11),
        .init(code: "CA", name: "Canada",         flag: "🇨🇦", dialCode: "+1",   length: 10...10),
        .init(code: "AU", name: "Australia",      flag: "🇦🇺", dialCode: "+61",  length: 9...9),
        .init(code: "AE", name: "United Arab Emirates", flag: "🇦🇪", dialCode: "+971", length: 9...9),
        .init(code: "SG", name: "Singapore",      flag: "🇸🇬", dialCode: "+65",  length: 8...8),
        .init(code: "MY", name: "Malaysia",       flag: "🇲🇾", dialCode: "+60",  length: 9...10),
        .init(code: "ID", name: "Indonesia",      flag: "🇮🇩", dialCode: "+62",  length: 9...12),
        .init(code: "PH", name: "Philippines",    flag: "🇵🇭", dialCode: "+63",  length: 10...10),
        .init(code: "JP", name: "Japan",          flag: "🇯🇵", dialCode: "+81",  length: 10...11),
        .init(code: "KR", name: "South Korea",    flag: "🇰🇷", dialCode: "+82",  length: 9...10),
        .init(code: "CN", name: "China",          flag: "🇨🇳", dialCode: "+86",  length: 11...11),
        .init(code: "DE", name: "Germany",        flag: "🇩🇪", dialCode: "+49",  length: 10...11),
        .init(code: "FR", name: "France",         flag: "🇫🇷", dialCode: "+33",  length: 9...9),
        .init(code: "ES", name: "Spain",          flag: "🇪🇸", dialCode: "+34",  length: 9...9),
        .init(code: "IT", name: "Italy",          flag: "🇮🇹", dialCode: "+39",  length: 9...11),
        .init(code: "NL", name: "Netherlands",    flag: "🇳🇱", dialCode: "+31",  length: 9...9),
        .init(code: "BR", name: "Brazil",         flag: "🇧🇷", dialCode: "+55",  length: 10...11),
        .init(code: "MX", name: "Mexico",         flag: "🇲🇽", dialCode: "+52",  length: 10...10),
        .init(code: "AR", name: "Argentina",      flag: "🇦🇷", dialCode: "+54",  length: 10...10),
        .init(code: "ZA", name: "South Africa",   flag: "🇿🇦", dialCode: "+27",  length: 9...9),
        .init(code: "NG", name: "Nigeria",        flag: "🇳🇬", dialCode: "+234", length: 10...10),
        .init(code: "KE", name: "Kenya",          flag: "🇰🇪", dialCode: "+254", length: 9...9),
        .init(code: "NZ", name: "New Zealand",    flag: "🇳🇿", dialCode: "+64",  length: 8...10),
    ]
}
