package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.CreateOrderBody
import com.lokips.android.data.model.OrderResponse
import com.lokips.android.data.remote.LokipsApi
import kotlinx.coroutines.delay
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/**
 * The data + polling half of iOS `PaymentsService` — Razorpay order creation
 * and settlement polling. The native mirror of `src/lib/payments.ts`:
 *   - dev (`PAYMENTS_ENABLED=false`): the order returns already `paid` → resolve
 *     immediately, no checkout UI.
 *   - prod: a hosted Razorpay checkout is opened, then we poll
 *     `GET /payments/orders/:id` every 2s until `paid` / `failed` / timeout. The
 *     poll is the source of truth (entitlements are granted on a verified webhook).
 *
 * The SFSafariViewController presentation is intentionally NOT ported here —
 * see the `TODO(payments-ui)` below. This repo only creates the order and polls.
 */
@Singleton
class PaymentsRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    /** Terminal result of a purchase. Mirrors iOS `PaymentOutcome`. */
    enum class PaymentOutcome { PAID, FAILED, CANCELLED, TIMED_OUT }

    /**
     * Create an order (`POST /payments/orders`) then settle it. Used by ad
     * campaigns, which are activated by paying for them. Network/create errors
     * map to [PaymentOutcome.FAILED] (the iOS `purchase` catches and returns
     * `.failed`).
     */
    suspend fun purchase(kind: String, ref: Map<String, String>): PaymentOutcome {
        val resp = runCatching {
            apiCall(json) { api.createPaymentOrder(CreateOrderBody(kind, ref)) }
        }.getOrNull() ?: return PaymentOutcome.FAILED
        return settle(resp)
    }

    /** Settle an order already created by a purchase endpoint. */
    suspend fun settle(response: OrderResponse): PaymentOutcome {
        when (response.order.status) {
            "paid" -> return PaymentOutcome.PAID    // dev auto-settle → skip checkout
            "failed" -> return PaymentOutcome.FAILED
        }
        // TODO(payments-ui): Chrome Custom Tab to hosted checkout (Phase 4/5).
        // iOS opens SFSafariViewController on the derived /checkout URL here using
        // response.razorpay (keyId/orderId/amount/currency); on Android this will
        // launch a CustomTabsIntent. The poll below remains the settlement oracle.
        return pollUntilSettled(response.order.id)
    }

    /**
     * Poll `GET /payments/orders/:id` every 2s until the order is `paid`/`failed`
     * or [timeoutMs] elapses. Transient fetch failures are ignored between ticks
     * (the iOS poll uses `try?` and keeps going).
     */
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
