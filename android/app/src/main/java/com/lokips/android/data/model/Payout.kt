package com.lokips.android.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class Payout(
    val id: String,
    val amount: Int,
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
    val amount: Int,
)

@Serializable
data class BankingDetails(
    val holderName: String,
    val accountNumber: String,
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
