package com.lokips.android.core.common

object ShareLinks {
    const val BASE = "https://www.lokips.com"

    fun profile(username: String): String = "$BASE/profile/$username"

    fun post(postId: String): String = "$BASE/post/$postId"

    fun replyThread(postId: String, replyId: String): String = "${post(postId)}/thread/$replyId"

    fun tool(idOrSlug: String): String = "$BASE/tool/$idOrSlug"

    fun club(idOrSlug: String): String = "$BASE/club/$idOrSlug"
}
