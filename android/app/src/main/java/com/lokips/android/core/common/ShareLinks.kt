package com.lokips.android.core.common

/**
 * Canonical shareable URLs — every share surface routes through here so a
 * shared link always lands on the matching page of the web app.
 *
 * The path shapes are web's `ROUTE_PATHS` (src/lib/index.ts):
 *   profile  /profile/:username     post  /post/:postId
 *   thread   /post/:postId/thread/:replyId
 *   tool     /tool/:id              club  /club/:id
 *
 * Before this, Android shared `lokips.com/@user` and dead `/#/social?post=…`
 * hash shapes (no such routes — the SPA catch-all dumped recipients on the
 * social feed) or bare "Check out …" strings with no URL at all (client
 * 2026-08-16, issue 7). Mirror of iOS `Utilities/ShareLinks.swift`.
 */
object ShareLinks {
    const val BASE = "https://www.lokips.com"

    fun profile(username: String): String = "$BASE/profile/$username"

    fun post(postId: String): String = "$BASE/post/$postId"

    fun replyThread(postId: String, replyId: String): String = "${post(postId)}/thread/$replyId"

    fun tool(idOrSlug: String): String = "$BASE/tool/$idOrSlug"

    fun club(idOrSlug: String): String = "$BASE/club/$idOrSlug"
}
