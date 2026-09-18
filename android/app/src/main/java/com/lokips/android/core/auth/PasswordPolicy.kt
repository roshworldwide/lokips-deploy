package com.lokips.android.core.auth

object PasswordPolicy {

    const val HINT = "At least 8 characters, including a letter and a number or symbol."

    private val WORST = setOf(
        "password", "password1", "password123", "12345678", "123456789", "1234567890",
        "qwerty123", "qwertyui", "iloveyou", "admin123", "welcome1", "welcome123",
        "letmein1", "abc12345", "football", "baseball", "sunshine", "princess",
        "trustno1", "passw0rd", "lokips123", "monkey123", "11111111", "00000000",
    )

    fun validate(password: String): String? {
        if (password.length < 8) return "Password must be at least 8 characters."
        if (password.none { it.isLetter() }) return "Password must contain at least one letter."
        val hasDigit = password.any { it.isDigit() }
        val hasSymbol = password.any { !it.isLetterOrDigit() }
        if (!hasDigit && !hasSymbol) return "Password must contain a number or a symbol."
        if (password.lowercase() in WORST) {
            return "That password is too common — pick something less guessable."
        }
        return null
    }

    fun isAcceptable(password: String): Boolean = validate(password) == null
}
