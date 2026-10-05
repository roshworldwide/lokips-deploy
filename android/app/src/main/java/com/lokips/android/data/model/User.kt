package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/**
 * Mirrors the backend `publicUser(...)` serializer in
 * `backend/src/lib/serializers.ts`. Fields whose default on the backend is
 * "null" are nullable here.
 *
 * Backend sends `joinedDate` as an ISO8601 string AND `createdAt` as a
 * Unix-ms number. We keep both — `joinedDate` for display, `createdAt` for
 * math (e.g., 24-hour grace window).
 *
 * Fields that `publicUser(...)` always sends still carry defaults:
 * `GET /users/:username` returns a TRIMMED user (id/username/name[/avatar] only)
 * when that account has blocked the viewer or is private and the viewer doesn't
 * follow it. Without the defaults those two responses fail to decode.
 */
@Serializable
data class User(
    val id: String,
    val name: String,
    val username: String,
    val email: String = "",
    val bio: String = "",

    val avatar: String? = null,
    val banner: String? = null,

    val type: UserType = UserType.INDIVIDUAL,
    val isVerified: Boolean = false,
    val verifiedAt: Long? = null,
    val isOnboarded: Boolean = false,
    val allowMessages: Boolean = false,

    val emailVerified: Boolean = false,
    val emailVerifiedAt: Long? = null,
    val phone: String? = null,
    val phoneVerified: Boolean = false,

    val joinedDate: String = "", // ISO8601
    val createdAt: Long = 0L,    // Unix ms

    val tagline: String? = null,
    val industry: String? = null,
    val companySize: String? = null,
    val country: String? = null,
    val city: String? = null,
    val address: String? = null,
    val description: String? = null,
    val currentRole: String? = null,
    val professionalCompany: String? = null,
    val companyLink: String? = null,
    val website: String? = null,
    val location: String? = null,

    // migration 023 — pinned post + individual-profile fields.
    /** Post lifted to the top of this profile with the 📌 marker (one at a time). */
    val pinnedPostId: String? = null,
    val birthday: String? = null,
    val skills: List<String> = emptyList(),
    val isPrivate: Boolean? = null,  // optional for backward-compatible decode of cached users

    /** Who may open a DM with this user: "everyone" | "following" | "followers". */
    val whoCanMessage: String? = null,

    /** True when THIS account has blocked the viewer (profile lookups only). */
    val hasBlockedYou: Boolean = false,
    /** True when the VIEWER has blocked this account (profile lookups only). */
    val blockedByMe: Boolean = false,
    /** True when this private account is hidden from the viewer (not a follower). */
    val isLocked: Boolean = false,

    /**
     * Viewer-relative follow state — additive on `GET /users/:username` when the
     * request is signed in (Blank 67, B7). Null when the server didn't say
     * (anonymous, an older server, or any other endpoint), which is the signal
     * to fall back to the session's `followingList`. When present it WINS over
     * that list: the list is a cached snapshot, and trusting it is how a
     * refreshed profile showed "Follow" for someone the viewer follows.
     */
    val isFollowing: Boolean? = null,
    /** The viewer has a pending request to this (private) account. */
    val isFollowRequested: Boolean? = null,
    /** This account follows the viewer. */
    val followsYou: Boolean? = null,

    val subscriptionTier: SubscriptionTier = SubscriptionTier.FREE,
    val subscriptionStartedAt: Long? = null,

    /** "active" | "deactivated" | "pending_deletion". Absent/unknown decodes to "active". */
    val accountStatus: String = "active",
    /** Epoch-ms when the account was deactivated (set for both deactivated + pending_deletion). */
    val deactivatedAt: Long? = null,
    /** Epoch-ms when a pending_deletion account is permanently deleted (31 days after scheduling). */
    val deletionScheduledAt: Long? = null,

    val followers: Int = 0,
    val following: Int = 0,
    val interests: List<String> = emptyList(),
    val followingList: List<String> = emptyList(),
    /** Total posts including reposts. Only set by profile lookups — see `postCountToolbar` on iOS. */
    val postsCount: Int? = null,
    /** The pseudonym this user's anonymous opinions show under. Own record only (`selfUser`). */
    val opinionId: String? = null,

    /**
     * Only set by `GET /users/suggested`: why this account was recommended —
     * `internal` (a Lokips account), `interest` (shared interests) or `random`
     * (fallback fill). Lets the signup screen split the fixed Lokips accounts
     * from the interest-based "Recommended accounts" below them.
     */
    val suggestionReason: String? = null,
) {
    /** Hours since signup (used by the phone-verify 24h grace gate). */
    val hoursSinceSignup: Double
        get() {
            val now = System.currentTimeMillis().toDouble()
            return (now - createdAt.toDouble()) / 1000 / 3600
        }

    /**
     * True if the user must complete phone verification before using the app.
     * Matches the web app's PhoneVerificationBlock gate.
     */
    val mustVerifyPhone: Boolean
        get() = !phoneVerified && hoursSinceSignup >= 24

    /** True while the account is hidden but restorable — either state the login gate must catch. */
    val isDeactivatedOrPendingDeletion: Boolean
        get() = accountStatus == "deactivated" || accountStatus == "pending_deletion"
}

/**
 * Slimmer user shape returned in some embedded contexts (e.g., a notification
 * actor or a club member). Decode-only.
 */
@Serializable
data class UserStub(
    val id: String,
    val name: String,
    val username: String,
    val avatar: String? = null,
    /** Only on DM-thread participants: epoch-ms of their last inbox/thread
     *  fetch — the "delivered" watermark for messages sent TO them. */
    val lastDeliveredAt: Long? = null,
)

/**
 * Most user-returning endpoints wrap the user in `{ user: ... }`. Mirrors the
 * iOS `UserEnvelope` (defined in AuthService.swift, not the Models folder).
 */
@Serializable
data class UserEnvelope(
    val user: User,
)

/**
 * `GET /users/:username`. Same `{ user }` envelope as [UserEnvelope] but the
 * backend ALSO repeats the gate flags at the top level when the profile is
 * withheld — `hasBlockedYou` (that account blocked the viewer) and `isLocked`
 * (private account the viewer doesn't follow). The repository folds them onto
 * the user so call sites read one place.
 */
@Serializable
data class UserProfileEnvelope(
    val user: User,
    val hasBlockedYou: Boolean = false,
    val isLocked: Boolean = false,
)
