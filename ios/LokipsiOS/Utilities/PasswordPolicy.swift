import Foundation

enum PasswordPolicy {
    static let hint = "At least 8 characters, including a letter and a number or symbol."

    private static let worstPasswords: Set<String> = [
        "password", "password1", "password123", "12345678", "123456789", "1234567890",
        "qwerty123", "qwertyui", "iloveyou", "admin123", "welcome1", "welcome123",
        "letmein1", "abc12345", "football", "baseball", "sunshine", "princess",
        "trustno1", "passw0rd", "lokips123", "monkey123", "11111111", "00000000",
    ]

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

    static func isAcceptable(_ password: String) -> Bool { validate(password) == nil }
}
