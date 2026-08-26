package com.lokips.android.core.auth

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Pins [PasswordPolicy] to the SERVER policy in
 * `backend/src/routes/auth.routes.ts` (assertPasswordPolicy).
 *
 * The three clients each carry their own copy of the rule so a user sees it
 * while typing; the copies are only useful if they agree with the server. These
 * vectors were run against the live API during the 2026-08-24 security audit —
 * the `expectAccepted` column is what the backend actually returned, not what
 * the rule was assumed to do.
 */
class PasswordPolicyTest {

    private val vectors = listOf(
        "short1!" to false,          // under 8
        "abcdefgh" to false,         // no digit or symbol
        "12345678" to false,         // no letter
        "password" to false,         // no digit or symbol
        "password123" to false,      // on the common list
        "PASSWORD1" to false,        // common list is case-insensitive
        "!!!!!!!!" to false,         // no letter
        "Passw0rd" to false,         // on the common list
        "Correct#Horse4" to true,
        "Lokips#Test7" to true,
        "aaaaaaa1" to true,          // dull, but it satisfies every rule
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
