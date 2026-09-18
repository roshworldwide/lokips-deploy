package com.lokips.android.core.push

data class PushPayload(
    val type: String,
    val postId: String? = null,
    val conversationId: String? = null,
    val actorId: String? = null,
) {
    companion object {
        fun from(data: Map<String, String>): PushPayload? {
            val type = data["type"] ?: return null
            return PushPayload(
                type = type,
                postId = data["postId"],
                conversationId = data["conversationId"],
                actorId = data["actorId"],
            )
        }
    }
}
