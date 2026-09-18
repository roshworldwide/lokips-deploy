package com.lokips.android.data.model

import kotlinx.serialization.Serializable

@Serializable
data class SupportTicket(
    val id: String,
    val type: SupportTicketType,
    val subject: String,
    val message: String,
    val status: String,
    val createdAt: Long,
)

@Serializable
data class SupportTicketListEnvelope(
    val tickets: List<SupportTicket>,
)

@Serializable
data class CreateSupportTicketPayload(
    val type: SupportTicketType,
    val subject: String,
    val message: String,
)

@Serializable
data class RequestCallbackPayload(
    val name: String,
    val phone: String,
    val note: String = "",
)
