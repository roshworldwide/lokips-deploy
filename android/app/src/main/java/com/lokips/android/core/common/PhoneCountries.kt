package com.lokips.android.core.common

/**
 * Phone country for the dial-code picker — port of iOS `PhoneCountry`.
 *
 * NOTE (Phase 1, phone-verify): this is a STARTER set of common countries. The
 * full ~200-country list in `ios/.../Utilities/PhoneCountries.swift` is ported
 * when the PhoneVerify screen lands. Tracked in ANDROID_PROGRESS.md.
 */
data class PhoneCountry(
    val id: String,
    val name: String,
    val code: String,
    val dialCode: String,
    val flag: String,
) {
    companion object {
        val india = PhoneCountry("IN", "India", "IN", "+91", "🇮🇳")

        val all: List<PhoneCountry> = listOf(
            india,
            PhoneCountry("US", "United States", "US", "+1", "🇺🇸"),
            PhoneCountry("GB", "United Kingdom", "GB", "+44", "🇬🇧"),
            PhoneCountry("CA", "Canada", "CA", "+1", "🇨🇦"),
            PhoneCountry("AU", "Australia", "AU", "+61", "🇦🇺"),
            PhoneCountry("DE", "Germany", "DE", "+49", "🇩🇪"),
            PhoneCountry("FR", "France", "FR", "+33", "🇫🇷"),
            PhoneCountry("AE", "United Arab Emirates", "AE", "+971", "🇦🇪"),
            PhoneCountry("SG", "Singapore", "SG", "+65", "🇸🇬"),
            PhoneCountry("JP", "Japan", "JP", "+81", "🇯🇵"),
            PhoneCountry("CN", "China", "CN", "+86", "🇨🇳"),
            PhoneCountry("BR", "Brazil", "BR", "+55", "🇧🇷"),
            PhoneCountry("ZA", "South Africa", "ZA", "+27", "🇿🇦"),
            PhoneCountry("NG", "Nigeria", "NG", "+234", "🇳🇬"),
            PhoneCountry("PK", "Pakistan", "PK", "+92", "🇵🇰"),
            PhoneCountry("BD", "Bangladesh", "BD", "+880", "🇧🇩"),
            PhoneCountry("LK", "Sri Lanka", "LK", "+94", "🇱🇰"),
            PhoneCountry("NP", "Nepal", "NP", "+977", "🇳🇵"),
            PhoneCountry("ID", "Indonesia", "ID", "+62", "🇮🇩"),
            PhoneCountry("MY", "Malaysia", "MY", "+60", "🇲🇾"),
        )
    }
}
