package com.lokips.android.core.common

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri

/**
 * Single source of truth for every "Share" action in the app (Post / Tool /
 * Profile) — link format AND message copy. Before this each screen built its
 * own share text ad hoc (PostActionsBar shared raw post text with no link,
 * ToolDetailScreen shared generic text with no link, ToolsListScreen linked
 * out to the tool's external website instead of its Lokips page, ...) so
 * shared links didn't unfurl with a Lokips preview at all. Client spec
 * (2026-08-14, WhatsApp):
 *   - Post share  → the plain lokips.com link only (the Lokips logo shows up
 *                    via the link's Open Graph preview, not app-side text).
 *   - Tool share  → fixed template below, linking to the tool's Lokips page.
 *   - Profile share → "Join me on Lokips" + the profile link, nothing else.
 *
 * NOTE: the actual Open Graph image/meta tags for these URLs are served by
 * the web deploy when the link is unfurled (WhatsApp/iMessage/etc. fetch the
 * URL, not the app) — that part lives outside this Android repo.
 *
 * As of 2026-08-16 that unfurl is the SITE-WIDE preview, not a per-item one:
 * web's vercel.json rewrites every path to /index.html and there is no
 * crawler/prerender rule, so scrapers always read index.html's static tags
 * (Lokips title + lokips-logo.jpg). The per-page <SEO> component sets og:*
 * from a useEffect, which scrapers never run. Nothing on the Android side can
 * change that — it needs server-side rendering for crawler user-agents.
 */
object ShareLinks {
    private const val BASE = "https://lokips.com"

    /**
     * Deep link to a post. Path-based (not the older `#/social?post=` hash
     * route some screens used) so it matches web's `ROUTE_PATHS.POST_DETAIL`
     * (`/post/:postId`) — the hash fragment is never sent to the server, so it
     * could never get a preview at all (client 2026-08-14).
     */
    fun post(postId: String): String = "$BASE/post/$postId"

    /**
     * A reply opened as its own post (web `/post/:postId/thread/:replyId`).
     * Mirrors iOS `ShareLinks.replyThread` — sharing the plain post link from a
     * reply row dumped recipients at the top of the post instead of on the
     * reply being shared.
     */
    fun replyThread(postId: String, replyId: String): String = "$BASE/post/$postId/thread/$replyId"

    /**
     * A tool's Lokips page (not its external website).
     *
     * Keyed by the tool's ID, NOT its slug. The backend's GET /tools/:id does
     * accept either (`WHERE id = ? OR slug = ?`), so a slug link looked fine in
     * isolation — but web's ToolDetail then re-checks `apiTool.id === id` from
     * the URL before it will render. With a slug in the path that compare is
     * always false, so the page fell through to "not found" while the very same
     * link opened correctly from web, which shares `/tool/${tool.id}`.
     * That mismatch is why Android's shared tool links were dead (2026-08-16).
     */
    fun tool(id: String): String = "$BASE/tool/$id"

    /** A user's public profile page. */
    fun profile(username: String): String = "$BASE/@$username"

    /** An L.Topic's opinion thread (web `/opinions/:slug`). Copied, not shared — web parity. */
    fun opinionTopic(slug: String): String = "$BASE/opinions/$slug"

    /** One opinion inside its thread (web `/opinions/:slug/:opinionId`). */
    fun opinion(slug: String, opinionId: String): String = "$BASE/opinions/$slug/$opinionId"

    /** Tool share copy — fixed template (client spec 2026-08-14). */
    fun toolMessage(name: String, tagline: String, id: String): String =
        "I just discovered this tool on Lokips:\n\n" +
            "🔧 $name\n" +
            "\"$tagline\"\n\n" +
            "Explore it here: ${tool(id)}"

    /** Profile share copy — "Join me" line + link, nothing else (client spec 2026-08-14). */
    fun profileMessage(username: String): String = "Join me on Lokips! ${profile(username)}"

    /** Opens the system share sheet with [text] as plain text. */
    fun send(context: Context, text: String, chooserTitle: String? = null) {
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, text)
        }
        context.startActivity(Intent.createChooser(intent, chooserTitle))
    }

    /**
     * Hand [text] straight to WhatsApp — the Send screen's green button (share
     * spec S1/S18, Blank 67 P-h). No chooser: the button already said
     * WhatsApp. It used to wrap a WhatsApp-only intent in a chooser, which cost
     * a tap, showed an EMPTY sheet without WhatsApp installed and never offered
     * WhatsApp Business. Tries each of [whatsAppIntents] in order.
     */
    fun whatsApp(context: Context, text: String) {
        whatsAppIntents(text).firstOrNull { intent ->
            try {
                context.startActivity(intent)
                true
            } catch (_: ActivityNotFoundException) {
                false
            }
        }
    }

    /**
     * WhatsApp, then WhatsApp Business, then `https://wa.me/?text=…` — which
     * opens either app if one appeared meanwhile, else WhatsApp Web / the
     * store. iOS and web open the same wa.me link.
     */
    internal fun whatsAppIntents(text: String): List<Intent> =
        WHATSAPP_PACKAGES.map { pkg ->
            Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_TEXT, text)
                setPackage(pkg)
            }
        } + Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/?text=" + Uri.encode(text)))

    private val WHATSAPP_PACKAGES = listOf("com.whatsapp", "com.whatsapp.w4b")
}
