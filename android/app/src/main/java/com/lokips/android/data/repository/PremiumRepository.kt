package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.OrderResponse
import com.lokips.android.data.model.PremiumStatus
import com.lokips.android.data.model.SubscribePayload
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class PremiumRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun status(): PremiumStatus =
        apiCall(json) { api.premiumStatus() }

    suspend fun subscribe(
        tier: SubscriptionTier,
        plan: String? = null,
        period: String? = null,
    ): OrderResponse =
        apiCall(json) { api.subscribePremium(SubscribePayload(tier, plan, period)) }

    suspend fun cancel() {
        apiCall(json) { api.cancelPremium() }
    }
}
