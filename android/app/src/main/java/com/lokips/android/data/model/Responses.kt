package com.lokips.android.data.model

import kotlinx.serialization.Serializable

@Serializable
data class OkResponse(val ok: Boolean = true)

@Serializable
data class PinResponse(val ok: Boolean = true, val isPinned: Boolean = false, val pinnedPostId: String? = null)

@Serializable
data class ExistsResponse(val exists: Boolean = false, val userId: String? = null)

@Serializable
data class IdResponse(val id: String)

@Serializable
data class CountResponse(val count: Int)

@Serializable
data class IsFollowingResponse(val isFollowing: Boolean)

@Serializable
data class IsLikedResponse(val isLiked: Boolean)

@Serializable
data class IsRepostedResponse(val isReposted: Boolean)

@Serializable
data class IsSavedResponse(val isSaved: Boolean)

@Serializable
data class ToggleSavedResponse(val isSaved: Boolean)

@Serializable
data class UserListResponse(val users: List<User>)

@Serializable
data class IsBlockedResponse(val ok: Boolean = true, val isBlocked: Boolean)

@Serializable
data class IsMutedResponse(val ok: Boolean = true, val isMuted: Boolean)

@Serializable
data class BlockedListResponse(val blocked: List<UserStub> = emptyList())

@Serializable
data class MutedListResponse(val muted: List<UserStub> = emptyList())

@Serializable
data class FollowRequestsResponse(val requests: List<User>)

@Serializable
data class ProfileViewsResponse(val views: List<ProfileVisit>)

@Serializable
data class CompanyListResponse(val companies: List<Company>)

@Serializable
data class FindOrCreateConversationResponse(
    val conversationId: String,
    val created: Boolean = false,
)

@Serializable
data class JoinClubResponse(val status: ClubMemberStatus)

@Serializable
data class CollabRequestResponse(val requestId: String)

@Serializable
data class ProfileVisit(
    val ts: Long,
    val viewer: UserStub? = null,
)
