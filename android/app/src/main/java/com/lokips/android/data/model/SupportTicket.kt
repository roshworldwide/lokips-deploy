package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/** Mirrors `support_tickets` row + GET /support/tickets/me response. */
@Serializable
data class SupportTicket(
    val id: String,
    val type: SupportTicketType,
    val subject: String,
    val message: String,
    val status: String,   // open / in-progress / resolved / closed — server is free-form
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
