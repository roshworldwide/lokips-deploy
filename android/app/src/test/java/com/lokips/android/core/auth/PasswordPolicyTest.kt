package com.lokips.android.core.auth

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PasswordPolicyTest {

    private val vectors = listOf(
        "short1!" to false,
        "abcdefgh" to false,
        "12345678" to false,
        "password" to false,
        "password123" to false,
        "PASSWORD1" to false,
        "!!!!!!!!" to false,
        "Passw0rd" to false,
        "Correct#Horse4" to true,
        "Lokips#Test7" to true,
        "aaaaaaa1" to true,
    )

    @Test
    fun `matches the server verdict for every vector`() {
        for ((password, expectAccepted) in vectors) {
            val error = PasswordPolicy.validate(password)
            assertEquals(
                "verdict mismatch for \"$password\" (error=$error)",
                expectAccepted,
                error == null,
            )
            assertEquals(expectAccepted, PasswordPolicy.isAcceptable(password))
        }
    }

    @Test
    fun `names the rule that failed rather than a generic message`() {
        assertEquals("Password must be at least 8 characters.", PasswordPolicy.validate("ab1!"))
        assertEquals("Password must contain at least one letter.", PasswordPolicy.validate("12345678"))
        assertEquals("Password must contain a number or a symbol.", PasswordPolicy.validate("abcdefgh"))
        assertEquals(
            "That password is too common — pick something less guessable.",
            PasswordPolicy.validate("password123"),
        )
        assertNull(PasswordPolicy.validate("Correct#Horse4"))
    }
}
