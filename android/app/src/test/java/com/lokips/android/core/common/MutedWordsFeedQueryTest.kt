package com.lokips.android.core.common

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.URLEncoder

/**
 * The muted words ride along with every `GET /feed` so the server leaves those
 * posts out: newline-separated, each trimmed and at most 60 characters, at
 * most 50 of them and at most 3,200 bytes in all.
 */
class MutedWordsFeedQueryTest {
    @Test fun nothing_muted_leaves_the_parameter_off() {
        assertNull(mutedWordsFeedQuery(emptySet()))
        assertNull(mutedWordsFeedQuery(setOf("  ", "")))
    }

    @Test fun words_are_trimmed_and_joined_by_newlines_in_a_stable_order() {
        assertEquals("crypto\nspoilers", mutedWordsFeedQuery(setOf(" spoilers ", "crypto")))
        assertEquals(mutedWordsFeedQuery(listOf("b", "a")), mutedWordsFeedQuery(listOf("a", "b")))
    }

    @Test fun a_long_entry_is_cut_to_60_characters() {
        val long = "x".repeat(59) + "yz"
        assertEquals("x".repeat(59) + "y", mutedWordsFeedQuery(setOf(long)))
    }

    @Test fun a_line_break_inside_an_entry_does_not_split_it() {
        assertEquals("game of thrones", mutedWordsFeedQuery(setOf("game of\nthrones")))
    }

    @Test fun at_most_50_entries_are_sent() {
        val words = (1..80).map { "word%02d".format(it) }.toSet()
        val sent = mutedWordsFeedQuery(words)!!.split("\n")
        assertEquals(50, sent.size)
        assertEquals(sent.distinct(), sent)
    }

    /**
     * Percent-encoded, a Devanagari character takes 9 bytes of the request
     * line. 50 such phrases of 60 characters came to ~22 KB, past the server's
     * 16 KB header limit (a 431, and no Social or Videos feed at all).
     */
    @Test fun long_non_latin_phrases_stop_at_the_byte_budget() {
        val consonants = (0x0915..0x0939).map { it.toChar() }
        val words = (0 until 50).map { i ->
            "${consonants[i % consonants.size]}${consonants[i / consonants.size]}" + "क".repeat(68)
        }

        val value = mutedWordsFeedQuery(words)!!
        val sent = value.split("\n")

        // 60 characters of 3 bytes each, plus a separator: 181 bytes an entry.
        assertEquals(17, sent.size)
        assertTrue(sent.all { it.length == FEED_MUTED_MAX_LENGTH })
        assertEquals(sent.sorted(), sent)
        assertTrue(value.toByteArray(Charsets.UTF_8).size <= FEED_MUTED_MAX_BYTES)
        assertTrue(URLEncoder.encode(value, "UTF-8").length < 10_000)
    }

    @Test fun a_full_list_of_latin_words_still_fits() {
        val words = (1..50).map { "%02d".format(it) + "x".repeat(58) }
        assertEquals(50, mutedWordsFeedQuery(words)!!.split("\n").size)
    }

    /** The cut at 60 lands inside an emoji: the whole emoji goes, not half of it. */
    @Test fun the_cut_never_splits_an_emoji() {
        assertEquals("x".repeat(59), mutedWordsFeedQuery(setOf("x".repeat(59) + "\uD83D\uDE00")))
        val fits = "x".repeat(58) + "\uD83D\uDE00"
        assertEquals(fits, mutedWordsFeedQuery(setOf(fits + "y")))
        val sent = mutedWordsFeedQuery(setOf("\uD83D\uDE00".repeat(40)))!!
        assertEquals(60, sent.length)
        assertEquals(sent, String(sent.toByteArray(Charsets.UTF_8), Charsets.UTF_8))
    }
}
