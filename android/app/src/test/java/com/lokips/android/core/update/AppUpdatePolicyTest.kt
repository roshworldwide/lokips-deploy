package com.lokips.android.core.update

import com.lokips.android.core.update.AppUpdatePolicy.Kind
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The two decisions behind the update dialog are pure precisely so they can be
 * checked without Play Services: may the person say "Not now", and which Play flow
 * does Update start.
 */
class AppUpdatePolicyTest {

    @Test
    fun `an ordinary update can be put off`() {
        assertFalse(AppUpdatePolicy.mustUpdate(priority = 0, stalenessDays = 0))
        assertFalse(AppUpdatePolicy.mustUpdate(priority = 1, stalenessDays = 3))
    }

    @Test
    fun `a release marked critical cannot be put off`() {
        assertTrue(AppUpdatePolicy.mustUpdate(priority = AppUpdatePolicy.BLOCKING_PRIORITY, stalenessDays = 0))
        assertFalse(AppUpdatePolicy.mustUpdate(priority = AppUpdatePolicy.BLOCKING_PRIORITY - 1, stalenessDays = 0))
    }

    @Test
    fun `a build left behind for a week cannot be put off, whatever its priority`() {
        assertTrue(AppUpdatePolicy.mustUpdate(priority = 0, stalenessDays = AppUpdatePolicy.BLOCKING_STALENESS_DAYS))
        assertFalse(AppUpdatePolicy.mustUpdate(priority = 0, stalenessDays = AppUpdatePolicy.BLOCKING_STALENESS_DAYS - 1))
    }

    @Test
    fun `unknown staleness reads as fresh`() {
        // Play omits clientVersionStalenessDays for a release it has not tracked long
        // enough. That must not read as stale, and it must not read as a crash.
        assertFalse(AppUpdatePolicy.mustUpdate(priority = 0, stalenessDays = null))
    }

    @Test
    fun `update prefers the one-go in-app flow`() {
        assertEquals(Kind.IMMEDIATE, AppUpdatePolicy.flow(immediateAllowed = true, flexibleAllowed = true))
        assertEquals(Kind.IMMEDIATE, AppUpdatePolicy.flow(immediateAllowed = true, flexibleAllowed = false))
    }

    @Test
    fun `falls back to the background flow when play refuses the in-app one`() {
        assertEquals(Kind.FLEXIBLE, AppUpdatePolicy.flow(immediateAllowed = false, flexibleAllowed = true))
    }

    @Test
    fun `with neither flow allowed the caller opens the store page`() {
        assertNull(AppUpdatePolicy.flow(immediateAllowed = false, flexibleAllowed = false))
    }
}
