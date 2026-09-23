package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.ServiceBooking
import com.lokips.android.data.model.ServiceBookingBody
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/**
 * `/services/bookings` — port of iOS `ServicesService`. Physical/in-person
 * services (App Store 3.1.5(a)): booked here, paid offline/on contact, so there
 * is no in-app charge.
 */
@Singleton
class ServicesRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun book(serviceId: String, form: Map<String, String>) {
        apiCall(json) { api.bookService(ServiceBookingBody(serviceId, form)) }
    }

    /** The signed-in user's own bookings, newest first. */
    suspend fun myBookings(): List<ServiceBooking> =
        apiCall(json) { api.myServiceBookings().bookings }

    suspend fun booking(id: String): ServiceBooking =
        apiCall(json) { api.serviceBooking(id).booking }
}
