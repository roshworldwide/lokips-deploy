package com.lokips.android.navigation

import android.net.Uri
import com.lokips.android.core.navigation.LokipsDeepLink
import com.lokips.android.core.navigation.LokipsDeepLinks
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Parsing for the lokips.com App Links claimed in AndroidManifest. */
@RunWith(RobolectricTestRunner::class)
class LokipsDeepLinkTest {

    private fun parse(url: String) = LokipsDeepLinks.parse(Uri.parse(url))

    @Test
    fun `parses a shared post link`() {
        assertEquals(LokipsDeepLink.Post("p123"), parse("https://lokips.com/post/p123"))
    }

    @Test
    fun `parses a shared tool link`() {
        assertEquals(LokipsDeepLink.Tool("t456"), parse("https://lokips.com/tool/t456"))
    }

    @Test
    fun `parses a profile link and strips the sigil`() {
        assertEquals(LokipsDeepLink.Profile("christy"), parse("https://lokips.com/@christy"))
    }

    @Test
    fun `accepts the www host`() {
        assertEquals(LokipsDeepLink.Profile("christy"), parse("https://www.lokips.com/@christy"))
    }

    @Test
    fun `ignores trailing slashes and query strings`() {
        assertEquals(LokipsDeepLink.Post("p1"), parse("https://lokips.com/post/p1/?utm_source=wa"))
    }

    @Test
    fun `leaves unclaimed paths to the browser`() {
        assertNull(parse("https://lokips.com/settings"))
        assertNull(parse("https://lokips.com/"))
        // Bare "/post" with no id would otherwise open an empty detail screen.
        assertNull(parse("https://lokips.com/post/"))
    }

    @Test
    fun `rejects other hosts and schemes`() {
        assertNull(parse("https://evil.com/@christy"))
        // A lookalike host must not match on suffix.
        assertNull(parse("https://notlokips.com/@christy"))
        assertNull(parse("http://lokips.com/@christy"))
    }
}
