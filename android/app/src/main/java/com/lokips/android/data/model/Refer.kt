package com.lokips.android.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * Refer & User Fest — the `/v1/refer*` contract (Lokips_Refer_Android pack,
 * Part C, 4 Nov 2026).
 *
 * **Every field has a default.** The pack's own post-mortem is the reason: on
 * iOS a single required field missing from one response emptied a whole list.
 * The server here is new, so a response that is a field short must still
 * decode — a missing `gifts` is an empty box, not a crash.
 *
 * **The app decides nothing.** Who counts, whether a gift can be claimed and
 * which gift is given are all the server's (Part C). `canClaim` and `reason`
 * are displayed, never computed; the end date is `ended`, not the phone's
 * clock, because a phone's clock is user-settable and this one gates a prize.
 */

/** A gift in a campaign's list, and the thing a claim comes back with. */
@Serializable
data class ReferGiftDto(
    val id: String = "",
    val name: String = "",
    val detail: String? = null,
    /** `image`, `letter` (blue "D") or `letter_dark` (ink "D" on the Diwali page). */
    val mark: String = "image",
    val imageUrl: String? = null,
    /** 0..1. Ordering only — what is *shown* is [chanceLabel], which the server words. */
    val chance: Double = 0.0,
    /** Null when out of stock; the row then reads "Out of stock". */
    val chanceLabel: String? = null,
    val available: Boolean = true,
)

/** One of the five friends, or one of the ten likers. */
@Serializable
data class ReferPersonDto(
    val userId: String = "",
    val name: String = "",
    val handle: String = "",
    val avatarUrl: String? = null,
)

/** What came out of the box. */
@Serializable
data class ReferClaimDto(
    val id: String = "",
    val gift: ReferGiftDto? = null,
    val claimedAt: String? = null,
    /** A12's delivery line, worded by the server (it knows the masked email and the plan date). */
    val deliveryNote: String? = null,
    /** `sending`, `sent` or `active`. */
    val status: String? = null,
)

// ── Hub (GET /v1/refer) ─────────────────────────────────────────────────────

@Serializable
data class ReferHubJoiningDto(
    val joined: Int = 0,
    val followed: Int = 0,
    val target: Int = 5,
    val canClaim: Boolean = false,
    val claim: ReferClaimDto? = null,
    val gifts: List<ReferGiftDto> = emptyList(),
)

@Serializable
data class ReferHubDiwaliDto(
    /** False once the campaign has ended for someone who did not claim: the card goes. */
    val visible: Boolean = false,
    val endsAt: String? = null,
    val hasUpload: Boolean = false,
    val likes: Int = 0,
    val target: Int = 10,
    val canClaim: Boolean = false,
    val claim: ReferClaimDto? = null,
    val gifts: List<ReferGiftDto> = emptyList(),
)

@Serializable
data class ReferHubFestDto(val comingSoon: Boolean = true)

@Serializable
data class ReferHubDto(
    val firstName: String? = null,
    val joining: ReferHubJoiningDto = ReferHubJoiningDto(),
    /** Null is the same as `visible: false` — the pack allows the server either. */
    val diwali: ReferHubDiwaliDto? = null,
    val fest: ReferHubFestDto = ReferHubFestDto(),
)

// ── Joining gift (GET /v1/refer/joining) ────────────────────────────────────

@Serializable
data class ReferJoiningDto(
    val inviteCode: String? = null,
    val inviteUrl: String? = null,
    val target: Int = 5,
    val joined: List<ReferPersonDto> = emptyList(),
    val followed: List<ReferPersonDto> = emptyList(),
    val gifts: List<ReferGiftDto> = emptyList(),
    val canClaim: Boolean = false,
    /** Why not, in the server's words. Shown under the disabled button. */
    val reason: String? = null,
    val claim: ReferClaimDto? = null,
)

// ── Diwali Gift (GET /v1/refer/diwali) ──────────────────────────────────────

@Serializable
data class ReferUploadDto(
    val id: String = "",
    val name: String = "",
    /** `tool`, `agent` or `project`. */
    val kind: String = "tool",
    val url: String? = null,
)

@Serializable
data class ReferDiwaliDto(
    val startsAt: String? = null,
    val endsAt: String? = null,
    val ended: Boolean = false,
    /** Null when the user has nothing published yet. */
    val upload: ReferUploadDto? = null,
    val likes: List<ReferPersonDto> = emptyList(),
    val target: Int = 10,
    val gifts: List<ReferGiftDto> = emptyList(),
    val canClaim: Boolean = false,
    val reason: String? = null,
    val claim: ReferClaimDto? = null,
)

// ── Invites (GET /v1/invites/{code}) ────────────────────────────────────────

@Serializable
data class ReferInviterDto(
    val userId: String = "",
    val firstName: String? = null,
    val name: String = "",
    val handle: String = "",
    val avatarUrl: String? = null,
)

@Serializable
data class ReferInviteDto(val inviter: ReferInviterDto? = null)

// ── Device check (POST /v1/refer/device) ────────────────────────────────────

/**
 * C4. Android sends the Play Integrity verdict plus a stable per-phone hash;
 * the server answers 204 whether or not the check passed, and never says which
 * — telling the app would tell a farm exactly what to defeat.
 */
@Serializable
data class ReferDeviceBody(
    val platform: String = "android",
    val integrityToken: String? = null,
    @SerialName("androidIdHash") val androidIdHash: String? = null,
)
