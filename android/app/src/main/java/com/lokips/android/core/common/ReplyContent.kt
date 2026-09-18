package com.lokips.android.core.common

object ReplyContent {

    data class CodeSnippet(val language: String, val code: String)

    data class Parsed(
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

    fun isVideoUrl(url: String): Boolean =
        VIDEO_EXTENSIONS.containsMatchIn(url) ||
            url.startsWith("data:video/") ||
            url.contains("/video/", ignoreCase = true)

    private fun isMediaUrl(candidate: String): Boolean {
        if (!Regex("^(https?://|/)", RegexOption.IGNORE_CASE).containsMatchIn(candidate)) return false
        if (candidate.any { it.isWhitespace() }) return false
        return MEDIA_EXTENSIONS.containsMatchIn(candidate)
    }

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
            val longest = BACKTICK_RUN.findAll(code).maxOfOrNull { it.value.length } ?: 0
            val fence = "`".repeat(maxOf(3, longest + 1))
            parts.add("$fence$lang\n$code\n$fence")
        }

        (images + videos).filter { it.isNotBlank() }.forEach { parts.add(it) }

        return parts.joinToString("\n\n")
    }

    fun parse(content: String): Parsed {
        val images = mutableListOf<String>()
        val videos = mutableListOf<String>()
        val codeSnippets = mutableListOf<CodeSnippet>()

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
