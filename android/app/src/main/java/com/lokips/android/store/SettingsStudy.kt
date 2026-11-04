package com.lokips.android.store

import java.time.Instant
import java.time.LocalTime
import java.time.ZonedDateTime
import java.time.temporal.ChronoUnit

/**
 * Study mode's rules (handoff item 1, A6.9), pure: no store, no Android, so the
 * test can run them over a fixed clock.
 *
 * It mirrors what the server enforces (`studyActive` in `backend/src/lib/settings.ts`),
 * because the card must say "On" exactly when pushes are being held:
 *
 *  - a **Start now** (`study.manual_until` a future time, or `"forever"`) is on;
 *  - otherwise, with the schedule on, the scheduled hours are on — unless
 *    `study.skip_until` is still in the future (**End now** inside a scheduled
 *    period sends the end of that period there);
 *  - From equal to To is no period at all; To earlier than From runs past midnight,
 *    the small hours belonging to the day before.
 */
internal object StudyMode {
    class Plan(
        val scheduleOn: Boolean,
        /** ISO weekdays, 1 (Monday) to 7. */
        val days: Set<Int>,
        val from: LocalTime,
        val to: LocalTime,
        val manualForever: Boolean,
        val manualUntil: Instant?,
        val skipUntil: Instant?,
    )

    sealed interface Status {
        data object Off : Status

        /** The schedule is on but its hours are not running now. */
        data object Scheduled : Status

        /**
         * [until] is null for "until I turn it off". [manualUntil] says a Start now is running,
         * and [periodEnd] that a scheduled period is (and when it ends), so End now knows what to clear.
         */
        data class On(val until: Instant?, val manualUntil: Boolean, val periodEnd: Instant?) : Status
    }

    /** The end of the scheduled period that contains [now], ignoring any skip; null outside every period. */
    fun periodEnd(plan: Plan, now: ZonedDateTime): ZonedDateTime? {
        if (!plan.scheduleOn || plan.days.isEmpty() || plan.from == plan.to) return null
        val today = now.dayOfWeek.value
        val yesterday = if (today == 1) 7 else today - 1
        val clock = now.toLocalTime()
        return if (plan.from.isBefore(plan.to)) {
            if (today in plan.days && !clock.isBefore(plan.from) && clock.isBefore(plan.to)) {
                now.toLocalDate().atTime(plan.to).atZone(now.zone)
            } else {
                null
            }
        } else {
            when {
                today in plan.days && !clock.isBefore(plan.from) ->
                    now.toLocalDate().plusDays(1).atTime(plan.to).atZone(now.zone)
                yesterday in plan.days && clock.isBefore(plan.to) ->
                    now.toLocalDate().atTime(plan.to).atZone(now.zone)
                else -> null
            }
        }
    }

    fun status(plan: Plan, now: ZonedDateTime): Status {
        val at = now.toInstant()
        val manualOn = plan.manualForever || plan.manualUntil?.isAfter(at) == true
        val period = periodEnd(plan, now)?.toInstant()
        val skipped = plan.skipUntil?.isAfter(at) == true
        val scheduledOn = period != null && !skipped
        return when {
            manualOn || scheduledOn -> {
                val until = when {
                    plan.manualForever -> null
                    manualOn && scheduledOn -> maxOf(plan.manualUntil!!, period!!)
                    manualOn -> plan.manualUntil
                    else -> period
                }
                Status.On(until = until, manualUntil = manualOn, periodEnd = if (scheduledOn) period else null)
            }
            plan.scheduleOn -> Status.Scheduled
            else -> Status.Off
        }
    }

    /** What Start now stores: `null` is "until I turn it off" (sent as `"forever"`). Whole seconds, which the server's time format requires. */
    fun startUntil(now: Instant, hours: Int?): Instant? =
        hours?.let { now.plus(it.toLong(), ChronoUnit.HOURS).truncatedTo(ChronoUnit.SECONDS) }

    /** ISO time as the server's format wants it: whole seconds and a `Z`. */
    fun iso(at: Instant): String = at.truncatedTo(ChronoUnit.SECONDS).toString()

    /** "09:00": the zero-padded 24 hour form the server stores. */
    fun hhmm(t: LocalTime): String =
        t.hour.toString().padStart(2, '0') + ":" + t.minute.toString().padStart(2, '0')

    /** "HH:mm" or null when it isn't one. */
    fun parseHhmm(s: String?): LocalTime? {
        val m = s?.let { Regex("^([01]\\d|2[0-3]):([0-5]\\d)$").matchEntire(it) } ?: return null
        return LocalTime.of(m.groupValues[1].toInt(), m.groupValues[2].toInt())
    }

    private val SHORT = listOf("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
    val LONG = listOf("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")

    /** "Weekdays", "Weekends", "Every day", or the days by name ("Mon, Wed, Fri"). */
    fun daysLabel(days: Set<Int>): String {
        val d = days.filter { it in 1..7 }.toSortedSet()
        return when {
            d.size == 7 -> "Every day"
            d == setOf(1, 2, 3, 4, 5) -> "Weekdays"
            d == setOf(6, 7) -> "Weekends"
            d.size == 1 -> LONG[d.first() - 1]
            else -> d.joinToString(", ") { SHORT[it - 1] }
        }
    }
}
