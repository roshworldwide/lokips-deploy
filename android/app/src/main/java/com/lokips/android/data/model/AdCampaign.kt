package com.lokips.android.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class AdCampaign(
    val id: String,
    @SerialName("ownerId") val userId: String,
    val type: AdCampaignType,
    val subType: String? = null,
    val contentId: String? = null,
    val amount: Int,
    val durationDays: Int,
    val goal: AdGoal? = null,
    val websiteUrl: String? = null,
    val status: AdStatus,
    val billing: Billing? = null,
    val createdAt: Long,
) {
    @Serializable
    data class Billing(
        val name: String? = null,
        val email: String? = null,
        val gst: String? = null,
    )
}

@Serializable
data class AdCampaignListEnvelope(
    val campaigns: List<AdCampaign>,
)

@Serializable
data class AdCampaignEnvelope(
    val campaign: AdCampaign,
)

@Serializable
data class CreateAdCampaignPayload(
    val type: AdCampaignType,
    val subType: String? = null,
    val contentId: String? = null,
    val amount: Int,
    val durationDays: Int,
    val goal: AdGoal? = null,
    val websiteUrl: String? = null,
    val billing: AdCampaign.Billing? = null,
    val status: AdStatus = AdStatus.ACTIVE,
)

@Serializable
data class UpdateAdCampaignPayload(
    val amount: Int? = null,
    val durationDays: Int? = null,
    val websiteUrl: String? = null,
    val status: AdStatus? = null,
)

@Serializable
data class AdCampaignSummary(
    val impressions: Int,
    val clicks: Int,
    val ctr: Double,
)
