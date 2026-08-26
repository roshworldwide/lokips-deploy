package com.lokips.android.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * Account lifecycle — deactivate / scheduled deletion / restore
 * (client spec 2026-08-24). Mirrors the account endpoints.
 */

/** Body for both destructive actions: password re-confirmation + a reason. */
@Serializable
data class AccountActionRequest(
    val password: String,
    val reason: String,
    val reasonOtherText: String? = null,
)

@Serializable
data class AccountStatusResponse(
    val status: String = "active",
    val deactivatedAt: Long? = null,
    val deletionScheduledAt: Long? = null,
    val daysRemaining: Int? = null,
)

@Serializable
data class AccountActionResponse(
    val success: Boolean = false,
    val message: String? = null,
    @SerialName("deletionScheduledAt") val deletionScheduledAt: Long? = null,
)

/**
 * Reasons offered before each action. The stored VALUES match web and iOS, so
 * the retention analytics read the same regardless of where someone left from.
 */
object AccountLeaveReasons {
    val deactivate: List<Pair<String, String>> = listOf(
        "taking_break" to "Just taking a break",
        "too_many_notifications" to "Too many notifications",
        "privacy" to "Privacy concerns",
        "not_working" to "Something isn't working properly",
        "alternative" to "Found a similar service I prefer",
        "other" to "Other",
    )

    val delete: List<Pair<String, String>> = listOf(
        "privacy" to "I have privacy concerns",
        "no_value" to "I'm not getting value",
        "too_many_accounts" to "I have too many accounts",
        "no_people" to "I couldn't find people I know",
        "not_working" to "Something isn't working properly",
        "start_fresh" to "I want to start fresh with a new account",
        "other" to "Other",
    )
}
