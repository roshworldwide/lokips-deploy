package com.lokips.android.core.common

import kotlin.random.Random

/**
 * Client-side stand-in for feed personalization. The backend has no per-user
 * ranking yet, so `GET /feed` returns the exact same post order to every device
 * — two people scrolling "For You" at the same time would otherwise see a
 * byte-identical feed.
 *
 * A fetched page is shuffled OUTRIGHT: any post can land in any position
 * (client 2026-08-16). Two earlier attempts kept the server's recency order
 * partly intact and both read as "the same feed again" — a fixed-window shuffle
 * (`chunked(4).flatMap { it.shuffled() }`) pinned each post inside its own block
 * of four so positions 0-3 always held the same four posts, and a bounded-drift
 * sort still kept everything within a few slots of where it started. Neither
 * changed the feed enough to feel different.
 *
 * The trade-off is deliberate and worth stating: post order no longer carries
 * any recency signal within a page, so the newest post is as likely to sit at
 * the bottom as the top. Ordering becomes the backend's job once real ranking
 * lands, and this whole object goes away then.
 *
 * Applied once per fetched page, not per recomposition/render, so the list
 * doesn't visibly reshuffle itself while the user is looking at it.
 */
object FeedShuffle {
    /**
     * Returns [items] in a fully random order. Every input appears exactly once;
     * an empty or single-item list is a no-op. [random] is injectable so tests
     * can pin the outcome.
     */
    fun <T> apply(items: List<T>, random: Random = Random.Default): List<T> {
        if (items.size <= 1) return items
        return items.shuffled(random)
    }
}
