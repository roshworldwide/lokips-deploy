package com.lokips.android.core.common

/**
 * Reply attachment encoding — a faithful port of the web app's
 * `src/lib/composer/attachments.ts`, so replies round-trip between platforms.
 *
 * The reply endpoint body is strict `{content, parentReplyId, mentionedUsers}`,
 * so attachments travel INSIDE `content`:
 *  - code snippets  → markdown fenced blocks  ```lang … ``` (fence widened to
 *    one more backtick than the longest run inside the code)
 *  - images/videos  → the hosted upload URL on a line of its own
 *  - parts joined by BLANK lines: prose first, then code blocks, then media URLs
 */
object ReplyContent {

    data class CodeSnippet(val language: String, val code: String)

    data class Parsed(
        /** The human-written prose, with attachment markup removed. */
        val text: String,
        val images: List<String>,
        val videos: List<String>,
        val codeSnippets: List<CodeSnippet>,
    ) {
        val hasAttachments: Boolean
            get() = images.isNotEmpty() || videos.isNotEmpty() || codeSnippets.isNotEmpty()
    }

    private val MEDIA_EXTENSIONS =
        Regex("\\.(png|jpe?g|gif|webp|avif|bmp|svg|mp4|webm|ogg|mov|m4v)(\\?\\S*)?$", RegexOption.IGNORE_CASE)
    private val VIDEO_EXTENSIONS =
        Regex("\\.(mp4|webm|ogg|mov|m4v)(\\?\\S*)?$", RegexOption.IGNORE_CASE)
    private val FENCED_BLOCK =
        Regex("(`{3,})([\\w+#.-]*)\\n?([\\s\\S]*?)\\1")
    private val BACKTICK_RUN = Regex("`{3,}")

    /**
     * Hosted-upload paths. An object-storage URL doesn't always end in a file
     * extension (Supabase `/storage/v1/object/public/<bucket>/<key>` keys can be
     * bare, and signed URLs push the name behind query params), so an attached
     * image fell through to the prose branch and rendered as the raw link
     * (client 2026-08-16, issue 9). Anything served from one of these upload
     * paths is an attachment this composer produced, so treat it as media.
     */
    private val STORAGE_PATH =
        Regex("/(storage/v\\d+/(object|render)|uploads?|media|attachments)/", RegexOption.IGNORE_CASE)

    fun isVideoUrl(url: String): Boolean =
        VIDEO_EXTENSIONS.containsMatchIn(url) ||
            url.startsWith("data:video/") ||
            url.contains("/video/", ignoreCase = true)

    private fun isMediaUrl(candidate: String): Boolean {
        if (!Regex("^(https?://|/)", RegexOption.IGNORE_CASE).containsMatchIn(candidate)) return false
        if (candidate.any { it.isWhitespace() }) return false
        return MEDIA_EXTENSIONS.containsMatchIn(candidate) || STORAGE_PATH.containsMatchIn(candidate)
    }

    /** Builds the `content` string sent to POST /posts/:id/replies. */
    fun build(
        text: String,
        images: List<String> = emptyList(),
        videos: List<String> = emptyList(),
        codeSnippets: List<CodeSnippet> = emptyList(),
    ): String {
        val parts = mutableListOf<String>()
        val prose = text.trim()
        if (prose.isNotEmpty()) parts.add(prose)

        for (snippet in codeSnippets) {
            val lang = snippet.language.trim()
            val code = snippet.code.trimEnd('\n')
            // If the code itself contains a fence, widen ours so it still closes
            // in the right place (standard markdown behaviour).
            val longest = BACKTICK_RUN.findAll(code).maxOfOrNull { it.value.length } ?: 0
            val fence = "`".repeat(maxOf(3, longest + 1))
            parts.add("$fence$lang\n$code\n$fence")
        }

        (images + videos).filter { it.isNotBlank() }.forEach { parts.add(it) }

        return parts.joinToString("\n\n")
    }

    /** Inverse of [build] — used when rendering a reply. Tolerant: plain text passes through. */
    fun parse(content: String): Parsed {
        val images = mutableListOf<String>()
        val videos = mutableListOf<String>()
        val codeSnippets = mutableListOf<CodeSnippet>()

        // Pull fenced code blocks out first so URLs inside them aren't treated
        // as media. Blank runs left behind are collapsed at the end.
        val withoutCode = FENCED_BLOCK.replace(content) { m ->
            val lang = m.groupValues[2].ifBlank { "text" }.trim()
            codeSnippets.add(CodeSnippet(language = lang, code = m.groupValues[3].removeSuffix("\n")))
            "\n"
        }

        val keptLines = mutableListOf<String>()
        for (line in withoutCode.split("\n")) {
            val trimmed = line.trim()
            if (isMediaUrl(trimmed)) {
                if (isVideoUrl(trimmed)) videos.add(trimmed) else images.add(trimmed)
                continue
            }
            keptLines.add(line)
        }

        val text = keptLines.joinToString("\n").replace(Regex("\n{3,}"), "\n\n").trim()

        return Parsed(text = text, images = images, videos = videos, codeSnippets = codeSnippets)
    }
}
