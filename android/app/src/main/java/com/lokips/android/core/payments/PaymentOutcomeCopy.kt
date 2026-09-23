package com.lokips.android.core.payments

import com.lokips.android.data.repository.PaymentsRepository.PaymentOutcome

/**
 * What to tell the payer about an unsuccessful purchase, so every surface says
 * the same thing.
 *
 * `null` means say nothing at all — either it worked (the screen has its own
 * confirmation) or the payer closed the sheet themselves, and apologising for a
 * deliberate cancellation is noise.
 *
 * [PaymentOutcome.TIMED_OUT] deliberately claims neither success nor failure:
 * the money may well have moved and the webhook may still settle it, so the one
 * thing we must not do is tell the payer it failed.
 */
fun PaymentOutcome.userMessage(): String? = when (this) {
    PaymentOutcome.PAID -> null
    PaymentOutcome.CANCELLED -> null
    PaymentOutcome.FAILED -> "Payment not completed"
    PaymentOutcome.TIMED_OUT ->
        "We couldn't confirm your payment yet. If you were charged it'll be applied automatically."
}
