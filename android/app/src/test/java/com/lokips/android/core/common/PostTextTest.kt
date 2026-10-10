package com.lokips.android.core.common

import org.junit.Assert.assertEquals
import org.junit.Test

/** Same cases as web `src/lib/postText.test.ts`. */
class PostTextTest {

    @Test
    fun `pulls lang blocks out of post text, in order`() {
        assertEquals(
            listOf(
                PostTextRun.Text("Test android 1\n"),
                PostTextRun.Code("#include <stdio.h>\nint main() {}", "c"),
                PostTextRun.Text("\nafter"),
            ),
            splitFences("Test android 1\n```c\n#include <stdio.h>\nint main() {}\n```\nafter"),
        )
    }

    @Test
    fun `leaves plain text and an unclosed fence alone`() {
        assertEquals(listOf(PostTextRun.Text("just #news and `inline`")), splitFences("just #news and `inline`"))
        assertEquals(
            listOf(PostTextRun.Text("cut at show more ```py\nprint(1)")),
            splitFences("cut at show more ```py\nprint(1)"),
        )
    }
}
