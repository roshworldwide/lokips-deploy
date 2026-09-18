package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.AdCampaign
import com.lokips.android.data.model.AdCampaignSummary
import com.lokips.android.data.model.CreateAdCampaignPayload
import com.lokips.android.data.model.UpdateAdCampaignPayload
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class AdRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun myCampaigns(): List<AdCampaign> =
        apiCall(json) { api.myAdCampaigns().campaigns }

    suspend fun create(payload: CreateAdCampaignPayload): AdCampaign =
        apiCall(json) { api.createAdCampaign(payload).campaign }

    suspend fun update(id: String, payload: UpdateAdCampaignPayload): AdCampaign =
        apiCall(json) { api.updateAdCampaign(id, payload).campaign }

    suspend fun summary(id: String): AdCampaignSummary =
        apiCall(json) { api.adCampaignSummary(id) }
}
