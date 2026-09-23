package com.lokips.android.core.payments

import android.app.Activity
import com.razorpay.Checkout
import com.razorpay.PaymentData
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import java.lang.ref.WeakReference
import javax.inject.Inject
import javax.inject.Singleton

/**
 * The Activity ↔ repository bridge for Razorpay's native checkout sheet.
 *
 * Razorpay's SDK is callback-and-Activity shaped: `Checkout.open(activity, …)`
 * starts its own Activity and delivers the result to whichever Activity
 * implements `PaymentResultWithDataListener` (here, [com.lokips.android.MainActivity]).
 * Everything else in the payment path is a suspend function, so this singleton
 * parks a [CompletableDeferred] across the hop and hands the result back to the
 * caller of [open].
 *
 * The result is the signed triple `(razorpay_order_id, razorpay_payment_id,
 * razorpay_signature)` that `POST /payments/verify` checks against the API key
 * secret server-side — a client can't forge it, which is why settlement is
 * allowed to trust it (see the backend's PAYMENTS.md).
 */
@Singleton
class RazorpayCheckout @Inject constructor() {

    /** What came back from the sheet. */
    sealed interface Result {
        /** Paid. [signature] is what makes this verifiable server-side. */
        data class Success(
            val paymentId: String,
            val orderId: String?,
            val signature: String?,
        ) : Result

        /** Razorpay reported a real failure (declined card, expired VPA, …). */
        data class Error(val code: Int, val description: String?, val paymentId: String?) : Result

        /** The payer dismissed the sheet. Not an error — nothing to apologise for. */
        data object Cancelled : Result

        /** No foreground Activity to host the sheet, or the SDK refused to open. */
        data class Unavailable(val reason: String) : Result

        /**
         * The sheet went up but never reported back. Money may or may not have
         * moved, so the caller must fall back to the server rather than guess.
         */
        data object Abandoned : Result
    }

    /** Everything the sheet needs. Amount is in paise, exactly as the API sends it. */
    data class Request(
        val keyId: String,
        val providerOrderId: String,
        val amountPaise: Int,
        val currency: String,
        val description: String,
        val prefillEmail: String? = null,
        val prefillContact: String? = null,
    )

    private var hostRef: WeakReference<Activity>? = null
    private var pending: CompletableDeferred<Result>? = null

    /** Called from the host Activity's lifecycle so we always target the live one. */
    fun attach(activity: Activity) {
        hostRef = WeakReference(activity)
    }

    fun detach(activity: Activity) {
        if (hostRef?.get() === activity) hostRef = null
    }

    /**
     * Open the sheet and suspend until the payer finishes, fails, or backs out.
     *
     * Must be awaited from a coroutine tied to a screen that outlives the sheet —
     * the ViewModel scopes that drive the purchase flows all do.
     */
    suspend fun open(request: Request): Result {
        val activity = hostRef?.get()
            ?: return Result.Unavailable("no foreground activity")

        // Only one sheet can be up at a time; a second request while one is
        // pending would orphan the first caller forever.
        pending?.let { return Result.Unavailable("a payment is already in progress") }

        val deferred = CompletableDeferred<Result>()
        pending = deferred

        val opened = withContext(Dispatchers.Main) {
            runCatching {
                Checkout().apply { setKeyID(request.keyId) }.open(activity, request.toOptions())
            }.isSuccess
        }
        if (!opened) {
            pending = null
            return Result.Unavailable("checkout failed to open")
        }

        // Back-pressing the sheet raises `onPaymentError(PAYMENT_CANCELED)`, so
        // the normal paths all report. This bound is for the ones that don't —
        // the SDK's Activity being killed under memory pressure while the payer
        // sits on a bank page, say. Without it the caller's "Buy" spinner would
        // never come back, and `pending` would block every later purchase.
        return withTimeoutOrNull(CHECKOUT_TIMEOUT_MS) { deferred.await() }
            ?: Result.Abandoned.also { pending = null }
    }

    // MARK: - Called by the host Activity's PaymentResultWithDataListener

    fun onPaymentSuccess(paymentId: String?, data: PaymentData?) {
        val id = paymentId ?: data?.paymentId
        complete(
            if (id.isNullOrBlank()) {
                Result.Error(UNKNOWN_ERROR, "payment id missing from the checkout result", null)
            } else {
                Result.Success(paymentId = id, orderId = data?.orderId, signature = data?.signature)
            },
        )
    }

    fun onPaymentError(code: Int, description: String?, data: PaymentData?) {
        complete(
            if (code == PAYMENT_CANCELLED) Result.Cancelled
            else Result.Error(code, description?.let(::readableReason), data?.paymentId),
        )
    }

    private fun complete(result: Result) {
        val deferred = pending ?: return
        pending = null
        deferred.complete(result)
    }

    private fun Request.toOptions(): JSONObject = JSONObject().apply {
        put("name", "Lokips")
        put("description", description)
        put("order_id", providerOrderId)
        put("currency", currency)
        put("amount", amountPaise)
        // Retries are handled by re-running our own order flow, so the sheet
        // shouldn't offer its own — a retry inside it would settle against an
        // order our poll/verify path has already given up on.
        put("retry", JSONObject().put("enabled", false))
        put("send_sms_hash", true)
        put("theme", JSONObject().put("color", LOKIPS_BLUE))
        val prefill = JSONObject()
        prefillEmail?.takeIf { it.isNotBlank() }?.let { prefill.put("email", it) }
        prefillContact?.takeIf { it.isNotBlank() }?.let { prefill.put("contact", it) }
        if (prefill.length() > 0) put("prefill", prefill)
    }

    private companion object {
        /**
         * `Checkout.PAYMENT_CANCELED`. Held as a literal rather than referencing
         * the SDK constant so a rename in a future SDK bump is a behaviour
         * question, not a compile break.
         */
        const val PAYMENT_CANCELLED = 0
        const val UNKNOWN_ERROR = -1
        const val LOKIPS_BLUE = "#1D9BF0"

        /**
         * Long enough for a bank's 3-D Secure page and an SMS OTP, short enough
         * that a lost callback doesn't strand the screen forever.
         */
        const val CHECKOUT_TIMEOUT_MS = 15 * 60 * 1000L

        /**
         * The SDK's `onPaymentError` description is a JSON error envelope, not a
         * sentence. Pull the human-readable half out of it when it is one.
         */
        fun readableReason(raw: String): String =
            runCatching {
                JSONObject(raw).optJSONObject("error")?.optString("description")?.takeIf { it.isNotBlank() }
            }.getOrNull() ?: raw
    }
}
