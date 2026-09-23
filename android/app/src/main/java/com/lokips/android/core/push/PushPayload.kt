package com.lokips.android.core.push

/**
 * Decoded FCM data payload — the Android parallel of iOS `LokipsPushPayload`.
 * The backend sends the same `{ type, postId, conversationId, actorId }` keys to
 * both APNs and FCM, so post-tap deep-link routing is identical.
 */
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
