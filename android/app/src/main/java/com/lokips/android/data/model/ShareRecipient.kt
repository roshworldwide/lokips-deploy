package com.lokips.android.data.model

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/**
 * One row in the Send video / Send post "Search people" list.
 *
 * Spec: "Lokips — Send video & inbox share (v2)", §4. The backend has already
 * applied the eligibility rules (block, `allow_messages`, `is_private`,
 * `who_can_message`) and ordered followers first, so the client renders this
 * list as given — it must not re-filter or re-sort, or it will disagree with
 * the send API about who can be messaged.
 *
 * Port of iOS `ShareRecipient.swift`; keep the two in step.
 */
@Serializable
data class ShareRecipient(
    val id: String,
    val name: String = "",
    val username: String = "",
    val avatar: String? = null,
    val isVerified: Boolean = false,
    /** Plan badge after the seal. Missing, null or unknown ("gold") decodes to FREE. */
    val plan: SubscriptionTier = SubscriptionTier.FREE,
    /**
     * True when this person follows the sender. §4 puts those first; the flag
     * rides along so the list can group "Followers" without a second request.
     */
    val followsMe: Boolean = false,
    /**
     * Present only for a bot while the badge setting is on — the backend omits
     * these entirely rather than sending false/null, so both stay nullable.
     */
    val isBot: Boolean? = null,
    val botLabel: String? = null,
)

/**
 * A page of `GET /share-recipients` plus the cursor that continues it. [nextCursor]
 * is null on the last page, which is how the list knows to stop asking.
 */
data class ShareRecipientPage(
    val recipients: List<ShareRecipient>,
    val nextCursor: String?,
)

/**
 * Decodes `GET /share-recipients` one row at a time, so one person the model
 * can't read (no id, a `plan` that's an object…) is skipped instead of failing
 * the whole list — the bug that left iOS's New message list empty (handoff
 * 27 Oct 2026, item 10). A row without an id or username is dropped too.
 */
fun parseShareRecipients(root: JsonObject, json: Json): ShareRecipientPage {
    val rows = root["recipients"] as? JsonArray ?: JsonArray(emptyList())
    val recipients = rows.mapNotNull { row ->
        runCatching { json.decodeFromJsonElement(ShareRecipient.serializer(), row) }.getOrNull()
            ?.takeIf { it.id.isNotBlank() && it.username.isNotBlank() }
    }
    val cursor = (root["nextCursor"] as? JsonPrimitive)?.takeIf { it !is JsonNull }?.content
    return ShareRecipientPage(recipients, cursor)
}
