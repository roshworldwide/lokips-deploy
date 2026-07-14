package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/**
 * Mirrors the reply object returned by `GET /posts/:id/replies` and
 * `POST /posts/:id/replies` in the backend.
 */
@Serializable
data class Reply(
    val id: String,
    val postId: String,
    val parentReplyId: String? = null,
    val userId: String,
    val authorName: String,
    val authorHandle: String,
    val authorAvatar: String? = null,

    val content: String,
    val mentionedUsers: List<String>,

    val isHidden: Boolean = false,
    val hiddenBy: String? = null,

    val timestamp: String,   // ISO8601
    val createdAt: Long,     // Unix ms

    val likes: Int,
    val reposts: Int,
    val saves: Int = 0,
    val isLiked: Boolean = false,
    val isReposted: Boolean = false,
    val isSaved: Boolean = false,
) {
    /**
     * A node in the visual reply tree built by [tree]. Top-level replies are
     * roots; nested replies live under [children]. Used by the post detail view.
     */
    data class Node(
        val reply: Reply,
        val children: List<Node>,
    ) {
        val id: String get() = reply.id
    }

    companion object {
        /**
         * Build a visual tree from a flat reply list using parentReplyId.
         * Returns top-level replies; nested replies live under [Node.children].
         */
        fun tree(replies: List<Reply>): List<Node> {
            val byParent = HashMap<String, MutableList<Reply>>()
            val roots = ArrayList<Reply>()
            for (r in replies) {
                val parent = r.parentReplyId
                if (parent != null) {
                    byParent.getOrPut(parent) { ArrayList() }.add(r)
                } else {
                    roots.add(r)
                }
            }
            fun build(r: Reply): Node {
                val kids = (byParent[r.id] ?: emptyList())
                    .sortedBy { it.createdAt }
                    .map(::build)
                return Node(reply = r, children = kids)
            }
            return roots.sortedBy { it.createdAt }.map(::build)
        }
    }
}

@Serializable
data class ReplyListEnvelope(
    val replies: List<Reply>,
    val nextCursor: String? = null,
)

@Serializable
data class ReplyEnvelope(
    val reply: Reply,
)

@Serializable
data class CreateReplyPayload(
    val content: String,
    val parentReplyId: String? = null,
    val mentionedUsers: List<String>? = null,
)
