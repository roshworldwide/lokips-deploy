package com.lokips.android.data.model

import kotlinx.serialization.Serializable

@Serializable
data class ShareBody(val channel: String? = null)

@Serializable
data class ReportBody(val reason: String? = null)

@Serializable
data class ToolCommentBody(val content: String)

@Serializable
data class CollaborateBody(val message: String? = null)

@Serializable
data class UploadVersionBody(
    val version: String,
    val notes: String? = null,
    val fileUrl: String? = null,
)

@Serializable
data class FindOrCreateConversationBody(val targetUserId: String)

@Serializable
data class RegisterDeviceBody(
    val apnsToken: String,
    val platform: String,
)

@Serializable
data class UnregisterDeviceBody(val apnsToken: String)

@Serializable
data class ServiceBookingBody(
    val serviceId: String,
    val form: Map<String, String>,
)

@Serializable
data class NotificationSeenBody(val ids: List<String>)
