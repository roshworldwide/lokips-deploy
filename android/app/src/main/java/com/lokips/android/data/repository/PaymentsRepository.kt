package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.CreateOrderBody
import com.lokips.android.data.model.OrderResponse
import com.lokips.android.data.remote.LokipsApi
import kotlinx.coroutines.delay
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class PaymentsRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    enum class PaymentOutcome { PAID, FAILED, CANCELLED, TIMED_OUT }

    suspend fun purchase(kind: String, ref: Map<String, String>): PaymentOutcome {
        val resp = runCatching {
            apiCall(json) { api.createPaymentOrder(CreateOrderBody(kind, ref)) }
        }.getOrNull() ?: return PaymentOutcome.FAILED
        return settle(resp)
    }

    suspend fun settle(response: OrderResponse): PaymentOutcome {
        when (response.order.status) {
            "paid" -> return PaymentOutcome.PAID
            "failed" -> return PaymentOutcome.FAILED
        }
        return pollUntilSettled(response.order.id)
    }

    suspend fun pollUntilSettled(orderId: String, timeoutMs: Long = 120_000): PaymentOutcome {
        val deadline = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < deadline) {
            val order = runCatching {
                apiCall(json) { api.fetchPaymentOrder(orderId).order }
            }.getOrNull()
            when (order?.status) {
                "paid" -> return PaymentOutcome.PAID
                "failed" -> return PaymentOutcome.FAILED
            }
            delay(2_000)
        }
        return PaymentOutcome.TIMED_OUT
    }
}
