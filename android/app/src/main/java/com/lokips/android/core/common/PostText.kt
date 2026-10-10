package com.lokips.android.core.common

/** One run of post text: plain prose, or a ```lang fenced code block. */
sealed interface PostTextRun {
    data class Text(val text: String) : PostTextRun
    data class Code(val code: String, val lang: String) : PostTextRun
}

private val FENCE = Regex("```([\\w+#.-]*)[^\\S\\n]*\\n?([\\s\\S]*?)```")

/**
 * Splits post text into plain runs and ```lang fenced code blocks, in order —
 * port of web `src/lib/postText.ts` (keep the two in step). An unclosed fence
 * (e.g. a post cut at "Show more") stays plain text.
 */
fun splitFences(content: String): List<PostTextRun> {
    val out = mutableListOf<PostTextRun>()
    var last = 0
    for (m in FENCE.findAll(content)) {
        if (m.range.first > last) out.add(PostTextRun.Text(content.substring(last, m.range.first)))
        out.add(PostTextRun.Code(m.groupValues[2].removeSuffix("\n"), m.groupValues[1]))
        last = m.range.last + 1
    }
    if (last < content.length) out.add(PostTextRun.Text(content.substring(last)))
    return out
}
