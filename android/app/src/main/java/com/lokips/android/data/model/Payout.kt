package com.lokips.android.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** One payout request. Mirrors `GET /payouts/me` row. */
@Serializable
data class Payout(
    val id: String,
    val amount: Int,                 // rupees
    val status: PayoutStatus,
    val requestedAt: Long,
    val completedAt: Long? = null,
    val bankName: String? = null,
    val accountLast4: String? = null,
) {
    @Serializable
    enum class PayoutStatus {
        @SerialName("processing") PROCESSING,
        @SerialName("completed") COMPLETED,
        @SerialName("rejected") REJECTED,
    }
}

@Serializable
data class PayoutListEnvelope(
    val payouts: List<Payout>,
)

@Serializable
data class PayoutEnvelope(
    val payout: Payout,
)

@Serializable
data class RequestPayoutPayload(
    val amount: Int,   // rupees, validated as 100–10_000_000 server-side
)

/**
 * `GET /payouts/banking`. Backend stores the full account number but only
 * returns the last-4 — never serialize the full number to the client.
 */
@Serializable
data class BankingDetails(
    val holderName: String,
    val accountNumber: String,   // Empty for read; populated for write
    val accountLast4: String? = null,
    val ifsc: String,
    val bankName: String,
    val pan: String? = null,
    val upiId: String? = null,
    val verified: Boolean = false,
)

@Serializable
data class BankingEnvelope(
    val banking: BankingDetails? = null,
)

@Serializable
data class SaveBankingPayload(
    val holderName: String,
    val accountNumber: String,
    val ifsc: String,
    val bankName: String,
    val pan: String? = null,
    val upiId: String? = null,
)
