package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.BankingDetails
import com.lokips.android.data.model.Payout
import com.lokips.android.data.model.RequestPayoutPayload
import com.lokips.android.data.model.SaveBankingPayload
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/** `/payouts/` — port of iOS `PayoutService`. */
@Singleton
class PayoutRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun list(): List<Payout> =
        apiCall(json) { api.myPayouts().payouts }

    /**
     * Request a payout for [amount] (in the smallest currency unit, per the
     * backend). Throws [com.lokips.android.core.network.ApiError.Server] (400)
     * if banking details haven't been saved yet.
     */
    suspend fun request(amount: Int): Payout =
        apiCall(json) { api.requestPayout(RequestPayoutPayload(amount)).payout }

    /** Saved banking details, or null if none on file. */
    suspend fun banking(): BankingDetails? =
        apiCall(json) { api.banking().banking }

    suspend fun saveBanking(payload: SaveBankingPayload) {
        apiCall(json) { api.saveBanking(payload) }
    }
}
