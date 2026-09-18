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

@Singleton
class PayoutRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun list(): List<Payout> =
        apiCall(json) { api.myPayouts().payouts }

    suspend fun request(amount: Int): Payout =
        apiCall(json) { api.requestPayout(RequestPayoutPayload(amount)).payout }

    suspend fun banking(): BankingDetails? =
        apiCall(json) { api.banking().banking }

    suspend fun saveBanking(payload: SaveBankingPayload) {
        apiCall(json) { api.saveBanking(payload) }
    }
}
