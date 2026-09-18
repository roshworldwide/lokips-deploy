package com.lokips.android.store

import android.util.Base64
import com.lokips.android.data.model.User
import kotlinx.serialization.json.Json
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment

@RunWith(RobolectricTestRunner::class)
class MultiAccountSessionTest {

    private val json = Json { ignoreUnknownKeys = true }
    private val store = MultiAccountStore(RuntimeEnvironment.getApplication(), json)

    private fun jwt(expiresInSeconds: Long): String {
        val exp = System.currentTimeMillis() / 1000 + expiresInSeconds
        val payload = Base64.encodeToString(
            """{"sub":"usr_1","exp":$exp}""".toByteArray(),
            Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP,
        )
        return "header.$payload.signature"
    }

    private fun user(id: String) = User(id = id, name = "A", username = "a")

    @After
    fun clear() {
        store.accounts.forEach { store.remove(it.id) }
    }

    @Test
    fun live_only_while_the_token_has_not_expired() {
        assertTrue(store.isSessionLive(jwt(3600)))
        assertFalse(store.isSessionLive(jwt(-1)))
        assertFalse(store.isSessionLive(jwt(30)))
        assertFalse(store.isSessionLive(null))
        assertFalse(store.isSessionLive("not-a-jwt"))
    }

    @Test
    fun blocks_a_second_login_only_while_the_stored_session_is_live() {
        store.upsert(jwt(7 * 24 * 3600), user("usr_live"))
        assertTrue(store.hasLiveSession("usr_live"))

        store.upsert(jwt(-1), user("usr_expired"))
        assertFalse(store.hasLiveSession("usr_expired"))
        assertFalse(store.hasLiveSession("usr_never_seen"))
        assertFalse(store.hasLiveSession(null))
    }

    @Test
    fun expired_row_is_dropped_so_the_switcher_stops_offering_a_dead_session() {
        store.upsert(jwt(3600), user("usr_live"))
        store.upsert(jwt(-5), user("usr_expired"))
        assertEquals(listOf("usr_live"), store.accounts.map { it.id })
        assertNull(store.token("usr_expired"))
    }

    @Test
    fun unreadable_token_stays_listed_but_is_never_a_live_session() {
        store.upsert("opaque-token", user("usr_opaque"))
        assertEquals(listOf("usr_opaque"), store.accounts.map { it.id })
        assertFalse(store.hasLiveSession("usr_opaque"))
    }
}
