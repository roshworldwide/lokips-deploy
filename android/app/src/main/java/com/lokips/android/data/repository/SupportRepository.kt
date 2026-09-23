package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.CreateSupportTicketPayload
import com.lokips.android.data.model.RequestCallbackPayload
import com.lokips.android.data.model.SupportTicket
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/** `/support/` — port of iOS `SupportService`. */
@Singleton
class SupportRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    /** Files a ticket; returns the new ticket id. Public (no auth required). */
    suspend fun fileTicket(payload: CreateSupportTicketPayload): String =
        apiCall(json) { api.fileSupportTicket(payload).id }

    /** Viewer's tickets, newest first. */
    suspend fun myTickets(): List<SupportTicket> =
        apiCall(json) { api.mySupportTickets().tickets }

    suspend fun requestCallback(payload: RequestCallbackPayload) {
        apiCall(json) { api.requestSupportCallback(payload) }
    }
}
