package com.lokips.android.data.model

import kotlinx.serialization.Serializable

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
 * `GET /share-recipients`. [nextCursor] is null on the last page, which is how
 * the list knows to stop asking rather than firing one more request to find out.
 */
@Serializable
data class ShareRecipientsEnvelope(
    val recipients: List<ShareRecipient> = emptyList(),
    val nextCursor: String? = null,
)

/** A page of recipients plus the cursor that continues it. */
data class ShareRecipientPage(
    val recipients: List<ShareRecipient>,
    val nextCursor: String?,
)
