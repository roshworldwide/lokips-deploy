package com.lokips.android.data.model

import kotlinx.serialization.Serializable

@Serializable
data class PaymentOrder(
    val id: String,
    val kind: String,
    val amountInr: Int,
    val currency: String,
    val status: String,
)

@Serializable
data class RazorpayHandoff(
    val keyId: String? = null,
    val orderId: String? = null,
    val amount: Int,
    val currency: String,
)

@Serializable
data class OrderResponse(
    val order: PaymentOrder,
    val razorpay: RazorpayHandoff? = null,
)

@Serializable
data class OrderEnvelope(
    val order: PaymentOrder,
)

@Serializable
data class CreateOrderBody(
    val kind: String,
    val ref: Map<String, String> = emptyMap(),
)
