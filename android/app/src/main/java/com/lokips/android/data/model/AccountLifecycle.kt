package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/**
 * Body for the deactivate / schedule-deletion endpoints — both require the
 * current password re-entered (Apple/Google account-deletion re-auth guidance)
 * and a reason so retention analytics can see WHY users leave.
 */
@Serializable
data class AccountLifecycleActionPayload(
    val password: String,
    val reason: String,
    val reasonOtherText: String? = null,
)

/** POST /users/me/schedule-deletion — the account behaves as deactivated until this date. */
@Serializable
data class DeletionScheduleEnvelope(
    val user: User,
    val deletionScheduledAt: Long,
)

/**
 * `GET /account/status` — the lifecycle state on its own, without re-fetching
 * the whole user. [daysRemaining] is what the "your account is scheduled for
 * deletion" banner counts down; the client used to have no way to know it.
 */
@Serializable
data class AccountStatus(
    /** "active" | "deactivated" | "pending_deletion" — same vocabulary as [User.accountStatus]. */
    val status: String = "active",
    val deactivatedAt: Long? = null,
    val deletionScheduledAt: Long? = null,
    val daysRemaining: Int? = null,
) {
    val isActive: Boolean get() = status == "active"
    val isPendingDeletion: Boolean get() = status == "pending_deletion"
}
