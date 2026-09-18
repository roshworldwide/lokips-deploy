package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.ServiceBookingBody
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class ServicesRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun book(serviceId: String, form: Map<String, String>) {
        apiCall(json) { api.bookService(ServiceBookingBody(serviceId, form)) }
    }
}
