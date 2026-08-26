import Foundation

/// Client-side mirror of the server password policy in
/// `backend/src/routes/auth.routes.ts` (`assertPasswordPolicy`).
///
/// Added for the security audit of 2026-08-24, checklist item 1.4 — the rule
/// used to be "at least 8 characters" on both sides, which accepted "password".
/// The server remains the authority; this exists so the user learns the rule at
/// the keyboard instead of after a round trip.
///
/// Keep in sync with `src/lib/passwordPolicy.ts` (web) and `PasswordPolicy.kt`
/// (Android).
enum PasswordPolicy {
    /// Shown under password fields so the requirement is stated up front.
    static let hint = "At least 8 characters, including a letter and a number or symbol."

    private static let worstPasswords: Set<String> = [
        "password", "password1", "password123", "12345678", "123456789", "1234567890",
        "qwerty123", "qwertyui", "iloveyou", "admin123", "welcome1", "welcome123",
        "letmein1", "abc12345", "football", "baseball", "sunshine", "princess",
        "trustno1", "passw0rd", "lokips123", "monkey123", "11111111", "00000000",
    ]

    /// Returns an error message, or `nil` when the password is acceptable.
    static func validate(_ password: String) -> String? {
        if password.count < 8 { return "Password must be at least 8 characters." }
        if password.rangeOfCharacter(from: .letters) == nil {
            return "Password must contain at least one letter."
        }
        let hasDigit = password.rangeOfCharacter(from: .decimalDigits) != nil
        let hasSymbol = password.contains { !$0.isLetter && !$0.isNumber }
        if !hasDigit && !hasSymbol { return "Password must contain a number or a symbol." }
        if worstPasswords.contains(password.lowercased()) {
            return "That password is too common — pick something less guessable."
        }
        return nil
    }

    /// Convenience for `disabled:` bindings on submit buttons.
    static func isAcceptable(_ password: String) -> Bool { validate(password) == nil }
}
