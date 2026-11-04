package com.lokips.android.store

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime

/**
 * Item 1, A6.9: "is study mode on right now" must agree with the server's `studyActive`
 * (`backend/src/lib/settings.ts`), or the card says Off while pushes are being held.
 */
class StudyModeTest {
    private val zone = ZoneId.of("Asia/Kolkata")

    /** 2026-11-02 is a Monday. */
    private fun at(day: Int, hour: Int, minute: Int = 0): ZonedDateTime =
        ZonedDateTime.of(2026, 11, day, hour, minute, 0, 0, zone)

    private fun plan(
        scheduleOn: Boolean = true,
        days: Set<Int> = setOf(1, 2, 3, 4, 5),
        from: String = "09:00",
        to: String = "17:00",
        manualForever: Boolean = false,
        manualUntil: Instant? = null,
        skipUntil: Instant? = null,
    ) = StudyMode.Plan(
        scheduleOn = scheduleOn,
        days = days,
        from = StudyMode.parseHhmm(from)!!,
        to = StudyMode.parseHhmm(to)!!,
        manualForever = manualForever,
        manualUntil = manualUntil,
        skipUntil = skipUntil,
    )

    @Test
    fun `off with no schedule and no start now`() {
        assertEquals(StudyMode.Status.Off, StudyMode.status(plan(scheduleOn = false), at(2, 10)))
    }

    @Test
    fun `the schedule is on inside its hours on its days, and merely scheduled outside them`() {
        val p = plan()
        val inside = StudyMode.status(p, at(2, 10)) as StudyMode.Status.On
        assertEquals(at(2, 17).toInstant(), inside.until)
        assertEquals(StudyMode.Status.Scheduled, StudyMode.status(p, at(2, 8)))
        assertEquals(StudyMode.Status.Scheduled, StudyMode.status(p, at(2, 17)))
        // 2026-11-07 is a Saturday, not one of the days.
        assertEquals(StudyMode.Status.Scheduled, StudyMode.status(p, at(7, 10)))
    }

    @Test
    fun `start now holds until its time, or until it is turned off`() {
        val now = at(2, 20)
        val hour = plan(scheduleOn = false, manualUntil = now.plusHours(1).toInstant())
        assertEquals(now.plusHours(1).toInstant(), (StudyMode.status(hour, now) as StudyMode.Status.On).until)
        assertEquals(StudyMode.Status.Off, StudyMode.status(hour, now.plusHours(2)))
        val forever = StudyMode.status(plan(scheduleOn = false, manualForever = true), now) as StudyMode.Status.On
        assertNull(forever.until)
    }

    @Test
    fun `end now inside a period skips it, but never a start now`() {
        val now = at(2, 10)
        val skipped = plan(skipUntil = at(2, 17).toInstant())
        assertEquals(StudyMode.Status.Scheduled, StudyMode.status(skipped, now))
        // The skip is for that period only: the next one runs.
        assertTrue(StudyMode.status(skipped, at(3, 10)) is StudyMode.Status.On)
        val both = StudyMode.status(plan(skipUntil = at(2, 17).toInstant(), manualUntil = at(2, 11).toInstant()), now)
        assertEquals(at(2, 11).toInstant(), (both as StudyMode.Status.On).until)
    }

    @Test
    fun `a period that runs past midnight puts the small hours on the day before`() {
        val night = plan(days = setOf(5), from = "22:00", to = "01:00")
        // Friday 2026-11-06 at 23:00, and Saturday 00:30 still belongs to Friday's period.
        val evening = StudyMode.status(night, at(6, 23)) as StudyMode.Status.On
        assertEquals(at(7, 1).toInstant(), evening.until)
        assertTrue(StudyMode.status(night, at(7, 0, 30)) is StudyMode.Status.On)
        assertEquals(StudyMode.Status.Scheduled, StudyMode.status(night, at(7, 2)))
        // Saturday evening is not a study day.
        assertEquals(StudyMode.Status.Scheduled, StudyMode.status(night, at(7, 23)))
    }

    @Test
    fun `from equal to to is no period at all`() {
        assertNull(StudyMode.periodEnd(plan(from = "09:00", to = "09:00"), at(2, 9)))
    }

    @Test
    fun `times are stored as zero padded 24 hour text, in whole seconds`() {
        assertEquals("09:05", StudyMode.hhmm(LocalTime.of(9, 5)))
        assertNotNull(StudyMode.parseHhmm("23:59"))
        assertNull(StudyMode.parseHhmm("9:00"))
        assertNull(StudyMode.parseHhmm("24:00"))
        assertEquals("2026-11-02T10:00:00Z", StudyMode.iso(Instant.parse("2026-11-02T10:00:00.123456789Z")))
        assertEquals(
            Instant.parse("2026-11-02T11:00:00Z"),
            StudyMode.startUntil(Instant.parse("2026-11-02T10:00:00.9Z"), hours = 1),
        )
        assertNull(StudyMode.startUntil(Instant.now(), hours = null))
    }

    @Test
    fun `days are named the way the summary reads them`() {
        assertEquals("Weekdays", StudyMode.daysLabel(setOf(1, 2, 3, 4, 5)))
        assertEquals("Weekends", StudyMode.daysLabel(setOf(6, 7)))
        assertEquals("Every day", StudyMode.daysLabel((1..7).toSet()))
        assertEquals("Monday", StudyMode.daysLabel(setOf(1)))
        assertEquals("Mon, Wed, Fri", StudyMode.daysLabel(setOf(5, 1, 3)))
    }
}
