package com.lokips.android.ui.components

import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.model.parseShareRecipients
import com.lokips.android.ui.feature.profile.NAME_RULE_MESSAGE
import com.lokips.android.ui.feature.profile.nameRuleError
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Handoff 27 Oct 2026 items 5, 6 and 10: the seal, badge sizing, the name rule, lenient person rows. */
@RunWith(RobolectricTestRunner::class)
class BadgesTest {

    /** The app's own Json (core/di/AppModule). */
    private val json = Json { ignoreUnknownKeys = true; coerceInputValues = true; explicitNulls = false; isLenient = true }

    @Test
    fun `the seal fills its 24 box, point up and centred`() {
        val b = LokipsSeal.path(24f).getBounds()
        assertTrue(b.left >= 0f && b.top >= 0f && b.right <= 24f && b.bottom <= 24f)
        assertTrue(b.width >= 22.8f && b.height >= 22.8f)
        assertEquals(12f, (b.left + b.right) / 2f, 0.01f)
    }

    @Test
    fun `badge size is the name size times 0_88 to the half dp, never under 13`() {
        assertEquals(24.5f, badgeSizeDp(28f, 1f))
        assertEquals(15f, badgeSizeDp(17f, 1f))
        assertEquals(14f, badgeSizeDp(16f, 1f))
        assertEquals(13f, badgeSizeDp(12f, 1f))
        // Font scale 1.3: the sp → px conversion grows the input, so the badge grows with it.
        assertEquals(18.5f, badgeSizeDp(16f * 1.3f, 1f))
    }

    @Test
    fun `names with tick or badge symbols are refused, plain names pass`() {
        assertEquals(NAME_RULE_MESSAGE, nameRuleError("Riya ✓"))
        assertEquals(NAME_RULE_MESSAGE, nameRuleError("Riya ✔️"))
        assertEquals(NAME_RULE_MESSAGE, nameRuleError("King 👑")) // 👑
        assertNull(nameRuleError("Riya Sharma"))
        assertNull(nameRuleError("Riya 😀")) // 😀 shares a surrogate half with 👑 — must not trip
    }

    @Test
    fun `one bad recipient row never empties the list`() {
        val body = """
            {"recipients":[
              {"id":"a","name":"Aisha","username":"aisha"},
              {"name":"No id","username":"noid"},
              {"id":"c","name":null,"username":"nullname","isVerified":null},
              {"id":"d","name":"Obj plan","username":"objplan","plan":{}},
              {"id":42,"name":"Number id","username":"num","plan":"gold"},
              {"id":"f","name":"Paid","username":"paid","plan":"bureaucrat","isVerified":true}
            ],"nextCursor":null}
        """.trimIndent()
        val page = parseShareRecipients(json.parseToJsonElement(body).jsonObject, json)
        assertEquals(listOf("a", "c", "42", "f"), page.recipients.map { it.id })
        assertEquals(SubscriptionTier.FREE, page.recipients.first { it.id == "42" }.plan)
        assertEquals(SubscriptionTier.BUREAUCRAT, page.recipients.first { it.id == "f" }.plan)
        assertEquals(false, page.recipients.first { it.id == "a" }.isVerified)
        assertNull(page.nextCursor)
    }
}
