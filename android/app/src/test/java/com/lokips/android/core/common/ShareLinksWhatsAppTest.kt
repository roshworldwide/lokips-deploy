package com.lokips.android.core.common

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment

/**
 * The Send screen's WhatsApp button (Blank 67, P-h): straight to WhatsApp,
 * then WhatsApp Business, then the wa.me link — never a chooser.
 */
@RunWith(RobolectricTestRunner::class)
class ShareLinksWhatsAppTest {

    private val url = "https://lokips.com/post/p_123"

    /** Records launches; packages in [missing] behave as not installed. */
    private class Recorder(base: Context, private val missing: Set<String?>) : ContextWrapper(base) {
        val started = mutableListOf<Intent>()
        override fun startActivity(intent: Intent) {
            if (intent.`package` in missing || (intent.action == Intent.ACTION_VIEW && null in missing)) {
                throw ActivityNotFoundException()
            }
            started += intent
        }
    }

    @Test
    fun `the intents go WhatsApp, WhatsApp Business, then wa me`() {
        val intents = ShareLinks.whatsAppIntents(url)
        assertEquals(listOf(Intent.ACTION_SEND, Intent.ACTION_SEND, Intent.ACTION_VIEW), intents.map { it.action })
        assertEquals(listOf("com.whatsapp", "com.whatsapp.w4b", null), intents.map { it.`package` })
        assertEquals(url, intents[0].getStringExtra(Intent.EXTRA_TEXT))
        assertEquals("text/plain", intents[0].type)
        assertEquals("https://wa.me/?text=https%3A%2F%2Flokips.com%2Fpost%2Fp_123", intents[2].dataString)
    }

    @Test
    fun `WhatsApp installed - it opens directly, no chooser`() {
        val ctx = Recorder(RuntimeEnvironment.getApplication(), missing = emptySet())
        ShareLinks.whatsApp(ctx, url)
        assertEquals(1, ctx.started.size)
        assertEquals("com.whatsapp", ctx.started[0].`package`)
        assertEquals(Intent.ACTION_SEND, ctx.started[0].action)
    }

    @Test
    fun `only WhatsApp Business installed - Business opens`() {
        val ctx = Recorder(RuntimeEnvironment.getApplication(), missing = setOf("com.whatsapp"))
        ShareLinks.whatsApp(ctx, url)
        assertEquals(listOf("com.whatsapp.w4b"), ctx.started.map { it.`package` })
    }

    @Test
    fun `neither installed - the wa me link opens`() {
        val ctx = Recorder(RuntimeEnvironment.getApplication(), missing = setOf("com.whatsapp", "com.whatsapp.w4b"))
        ShareLinks.whatsApp(ctx, url)
        assertEquals(1, ctx.started.size)
        assertNull(ctx.started[0].`package`)
        assertEquals("https://wa.me/?text=https%3A%2F%2Flokips.com%2Fpost%2Fp_123", ctx.started[0].dataString)
    }
}
