package com.lokips.android.core.common

import org.junit.Assert.assertEquals
import org.junit.Test

class ShareLinksTest {

    @Test
    fun `profile uses the profile route, not the old @user shape`() {
        assertEquals("https://www.lokips.com/profile/roshan", ShareLinks.profile("roshan"))
    }

    @Test
    fun `post and reply thread nest like web`() {
        assertEquals("https://www.lokips.com/post/p1", ShareLinks.post("p1"))
        assertEquals("https://www.lokips.com/post/p1/thread/r2", ShareLinks.replyThread("p1", "r2"))
    }

    @Test
    fun `tool and club take id or slug`() {
        assertEquals("https://www.lokips.com/tool/t1", ShareLinks.tool("t1"))
        assertEquals("https://www.lokips.com/club/my-club", ShareLinks.club("my-club"))
    }
}
