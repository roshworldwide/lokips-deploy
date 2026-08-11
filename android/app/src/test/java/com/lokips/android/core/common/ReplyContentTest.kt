package com.lokips.android.core.common

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Round-trip contract with the web app's `src/lib/composer/attachments.ts`:
 * build → parse must recover prose, code snippets, and media URLs exactly.
 */
class ReplyContentTest {

    @Test
    fun `plain text passes through untouched`() {
        val parsed = ReplyContent.parse("just a plain reply")
        assertEquals("just a plain reply", parsed.text)
        assertTrue(parsed.images.isEmpty())
        assertTrue(parsed.videos.isEmpty())
        assertTrue(parsed.codeSnippets.isEmpty())
    }

    @Test
    fun `prose + code + image + video round-trips`() {
        val code = ReplyContent.CodeSnippet("kotlin", "fun main() {\n    println(\"hi\")\n}")
        val built = ReplyContent.build(
            text = "Here you go",
            images = listOf("https://cdn.lokips.com/uploads/pic.jpg"),
            videos = listOf("https://cdn.lokips.com/uploads/clip.mp4"),
            codeSnippets = listOf(code),
        )
        // Web format: parts joined by blank lines — prose, code, then media.
        assertEquals(
            "Here you go\n\n```kotlin\nfun main() {\n    println(\"hi\")\n}\n```\n\n" +
                "https://cdn.lokips.com/uploads/pic.jpg\n\nhttps://cdn.lokips.com/uploads/clip.mp4",
            built,
        )

        val parsed = ReplyContent.parse(built)
        assertEquals("Here you go", parsed.text)
        assertEquals(listOf("https://cdn.lokips.com/uploads/pic.jpg"), parsed.images)
        assertEquals(listOf("https://cdn.lokips.com/uploads/clip.mp4"), parsed.videos)
        assertEquals(listOf(code), parsed.codeSnippets)
    }

    @Test
    fun `code containing a fence widens the outer fence and still round-trips`() {
        val tricky = ReplyContent.CodeSnippet("md", "````\nnested\n````")
        val built = ReplyContent.build("", codeSnippets = listOf(tricky))
        assertTrue(built.startsWith("`````md\n"))
        val parsed = ReplyContent.parse(built)
        assertEquals(listOf(tricky), parsed.codeSnippets)
        assertEquals("", parsed.text)
    }

    @Test
    fun `urls inside code blocks are not treated as media`() {
        val built = ReplyContent.build(
            "see snippet",
            codeSnippets = listOf(ReplyContent.CodeSnippet("text", "https://x.com/a.png")),
        )
        val parsed = ReplyContent.parse(built)
        assertTrue(parsed.images.isEmpty())
        assertEquals(1, parsed.codeSnippets.size)
    }

    @Test
    fun `image extensions and video extensions are classified like the web`() {
        for (url in listOf("https://a.b/x.png", "https://a.b/x.jpeg?w=1", "https://a.b/x.webp")) {
            val parsed = ReplyContent.parse(url)
            assertEquals(listOf(url), parsed.images)
        }
        for (url in listOf("https://a.b/x.mp4", "https://a.b/x.mov", "https://a.b/x.webm")) {
            val parsed = ReplyContent.parse(url)
            assertEquals(listOf(url), parsed.videos)
        }
    }
}
