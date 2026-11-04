package com.lokips.android.ui.feature.support

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The rules the old New-ticket and Request-a-callback screens enforced, now on the one Help & support screen. */
class ContactSectionTest {

    @Test
    fun `a ticket needs a subject of three characters and a message of ten`() {
        assertTrue(ticketReady("Bug", "It crashes on open."))
        assertFalse(ticketReady("Hi", "It crashes on open."))
        assertFalse(ticketReady("Bug", "Too short"))
        // Spaces do not count towards either.
        assertFalse(ticketReady("   a   ", "          "))
    }

    @Test
    fun `a callback needs a name of two and a phone of four`() {
        assertTrue(callbackReady("Al", "1234"))
        assertFalse(callbackReady("A", "1234"))
        assertFalse(callbackReady("Al", "123"))
        assertFalse(callbackReady("  ", "    "))
    }

    @Test
    fun `report a bug is one of the categories, so Report a problem can preselect it`() {
        // Settings' Report a problem opens Help & support with this category chosen.
        assertTrue(com.lokips.android.data.model.SupportTicketType.BUG in TICKET_OPTIONS)
        assertEquals(5, TICKET_OPTIONS.size)
    }
}
