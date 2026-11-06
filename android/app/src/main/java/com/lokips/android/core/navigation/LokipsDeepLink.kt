package com.lokips.android.core.navigation

import android.net.Uri

/**
 * A lokips.com web URL that this app can open natively.
 *
 * Shared links (see `ShareLinks`) are plain https://lokips.com/... URLs so they
 * unfurl with an Open Graph preview in WhatsApp/iMessage. Until now Android had
 * no intent-filter for that domain at all, so tapping one always bounced out to
 * a browser even with the app installed — the link "worked on web but not on
 * Android". These are the three shapes we claim; everything else on the domain
 * (marketing, settings, help) is deliberately left to the browser rather than
 * captured by an app that has no screen for it.
 */
sealed interface LokipsDeepLink {
    /** `/post/{postId}` */
    data class Post(val postId: String) : LokipsDeepLink

    /** `/tool/{idOrSlug}` — the route accepts either, as does the backend. */
    data class Tool(val idOrSlug: String) : LokipsDeepLink

    /** `/@{username}` */
    data class Profile(val username: String) : LokipsDeepLink

    /**
     * `/invite/{code}` — Refer & User Fest (pack A14).
     *
     * Signed in, this opens the inviter's profile and counts nothing: only a
     * brand-new account can be a referral. Signed out, the code is kept for
     * the sign-up field.
     */
    data class Invite(val code: String) : LokipsDeepLink
}

object LokipsDeepLinks {

    /** Hosts we claim. Keep in sync with the manifest's App Links intent-filter. */
    private val HOSTS = setOf("lokips.com", "www.lokips.com")

    /**
     * Maps an incoming VIEW intent's data to a destination, or null when the URL
     * isn't one we can render natively (the caller should then fall through to a
     * browser rather than swallowing the tap).
     */
    fun parse(uri: Uri?): LokipsDeepLink? {
        if (uri == null) return null
        if (!uri.scheme.equals("https", ignoreCase = true)) return null
        if (uri.host?.lowercase() !in HOSTS) return null

        // Drops empty segments, so a trailing slash or a "//" typo still routes.
        val segments = uri.pathSegments.orEmpty().filter { it.isNotBlank() }
        if (segments.isEmpty()) return null

        return when {
            // "/@christy" arrives as a single segment including the sigil.
            segments[0].startsWith("@") ->
                segments[0].removePrefix("@")
                    .takeIf { it.isNotBlank() }
                    ?.let(LokipsDeepLink::Profile)

            segments.size >= 2 && segments[0].equals("post", ignoreCase = true) ->
                segments[1].takeIf { it.isNotBlank() }?.let(LokipsDeepLink::Post)

            segments.size >= 2 && segments[0].equals("tool", ignoreCase = true) ->
                segments[1].takeIf { it.isNotBlank() }?.let(LokipsDeepLink::Tool)

            segments.size >= 2 && segments[0].equals("invite", ignoreCase = true) ->
                // Codes are lowercase letters and digits (C3); anything else
                // is not one of ours, and is better left to the web page.
                segments[1].lowercase().takeIf { it.isNotBlank() && it.all(Char::isLetterOrDigit) }
                    ?.let(LokipsDeepLink::Invite)

            else -> null
        }
    }
}
