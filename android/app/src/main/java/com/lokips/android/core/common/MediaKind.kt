package com.lokips.android.core.common

/**
 * Is this post a video? ONE rule for every surface that has to decide —
 * the share card, its badge and play button, the inbox label, the Send
 * screen's title and where a tapped share opens.
 *
 * Product rule (Blank 67, P-f), identical on web, iOS and Android, and the same
 * as the server's `VIDEO_SQL` / `effectiveMediaType`: a post is a video when
 * its `mediaType` is "video", OR when it has no `mediaType` at all (posts from
 * before the column) and its first media URL is a video file. The query string
 * and fragment are ignored, so a signed `…/clip.mp4?sig=…` still counts.
 *
 * Testing `mediaType == "video"` alone is what made a legacy clip — which Clips
 * plays and lets you share — arrive in the chat as "Shared a post" with a photo
 * badge, opening a post page instead of the player.
 */
object MediaKind {
    private val VIDEO_FILE = Regex("""\.(mp4|mov|m4v|webm|avi)$""", RegexOption.IGNORE_CASE)

    /**
     * True when [url]'s PATH ends in a video extension. The query and fragment
     * are cut off first, as the server's `effectiveMediaType` does — so
     * `…/clip.mp4?sig=…` counts and `…/photo.jpg?src=clip.mp4` doesn't.
     */
    fun looksLikeVideo(url: String?): Boolean =
        url != null && VIDEO_FILE.containsMatchIn(url.substringBefore('#').substringBefore('?'))

    /**
     * [mediaType] as the server sends it ("video", "image", or absent);
     * [firstMediaUrl] the post's first media item. A stored "image" is never
     * overridden by the URL — only a MISSING type falls back to it.
     */
    fun isVideo(mediaType: String?, firstMediaUrl: String?): Boolean =
        mediaType.equals("video", ignoreCase = true) ||
            (mediaType.isNullOrBlank() && looksLikeVideo(firstMediaUrl))
}
