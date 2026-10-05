package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/**
 * Tiny inline response wrappers that the iOS services decode ad-hoc (local
 * `struct R: Decodable { ... }` inside each method). Centralized here so the
 * Retrofit interface + repositories can name a concrete `@Serializable` type.
 * Each maps to exactly one backend JSON shape.
 */

/** `{ ok: true }` — generic ack for void-ish endpoints that still return a body. */
@Serializable
data class OkResponse(val ok: Boolean = true)

/** `POST/DELETE /posts/:id/pin` — the profile's (single) pinned post after the call. */
@Serializable
data class PinResponse(val ok: Boolean = true, val isPinned: Boolean = false, val pinnedPostId: String? = null)

/** `GET /auth/exists` — is this email/username registered? */
@Serializable
data class ExistsResponse(val exists: Boolean = false, val userId: String? = null)

/** `{ id }` — new-row id (tool comment, collaboration is separate, support ticket). */
@Serializable
data class IdResponse(val id: String)

/** `{ count }` — e.g. `GET /notifications/unread-count`. */
@Serializable
data class CountResponse(val count: Int)

/**
 * POST/DELETE `/follows/:id` — `{ ok, isFollowing, pending, followers }`.
 *
 * Following a PRIVATE account doesn't follow it: it files a request, so the
 * answer is `isFollowing: false, pending: true` and the count doesn't move.
 * [followers] is the target's follower count after the call (Blank 67, B7);
 * null from an older server, in which case callers keep their own arithmetic.
 */
@Serializable
data class FollowResponse(
    val isFollowing: Boolean = false,
    val pending: Boolean = false,
    val followers: Int? = null,
)

/**
 * `GET /auth/username-available?username=` — an exact, case-insensitive check
 * against REGISTERED accounts only (a pending signup never holds a name).
 * [reason] is "taken" or "invalid" when unavailable, else null.
 */
@Serializable
data class UsernameAvailabilityResponse(
    val available: Boolean = false,
    val reason: String? = null,
)

/** `{ isLiked }` — POST `/replies/:id/like`. */
@Serializable
data class IsLikedResponse(val isLiked: Boolean)

/** `{ isReposted }` — POST `/replies/:id/repost`. */
@Serializable
data class IsRepostedResponse(val isReposted: Boolean)

/** `{ isSaved }` — POST `/replies/:id/save` (single toggle, like the like/repost ones). */
@Serializable
data class IsSavedResponse(val isSaved: Boolean)

/** `{ isSaved }` — POST `/innovation/ideas/:id/save` (iOS `ToggleSavedResponse`). */
@Serializable
data class ToggleSavedResponse(val isSaved: Boolean)

/** `{ users }` — search / followers / following list shapes. */
@Serializable
data class UserListResponse(val users: List<User>)

/** `{ ok, isBlocked }` — POST/DELETE `/blocks/:userId`. */
@Serializable
data class IsBlockedResponse(val ok: Boolean = true, val isBlocked: Boolean)

/** `{ ok, isMuted }` — POST/DELETE `/mutes/:userId`. */
@Serializable
data class IsMutedResponse(val ok: Boolean = true, val isMuted: Boolean)

/** `{ blocked }` — `GET /blocks`. Rows also carry `createdAt`, which we drop. */
@Serializable
data class BlockedListResponse(val blocked: List<UserStub> = emptyList())

/** `{ muted }` — `GET /mutes`. */
@Serializable
data class MutedListResponse(val muted: List<UserStub> = emptyList())

/** `{ requests }` — `GET /follows/requests` (pending follow requests). */
@Serializable
data class FollowRequestsResponse(val requests: List<User>)

/** `{ views }` — `GET /users/:id/profile-views`. */
@Serializable
data class ProfileViewsResponse(val views: List<ProfileVisit>)

/** `{ companies }` — `GET /companies/mine`. */
@Serializable
data class CompanyListResponse(val companies: List<Company>)

/**
 * `{ conversationId, created }` — POST `/conversations` (iOS
 * `FindOrCreateConversationResponse`). Backend returns created:false if the
 * conversation already existed, created:true if newly created.
 */
@Serializable
data class FindOrCreateConversationResponse(
    val conversationId: String,
    val created: Boolean = false,
)

/** `{ requestId }` — POST `/tools/:id/collaborate` (iOS `CollabRequestResponse`). */
@Serializable
data class CollabRequestResponse(val requestId: String)

/**
 * One profile-view event (iOS `ProfileVisit` in UserService.swift). `ts` is
 * Unix-ms when the view happened; `viewer` may be absent for anonymous views.
 */
@Serializable
data class ProfileVisit(
    val ts: Long,
    val viewer: UserStub? = null,
)
