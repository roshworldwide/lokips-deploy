package com.lokips.android.core.auth

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Contract test for the [TokenStore] semantics that SessionManager + the OkHttp
 * AuthInterceptor rely on (empty → null, clear → null, last write wins). The
 * production EncryptedSharedPreferences impl needs a device/keystore and is
 * verified by an instrumented test added in Phase 5; here we validate the
 * interface contract with an in-memory fake.
 */
class TokenStoreContractTest {
    private class InMemoryTokenStore : TokenStore {
        private var value: String? = null
        override fun read(): String? = value?.takeIf { it.isNotEmpty() }
        override fun write(token: String) { value = token }
        override fun clear() { value = null }
    }

    @Test fun write_then_read_returns_token() {
        val store = InMemoryTokenStore()
        store.write("jwt-123")
        assertEquals("jwt-123", store.read())
    }

    @Test fun clear_removes_token() {
        val store = InMemoryTokenStore()
        store.write("jwt-123")
        store.clear()
        assertNull(store.read())
    }

    @Test fun empty_token_reads_as_null() {
        val store = InMemoryTokenStore()
        store.write("")
        assertNull(store.read())
    }

    @Test fun last_write_wins() {
        val store = InMemoryTokenStore()
        store.write("a")
        store.write("b")
        assertEquals("b", store.read())
    }
}
