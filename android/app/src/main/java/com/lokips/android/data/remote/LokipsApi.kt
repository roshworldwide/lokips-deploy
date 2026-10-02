package com.lokips.android.data.remote

import com.lokips.android.data.model.OkResponse
import com.lokips.android.data.model.AccountLifecycleActionPayload
import com.lokips.android.data.model.AdCampaignEnvelope
import com.lokips.android.data.model.AdCampaignListEnvelope
import com.lokips.android.data.model.AdCampaignSummary
import com.lokips.android.data.model.AnalyticsDashboard
import com.lokips.android.data.model.AuthResponse
import com.lokips.android.data.model.BankingEnvelope
import com.lokips.android.data.model.BlockedListResponse
import com.lokips.android.data.model.ClubEnvelope
import com.lokips.android.data.model.ClubListEnvelope
import com.lokips.android.data.model.ClubMemberListEnvelope
import com.lokips.android.data.model.CollabRequestResponse
import com.lokips.android.data.model.CompanyEnvelope
import com.lokips.android.data.model.CompanyListResponse
import com.lokips.android.data.model.ConversationListEnvelope
import com.lokips.android.data.model.CountResponse
import com.lokips.android.data.model.CreateAdCampaignPayload
import com.lokips.android.data.model.CreateClubPayload
import com.lokips.android.data.model.CreateCompanyPayload
import com.lokips.android.data.model.CreateInnovationIdeaPayload
import com.lokips.android.data.model.CreatePostPayload
import com.lokips.android.data.model.CreateReplyPayload
import com.lokips.android.data.model.CreateSupportTicketPayload
import com.lokips.android.data.model.CreateToolPayload
import com.lokips.android.data.model.DeletionScheduleEnvelope
import com.lokips.android.data.model.FindOrCreateConversationResponse
import com.lokips.android.data.model.FollowRequestsResponse
import com.lokips.android.data.model.IdResponse
import com.lokips.android.data.model.InnovationIdeaEnvelope
import com.lokips.android.data.model.InnovationIdeaListEnvelope
import com.lokips.android.data.model.IsBlockedResponse
import com.lokips.android.data.model.IsFollowingResponse
import com.lokips.android.data.model.IsLikedResponse
import com.lokips.android.data.model.IsMutedResponse
import com.lokips.android.data.model.IsRepostedResponse
import com.lokips.android.data.model.IsSavedResponse
import com.lokips.android.data.model.JoinClubResponse
import com.lokips.android.data.model.MessageEnvelope
import com.lokips.android.data.model.MessageListEnvelope
import com.lokips.android.data.model.MutedListResponse
import com.lokips.android.data.model.NotificationListEnvelope
import com.lokips.android.data.model.OrderEnvelope
import com.lokips.android.data.model.OrderResponse
import com.lokips.android.data.model.PayoutEnvelope
import com.lokips.android.data.model.PayoutListEnvelope
import com.lokips.android.data.model.PostEnvelope
import com.lokips.android.data.model.PostListEnvelope
import com.lokips.android.data.model.PremiumStatus
import com.lokips.android.data.model.ProfileViewsResponse
import com.lokips.android.data.model.ReplyEnvelope
import com.lokips.android.data.model.ReplyListEnvelope
import com.lokips.android.data.model.RevenueSummary
import com.lokips.android.data.model.SearchResults
import com.lokips.android.data.model.SupportTicketListEnvelope
import com.lokips.android.data.model.ToolCommentListEnvelope
import com.lokips.android.data.model.ToolEnvelope
import com.lokips.android.data.model.ToolListEnvelope
import com.lokips.android.data.model.ToolVersionEnvelope
import com.lokips.android.data.model.ToolVersionsEnvelope
import com.lokips.android.data.model.ToggleSavedResponse
import com.lokips.android.data.model.UpdateAdCampaignPayload
import com.lokips.android.data.model.UpdateClubPayload
import com.lokips.android.data.model.UpdateCompanyPayload
import com.lokips.android.data.model.UpdatePostPayload
import com.lokips.android.data.model.UpdateProfilePayload
import com.lokips.android.data.model.UpdateToolPayload
import com.lokips.android.data.model.UploadResponse
import com.lokips.android.data.model.UserEnvelope
import com.lokips.android.data.model.UserListResponse
import com.lokips.android.data.model.UserProfileEnvelope
import okhttp3.MultipartBody
import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * The single Retrofit surface for the Lokips backend — a faithful port of the
 * 22 iOS `*Service.swift` files. The configured base URL ends in `/api/v1/`, so
 * **every** path here is relative with NO leading slash (iOS `/auth/login`
 * becomes `@POST("auth/login")`).
 *
 * Methods return `@Serializable` envelope/model types; void endpoints (the
 * backend `{ ok: true }` acks and 204s) return `Response<Unit>`. Repositories
 * wrap each call in `apiCall { ... }`, unwrap the envelope, and adapt list
 * endpoints into `Page<T>`.
 *
 * The OkHttp `AuthInterceptor` attaches `Authorization: Bearer <jwt>` only when
 * a token exists, so `requiresAuth:false` iOS endpoints (signup/login/public
 * GETs) need no special handling here.
 *
 * Request/response payloads that the iOS services define inline live in
 * `com.lokips.android.data.model` (AuthPayloads.kt, Payments.kt, Responses.kt);
 * the resource models + their envelopes are written by the models agent.
 */
interface LokipsApi {

    // ----------------------------------------------------------------------
    // Auth (AuthService.swift) — /auth/* + /users/me participants
    // ----------------------------------------------------------------------

    // Signup no longer creates the account (or returns a token): it reserves the
    // username/email and emails a code. The account is created by
    // `email-verify/confirm`, which is where the session now comes from.
    @POST("auth/signup")
    suspend fun signUp(
        @Body body: com.lokips.android.data.model.SignUpPayload,
    ): com.lokips.android.data.model.SignUpPendingResponse

    /** Does this email/username exist? Pre-password check in the add-account flow. */
    @GET("auth/exists")
    suspend fun authExists(@Query("identifier") identifier: String): com.lokips.android.data.model.ExistsResponse

    @POST("auth/login")
    suspend fun signIn(@Body body: com.lokips.android.data.model.SignInPayload): AuthResponse

    @POST("auth/logout")
    suspend fun signOut(): Response<Unit>

    /** Revoke every session on the account — "sign out everywhere". */
    @POST("auth/logout-all")
    suspend fun signOutEverywhere(): Response<Unit>

    @GET("auth/me")
    suspend fun me(): UserEnvelope

    /**
     * In-place password change for a signed-in user: current password verified,
     * new one set, no OTP round trip and no forced sign-out. The OTP reset flow
     * stays for people who FORGOT the current password.
     */
    @POST("auth/change-password")
    suspend fun changePassword(
        @Body body: com.lokips.android.data.model.ChangePasswordPayload,
    ): Response<Unit>

    @POST("auth/password-reset/request")
    suspend fun requestPasswordReset(
        @Body body: com.lokips.android.data.model.PasswordResetRequestPayload,
    ): Response<Unit>

    @POST("auth/password-reset/confirm-code")
    suspend fun confirmPasswordReset(
        @Body body: com.lokips.android.data.model.PasswordResetConfirmPayload,
    ): Response<Unit>

    @POST("auth/email-verify/request")
    suspend fun requestEmailVerification(
        @Body body: com.lokips.android.data.model.EmailVerifyRequestPayload,
    ): Response<Unit>

    @POST("auth/email-verify/confirm")
    suspend fun confirmEmailVerification(
        @Body body: com.lokips.android.data.model.EmailVerifyConfirmPayload,
    ): com.lokips.android.data.model.EmailVerifyConfirmResponse

    @POST("auth/phone-verify/request")
    suspend fun requestPhoneVerification(
        @Body body: com.lokips.android.data.model.PhoneVerifyRequestPayload,
    ): Response<Unit>

    @POST("auth/phone-verify/confirm")
    suspend fun confirmPhoneVerification(
        @Body body: com.lokips.android.data.model.PhoneVerifyConfirmPayload,
    ): UserEnvelope

    @POST("auth/onboarding")
    suspend fun completeOnboarding(
        @Body body: com.lokips.android.data.model.OnboardingPayload,
    ): UserEnvelope

    @PATCH("users/me")
    suspend fun updateProfile(@Body body: UpdateProfilePayload): UserEnvelope

    // ----------------------------------------------------------------------
    // Users (UserService.swift)
    // ----------------------------------------------------------------------

    @GET("users/{username}")
    suspend fun userByUsername(@Path("username") username: String): UserProfileEnvelope

    @GET("users/search")
    suspend fun searchUsers(
        @Query("q") q: String,
        @Query("limit") limit: Int,
    ): UserListResponse

    /**
     * Who to follow. Falls back to popular/random accounts when there is no
     * personalised signal yet, so the list is never empty. [interests] is
     * comma-separated and only needed at signup, before they are saved.
     */
    @GET("users/suggested")
    suspend fun suggestedUsers(
        @Query("limit") limit: Int,
        @Query("interests") interests: String? = null,
        @Query("context") context: String? = null,
    ): UserListResponse

    @POST("users/me/verify")
    suspend fun selfVerify(): UserEnvelope

    // Account lifecycle (deactivate/delete-with-grace-period/reactivate) — Instagram-
    // style two-tier flow. "Delete" no longer removes the account immediately; it
    // schedules a 31-day grace period during which the account behaves as deactivated,
    // and the backend permanently deletes it via a scheduled job once the grace period
    // elapses. Reactivation happens by signing back in during either window.
    @POST("users/me/deactivate")
    suspend fun deactivateAccount(@Body body: AccountLifecycleActionPayload): UserEnvelope

    @POST("users/me/schedule-deletion")
    suspend fun scheduleAccountDeletion(@Body body: AccountLifecycleActionPayload): DeletionScheduleEnvelope

    /**
     * The lifecycle state on its own, without re-fetching the whole user.
     * `daysRemaining` is what a "scheduled for deletion" banner counts down —
     * the four `users/me` transitions above return the user, but nothing
     * exposed the deadline until this endpoint.
     */
    @GET("account/status")
    suspend fun accountStatus(): com.lokips.android.data.model.AccountStatus

    @POST("users/me/reactivate")
    suspend fun reactivateAccount(): UserEnvelope

    @POST("users/me/cancel-deletion")
    suspend fun cancelAccountDeletion(): UserEnvelope

    @GET("users/{userId}/profile-views")
    suspend fun profileViews(@Path("userId") userId: String): ProfileViewsResponse

    // ----------------------------------------------------------------------
    // Follow (FollowService.swift)
    // ----------------------------------------------------------------------

    @POST("follows/{userId}")
    suspend fun follow(@Path("userId") userId: String): IsFollowingResponse

    @DELETE("follows/{userId}")
    suspend fun unfollow(@Path("userId") userId: String): IsFollowingResponse

    /** Remove a FOLLOWER — drops their follow of the signed-in account. */
    @DELETE("follows/followers/{userId}")
    suspend fun removeFollower(@Path("userId") userId: String): OkResponse

    @GET("users/{userId}/followers")
    suspend fun followers(@Path("userId") userId: String): UserListResponse

    @GET("users/{userId}/following")
    suspend fun following(@Path("userId") userId: String): UserListResponse

    @GET("follows/requests")
    suspend fun pendingFollowRequests(): FollowRequestsResponse

    @POST("follows/{userId}/accept")
    suspend fun acceptFollowRequest(@Path("userId") userId: String): Response<Unit>

    @POST("follows/{userId}/decline")
    suspend fun declineFollowRequest(@Path("userId") userId: String): Response<Unit>

    // ----------------------------------------------------------------------
    // Blocks + mutes — server-side, so a block applies across devices
    // ----------------------------------------------------------------------

    @POST("blocks/{userId}")
    suspend fun block(@Path("userId") userId: String): IsBlockedResponse

    @DELETE("blocks/{userId}")
    suspend fun unblock(@Path("userId") userId: String): IsBlockedResponse

    @GET("blocks")
    suspend fun blockedUsers(): BlockedListResponse

    @POST("mutes/{userId}")
    suspend fun mute(@Path("userId") userId: String): IsMutedResponse

    @DELETE("mutes/{userId}")
    suspend fun unmute(@Path("userId") userId: String): IsMutedResponse

    @GET("mutes")
    suspend fun mutedUsers(): MutedListResponse

    // ----------------------------------------------------------------------
    // Posts + Feeds (PostService.swift)
    // ----------------------------------------------------------------------

    // `contentType` ("social" | "video" | null = everything) filters the
    // personalized feed server-side while keeping its priority ranking
    // (followed → interest-matched → recent). The Videos screen passes "video".
    @GET("feed")
    suspend fun feedForYou(
        @Query("limit") limit: Int,
        @Query("cursor") cursor: String?,
        @Query("contentType") contentType: String? = null,
    ): PostListEnvelope

    @GET("feed/following")
    suspend fun feedFollowing(
        @Query("limit") limit: Int,
        @Query("cursor") cursor: String?,
        @Query("contentType") contentType: String? = null,
    ): PostListEnvelope

    @GET("feed/trending")
    suspend fun feedTrending(
        @Query("limit") limit: Int,
        @Query("cursor") cursor: String?,
    ): PostListEnvelope

    @GET("posts/by-user/{userId}")
    suspend fun postsByUser(
        @Path("userId") userId: String,
        @Query("limit") limit: Int,
        @Query("cursor") cursor: String?,
    ): PostListEnvelope

    @GET("posts/reposts-by-user/{userId}")
    suspend fun repostsByUser(
        @Path("userId") userId: String,
        @Query("limit") limit: Int,
    ): PostListEnvelope

    @GET("posts/by-hashtag/{tag}")
    suspend fun postsByHashtag(
        @Path("tag") tag: String,
        @Query("limit") limit: Int,
    ): PostListEnvelope

    @GET("posts/saved")
    suspend fun savedPosts(
        @Query("limit") limit: Int,
        @Query("cursor") cursor: String?,
    ): PostListEnvelope

    /** The signed-in user's own queued (not-yet-live) posts — Settings/drawer "Scheduled Posts". */
    @GET("posts/scheduled")
    suspend fun scheduledPosts(
        @Query("limit") limit: Int,
        @Query("cursor") cursor: String?,
    ): PostListEnvelope

    @GET("posts/{id}")
    suspend fun fetchPost(@Path("id") id: String): PostEnvelope

    /**
     * The whole thread this post belongs to, head first. Empty when the post
     * stands alone — the post page unrolls the rest rather than making N calls.
     */
    @GET("posts/{id}/thread")
    suspend fun fetchThread(@Path("id") id: String): PostListEnvelope

    /**
     * Cast or change this account's vote. One row per (post, user), so a second
     * vote moves the existing one — the ballot can't be stuffed. Returns the
     * fresh tally so results render without a refetch.
     */
    @POST("posts/{id}/poll/vote")
    suspend fun votePoll(
        @Path("id") id: String,
        @Body body: com.lokips.android.data.model.PollVotePayload,
    ): com.lokips.android.data.model.PollVoteEnvelope

    @POST("posts")
    suspend fun createPost(@Body body: CreatePostPayload): PostEnvelope

    @PATCH("posts/{id}")
    suspend fun updatePost(
        @Path("id") id: String,
        @Body body: UpdatePostPayload,
    ): PostEnvelope

    @DELETE("posts/{id}")
    suspend fun deletePost(@Path("id") id: String): Response<Unit>

    // One pinned post per profile; only the author may pin (users.pinned_post_id).
    @POST("posts/{id}/pin")
    suspend fun pinPost(@Path("id") id: String): com.lokips.android.data.model.PinResponse

    @DELETE("posts/{id}/pin")
    suspend fun unpinPost(@Path("id") id: String): com.lokips.android.data.model.PinResponse

    // Recorded in post_reports for the Lokips moderation team.
    @POST("posts/{id}/report")
    suspend fun reportPost(@Path("id") id: String, @Body body: com.lokips.android.data.model.ReportBody): OkResponse

    @POST("posts/{id}/like")
    suspend fun likePost(@Path("id") id: String): Response<Unit>

    @DELETE("posts/{id}/like")
    suspend fun unlikePost(@Path("id") id: String): Response<Unit>

    @POST("posts/{id}/save")
    suspend fun savePost(@Path("id") id: String): Response<Unit>

    @DELETE("posts/{id}/save")
    suspend fun unsavePost(@Path("id") id: String): Response<Unit>

    @POST("posts/{id}/repost")
    suspend fun repost(@Path("id") id: String): Response<Unit>

    @DELETE("posts/{id}/repost")
    suspend fun unrepost(@Path("id") id: String): Response<Unit>

    @POST("posts/{id}/share")
    suspend fun sharePost(
        @Path("id") id: String,
        @Body body: com.lokips.android.data.model.ShareBody,
    ): Response<Unit>

    @POST("posts/{id}/impression")
    suspend fun logImpression(@Path("id") id: String): Response<Unit>

    // ----------------------------------------------------------------------
    // Replies (ReplyService.swift)
    // ----------------------------------------------------------------------

    // ONE level per call (X.com model): no parent → the post's direct replies;
    // parent=<replyId> → that reply's direct children.
    @GET("posts/{postId}/replies")
    suspend fun replies(
        @Path("postId") postId: String,
        @Query("limit") limit: Int,
        @Query("cursor") cursor: String?,
        @Query("parent") parent: String? = null,
    ): ReplyListEnvelope

    /** A single reply — lets the client open any reply as a full post. */
    @GET("replies/{replyId}")
    suspend fun fetchReply(@Path("replyId") replyId: String): ReplyEnvelope

    @POST("posts/{postId}/replies")
    suspend fun createReply(
        @Path("postId") postId: String,
        @Body body: CreateReplyPayload,
    ): ReplyEnvelope

    @POST("replies/{replyId}/like")
    suspend fun toggleReplyLike(@Path("replyId") replyId: String): IsLikedResponse

    @POST("replies/{replyId}/repost")
    suspend fun toggleReplyRepost(@Path("replyId") replyId: String): IsRepostedResponse

    @POST("replies/{replyId}/save")
    suspend fun toggleReplySave(@Path("replyId") replyId: String): IsSavedResponse

    @POST("replies/{replyId}/hide")
    suspend fun hideReply(@Path("replyId") replyId: String): Response<Unit>

    @DELETE("replies/{replyId}")
    suspend fun deleteReply(@Path("replyId") replyId: String): Response<Unit>

    // ----------------------------------------------------------------------
    // Tools (ToolService.swift)
    // ----------------------------------------------------------------------

    @GET("tools")
    suspend fun listTools(
        @Query("q") query: String?,
        @Query("category") category: String?,
        @Query("ownerId") ownerId: String?,
        @Query("limit") limit: Int,
        @Query("cursor") cursor: String? = null,
    ): ToolListEnvelope

    @GET("tools/saved")
    suspend fun savedTools(): ToolListEnvelope

    @GET("tools/{idOrSlug}")
    suspend fun fetchTool(@Path("idOrSlug") idOrSlug: String): ToolEnvelope

    @POST("tools")
    suspend fun createTool(@Body body: CreateToolPayload): ToolEnvelope

    @PATCH("tools/{id}")
    suspend fun updateTool(
        @Path("id") id: String,
        @Body body: UpdateToolPayload,
    ): ToolEnvelope

    @DELETE("tools/{id}")
    suspend fun deleteTool(@Path("id") id: String): Response<Unit>

    @POST("tools/{id}/like")
    suspend fun likeTool(@Path("id") id: String): Response<Unit>

    @DELETE("tools/{id}/like")
    suspend fun unlikeTool(@Path("id") id: String): Response<Unit>

    @POST("tools/{id}/save")
    suspend fun saveTool(@Path("id") id: String): Response<Unit>

    @DELETE("tools/{id}/save")
    suspend fun unsaveTool(@Path("id") id: String): Response<Unit>

    /** Record a tool view (deduped server-side to one per viewer per hour). */
    @POST("tools/{id}/view")
    suspend fun recordToolView(@Path("id") id: String): com.lokips.android.data.model.ToolViewResponse

    /** Accepted collaborators — public, powers the tool page's Collaborators tab. */
    @GET("tools/{id}/collaborators")
    suspend fun toolCollaborators(@Path("id") id: String): com.lokips.android.data.model.ToolCollaboratorsEnvelope

    @POST("tools/{id}/report")
    suspend fun reportTool(
        @Path("id") id: String,
        @Body body: com.lokips.android.data.model.ReportBody,
    ): Response<Unit>

    @GET("tools/{id}/comments")
    suspend fun toolComments(@Path("id") id: String): ToolCommentListEnvelope

    @POST("tools/{toolId}/comments")
    suspend fun postToolComment(
        @Path("toolId") toolId: String,
        @Body body: com.lokips.android.data.model.ToolCommentBody,
    ): IdResponse

    @POST("tools/{toolId}/collaborate")
    suspend fun requestToolCollaboration(
        @Path("toolId") toolId: String,
        @Body body: com.lokips.android.data.model.CollaborateBody,
    ): CollabRequestResponse

    /**
     * Owner-only: invite someone to collaborate. The mirror image of
     * `collaborate` above, which is someone asking to join. Notifies and
     * pushes to the invitee; re-inviting an existing invite is refused rather
     * than stacking duplicate rows.
     */
    @POST("tools/{toolId}/collaborate/invite")
    suspend fun inviteToolCollaborator(
        @Path("toolId") toolId: String,
        @Body body: com.lokips.android.data.model.InviteCollaboratorPayload,
    ): com.lokips.android.data.model.InviteCollaboratorResponse

    @POST("tools/{toolId}/collaborate/{requestId}/accept")
    suspend fun acceptToolCollaboration(
        @Path("toolId") toolId: String,
        @Path("requestId") requestId: String,
    ): Response<Unit>

    @POST("tools/{toolId}/collaborate/{requestId}/reject")
    suspend fun rejectToolCollaboration(
        @Path("toolId") toolId: String,
        @Path("requestId") requestId: String,
    ): Response<Unit>

    @GET("tools/collaborations/me")
    suspend fun myToolCollaborations(): com.lokips.android.data.model.MyCollaborations

    @GET("tools/{toolId}/versions")
    suspend fun toolVersions(@Path("toolId") toolId: String): ToolVersionsEnvelope

    @POST("tools/{toolId}/versions")
    suspend fun uploadToolVersion(
        @Path("toolId") toolId: String,
        @Body body: com.lokips.android.data.model.UploadVersionBody,
    ): ToolVersionEnvelope

    @POST("tools/{toolId}/versions/{versionId}/approve")
    suspend fun approveToolVersion(
        @Path("toolId") toolId: String,
        @Path("versionId") versionId: String,
    ): Response<Unit>

    @POST("tools/{toolId}/versions/{versionId}/reject")
    suspend fun rejectToolVersion(
        @Path("toolId") toolId: String,
        @Path("versionId") versionId: String,
    ): Response<Unit>

    // ----------------------------------------------------------------------
    // Clubs (ClubService.swift)
    // ----------------------------------------------------------------------

    @GET("clubs")
    suspend fun listClubs(
        @Query("category") category: String?,
        @Query("q") query: String?,
        @Query("limit") limit: Int,
    ): ClubListEnvelope

    @GET("clubs/by-member/{userId}")
    suspend fun clubsByMember(@Path("userId") userId: String): ClubListEnvelope

    @POST("clubs")
    suspend fun createClub(@Body body: CreateClubPayload): ClubEnvelope

    @GET("clubs/{idOrSlug}")
    suspend fun fetchClub(@Path("idOrSlug") idOrSlug: String): ClubEnvelope

    @PATCH("clubs/{id}")
    suspend fun updateClub(
        @Path("id") id: String,
        @Body body: UpdateClubPayload,
    ): ClubEnvelope

    @POST("clubs/{id}/join")
    suspend fun joinClub(@Path("id") id: String): JoinClubResponse

    @POST("clubs/{id}/leave")
    suspend fun leaveClub(@Path("id") id: String): Response<Unit>

    @GET("clubs/{id}/members")
    suspend fun clubMembers(@Path("id") id: String): ClubMemberListEnvelope

    @POST("clubs/{clubId}/members/{userId}/approve")
    suspend fun approveClubMember(
        @Path("clubId") clubId: String,
        @Path("userId") userId: String,
    ): Response<Unit>

    // Marks a pending join request 'declined' (the user may re-request later).
    @POST("clubs/{clubId}/members/{userId}/deny")
    suspend fun denyClubMember(
        @Path("clubId") clubId: String,
        @Path("userId") userId: String,
    ): Response<Unit>

    @POST("clubs/{clubId}/members/{userId}/admin")
    suspend fun promoteClubMemberToAdmin(
        @Path("clubId") clubId: String,
        @Path("userId") userId: String,
    ): Response<Unit>

    @GET("clubs/{id}/posts")
    suspend fun clubPosts(@Path("id") id: String): PostListEnvelope

    @POST("clubs/{clubId}/posts/{postId}/report")
    suspend fun reportClubPost(
        @Path("clubId") clubId: String,
        @Path("postId") postId: String,
        @Body body: com.lokips.android.data.model.ReportBody,
    ): Response<Unit>

    /** Live "is this club name free" — the CreateClub form's inline check. */
    @GET("clubs/availability")
    suspend fun clubNameAvailability(
        @Query("name") name: String,
    ): com.lokips.android.data.model.ClubAvailability

    // ── Club moderation (owner/admin) ──────────────────────────────────────
    // Every call below replaced a client-side placeholder: the old screen
    // mutated its own list and told the admin it had worked, so two admins
    // never saw the same club and nothing survived a reload.

    /** Kick an active member. They may re-join; use ban to prevent that. */
    @DELETE("clubs/{clubId}/members/{userId}")
    suspend fun removeClubMember(
        @Path("clubId") clubId: String,
        @Path("userId") userId: String,
    ): Response<Unit>

    @POST("clubs/{clubId}/members/{userId}/ban")
    suspend fun banClubMember(
        @Path("clubId") clubId: String,
        @Path("userId") userId: String,
        @Body body: com.lokips.android.data.model.ClubBanPayload,
    ): Response<Unit>

    @DELETE("clubs/{clubId}/members/{userId}/ban")
    suspend fun unbanClubMember(
        @Path("clubId") clubId: String,
        @Path("userId") userId: String,
    ): Response<Unit>

    @POST("clubs/{clubId}/members/{userId}/mute")
    suspend fun muteClubMember(
        @Path("clubId") clubId: String,
        @Path("userId") userId: String,
        @Body body: com.lokips.android.data.model.ClubMutePayload,
    ): Response<Unit>

    @DELETE("clubs/{clubId}/members/{userId}/mute")
    suspend fun unmuteClubMember(
        @Path("clubId") clubId: String,
        @Path("userId") userId: String,
    ): Response<Unit>

    /** Demote an admin back to member (owner only). */
    @DELETE("clubs/{clubId}/members/{userId}/admin")
    suspend fun demoteClubAdmin(
        @Path("clubId") clubId: String,
        @Path("userId") userId: String,
    ): Response<Unit>

    /** Hand the club to another active member (owner only). */
    @POST("clubs/{id}/transfer")
    suspend fun transferClubOwnership(
        @Path("id") id: String,
        @Body body: com.lokips.android.data.model.ClubTransferPayload,
    ): Response<Unit>

    /** Owner only; soft-deletes the club's posts too. */
    @DELETE("clubs/{id}")
    suspend fun deleteClub(@Path("id") id: String): Response<Unit>

    @GET("clubs/{id}/announcements")
    suspend fun clubAnnouncements(
        @Path("id") id: String,
    ): com.lokips.android.data.model.ClubAnnouncementListEnvelope

    @POST("clubs/{id}/announcements")
    suspend fun postClubAnnouncement(
        @Path("id") id: String,
        @Body body: com.lokips.android.data.model.ClubAnnouncementPayload,
    ): com.lokips.android.data.model.ClubAnnouncementEnvelope

    @DELETE("clubs/{clubId}/announcements/{announcementId}")
    suspend fun deleteClubAnnouncement(
        @Path("clubId") clubId: String,
        @Path("announcementId") announcementId: String,
    ): Response<Unit>

    /** The admin Reports tab. `status` is open | resolved | all. */
    @GET("clubs/{id}/reports")
    suspend fun clubReports(
        @Path("id") id: String,
        @Query("status") status: String,
        @Query("limit") limit: Int,
    ): com.lokips.android.data.model.ClubReportListEnvelope

    @POST("clubs/{clubId}/reports/{postId}/resolve")
    suspend fun resolveClubReport(
        @Path("clubId") clubId: String,
        @Path("postId") postId: String,
        @Body body: com.lokips.android.data.model.ResolveClubReportPayload,
    ): Response<Unit>

    // ----------------------------------------------------------------------
    // Companies (CompanyService.swift)
    // ----------------------------------------------------------------------

    @POST("companies")
    suspend fun createCompany(@Body body: CreateCompanyPayload): CompanyEnvelope

    @GET("companies/mine")
    suspend fun myCompanies(): CompanyListResponse

    @GET("companies/{id}")
    suspend fun fetchCompany(@Path("id") id: String): CompanyEnvelope

    @PATCH("companies/{id}")
    suspend fun updateCompany(
        @Path("id") id: String,
        @Body body: UpdateCompanyPayload,
    ): CompanyEnvelope

    // ----------------------------------------------------------------------
    // Messages (MessageService.swift)
    // ----------------------------------------------------------------------

    @GET("conversations")
    suspend fun conversations(): ConversationListEnvelope

    @POST("conversations")
    suspend fun findOrCreateConversation(
        @Body body: com.lokips.android.data.model.FindOrCreateConversationBody,
    ): FindOrCreateConversationResponse

    @GET("conversations/{conversationId}/messages")
    suspend fun messages(
        @Path("conversationId") conversationId: String,
        @Query("limit") limit: Int,
        @Query("cursor") cursor: String?,
    ): MessageListEnvelope

    @POST("conversations/{conversationId}/messages")
    suspend fun sendMessage(
        @Path("conversationId") conversationId: String,
        @Body body: com.lokips.android.data.model.SendMessagePayload,
    ): MessageEnvelope

    /**
     * The Send video / Send post "Search people" list (§4), keyset-paginated.
     * Pass the previous page's `nextCursor` to load more; a null one back means
     * the end. Changing [q] invalidates the cursor — the result set differs, so
     * start a fresh scroll or the server rejects it with a 400.
     */
    @GET("share-recipients")
    suspend fun shareRecipients(
        @Query("limit") limit: Int,
        @Query("q") q: String? = null,
        @Query("cursor") cursor: String? = null,
    ): com.lokips.android.data.model.ShareRecipientsEnvelope

    /** Delete a message for me only, or tombstone it for everyone. */
    @POST("conversations/{conversationId}/messages/{messageId}/delete")
    suspend fun deleteMessage(
        @Path("conversationId") conversationId: String,
        @Path("messageId") messageId: String,
        @Body body: com.lokips.android.data.model.DeleteMessageBody,
    ): Response<Unit>

    @POST("conversations/{conversationId}/read")
    suspend fun markConversationRead(
        @Path("conversationId") conversationId: String,
    ): Response<Unit>

    // ----------------------------------------------------------------------
    // Notifications (NotificationService.swift)
    // ----------------------------------------------------------------------

    @GET("notifications")
    suspend fun notifications(
        @Query("filter") filter: String,
        @Query("limit") limit: Int,
        @Query("cursor") cursor: String?,
    ): NotificationListEnvelope

    @GET("notifications/unread-count")
    suspend fun unreadNotificationCount(): CountResponse

    @POST("notifications/{id}/read")
    suspend fun markNotificationRead(@Path("id") id: String): Response<Unit>

    /** Bulk mark-seen — ids the user has actually scrolled into view. */
    @POST("notifications/read")
    suspend fun markNotificationsSeen(@Body body: com.lokips.android.data.model.NotificationSeenBody): OkResponse

    @POST("notifications/read-all")
    suspend fun markAllNotificationsRead(): Response<Unit>

    // ----------------------------------------------------------------------
    // Device tokens (DeviceTokenService.swift)
    // ----------------------------------------------------------------------

    @POST("devices/register")
    suspend fun registerDevice(
        @Body body: com.lokips.android.data.model.RegisterDeviceBody,
    ): Response<Unit>

    @POST("devices/unregister")
    suspend fun unregisterDevice(
        @Body body: com.lokips.android.data.model.UnregisterDeviceBody,
    ): Response<Unit>

    // ----------------------------------------------------------------------
    // Upload (UploadService.swift)
    // ----------------------------------------------------------------------

    @Multipart
    @POST("uploads")
    suspend fun upload(@Part file: MultipartBody.Part): UploadResponse

    // ----------------------------------------------------------------------
    // Web Network media analysis (dev guide: video/image → Grok + OpenAI insight)
    // ----------------------------------------------------------------------

    @Multipart
    @POST("web-network/upload-media")
    suspend fun uploadWebNetworkMedia(
        @Part file: MultipartBody.Part,
    ): com.lokips.android.data.model.UploadMediaResponse

    @POST("web-network/analyze-media")
    suspend fun analyzeWebNetworkMedia(
        @Body body: com.lokips.android.data.model.AnalyzeMediaPayload,
    ): com.lokips.android.data.model.MediaAnalysisResult

    // ----------------------------------------------------------------------
    // Search (SearchService.swift)
    // ----------------------------------------------------------------------

    @GET("search")
    suspend fun search(
        @Query("q") q: String,
        @Query("type") type: String,
        @Query("limit") limit: Int,
    ): SearchResults

    /** Ranked trending hashtags — `{ topics: [{ tag, count }] }`. */
    @GET("trending/topics")
    suspend fun trendingTopics(): com.lokips.android.data.model.TrendingTopicsResponse

    /** Editorial/news posts feed — same Post shape + cursor as the social feed. */
    @GET("posts/news")
    suspend fun newsPosts(
        @Query("limit") limit: Int,
        @Query("cursor") cursor: String?,
    ): PostListEnvelope

    // ----------------------------------------------------------------------
    // Ads (AdService.swift)
    // ----------------------------------------------------------------------

    @GET("ads/campaigns")
    suspend fun myAdCampaigns(): AdCampaignListEnvelope

    @POST("ads/campaigns")
    suspend fun createAdCampaign(@Body body: CreateAdCampaignPayload): AdCampaignEnvelope

    @PATCH("ads/campaigns/{id}")
    suspend fun updateAdCampaign(
        @Path("id") id: String,
        @Body body: UpdateAdCampaignPayload,
    ): AdCampaignEnvelope

    @GET("ads/campaigns/{id}/summary")
    suspend fun adCampaignSummary(@Path("id") id: String): AdCampaignSummary

    // ----------------------------------------------------------------------
    // Analytics (AnalyticsService.swift)
    // ----------------------------------------------------------------------

    @GET("analytics/dashboard")
    suspend fun analyticsDashboard(): AnalyticsDashboard

    @GET("analytics/revenue")
    suspend fun analyticsRevenue(): RevenueSummary

    /** Daily impression buckets, already truncated to UTC midnight server-side. */
    @GET("analytics/impressions")
    suspend fun analyticsImpressions(
        @Query("days") days: Int,
    ): com.lokips.android.data.model.ImpressionSeries

    /** "Best Time to Post" — weekday × hour, descending by engagement score. */
    @GET("analytics/best-time")
    suspend fun analyticsBestTime(
        @Query("days") days: Int,
    ): com.lokips.android.data.model.BestTimeToPost

    /** Who has been viewing my tools; `companies` is the headline list. */
    @GET("analytics/tool-viewers")
    suspend fun analyticsToolViewers(
        @Query("days") days: Int,
    ): com.lokips.android.data.model.ToolViewers

    // ----------------------------------------------------------------------
    // Innovation (InnovationService.swift)
    // ----------------------------------------------------------------------

    @GET("innovation/ideas")
    suspend fun listInnovationIdeas(
        @Query("q") query: String?,
        @Query("limit") limit: Int,
    ): InnovationIdeaListEnvelope

    @POST("innovation/ideas")
    suspend fun createInnovationIdea(
        @Body body: CreateInnovationIdeaPayload,
    ): InnovationIdeaEnvelope

    @POST("innovation/ideas/{id}/save")
    suspend fun toggleInnovationIdeaSaved(@Path("id") id: String): ToggleSavedResponse

    // ----------------------------------------------------------------------
    // Payouts (PayoutService.swift)
    // ----------------------------------------------------------------------

    @GET("payouts/me")
    suspend fun myPayouts(): PayoutListEnvelope

    @POST("payouts/request")
    suspend fun requestPayout(
        @Body body: com.lokips.android.data.model.RequestPayoutPayload,
    ): PayoutEnvelope

    @GET("payouts/banking")
    suspend fun banking(): BankingEnvelope

    @POST("payouts/banking")
    suspend fun saveBanking(
        @Body body: com.lokips.android.data.model.SaveBankingPayload,
    ): Response<Unit>

    // ----------------------------------------------------------------------
    // Premium (PremiumService.swift)
    // ----------------------------------------------------------------------

    @GET("premium/me")
    suspend fun premiumStatus(): PremiumStatus

    @POST("premium/subscribe")
    suspend fun subscribePremium(
        @Body body: com.lokips.android.data.model.SubscribePayload,
    ): OrderResponse

    @POST("premium/cancel")
    suspend fun cancelPremium(): Response<Unit>

    // ----------------------------------------------------------------------
    // Payments — order create, Razorpay settlement, poll
    // ----------------------------------------------------------------------

    /** Whether the gateway is live, so a client knows to open checkout at all. */
    @GET("payments/config")
    suspend fun paymentsConfig(): com.lokips.android.data.model.PaymentsConfig

    @POST("payments/orders")
    suspend fun createPaymentOrder(
        @Body body: com.lokips.android.data.model.CreateOrderBody,
    ): OrderResponse

    @GET("payments/orders/{id}")
    suspend fun fetchPaymentOrder(@Path("id") id: String): OrderEnvelope

    /**
     * Settle from the signed checkout callback. This is the primary settlement
     * path — the webhook is only a backstop for a payer who lost the app
     * mid-payment, so we must not depend on it alone (see backend PAYMENTS.md).
     */
    @POST("payments/verify")
    suspend fun verifyPayment(
        @Body body: com.lokips.android.data.model.VerifyPaymentBody,
    ): com.lokips.android.data.model.VerifyPaymentResponse

    /** Report a declined payment so the order reaches a terminal state now. */
    @POST("payments/failed")
    suspend fun reportPaymentFailed(
        @Body body: com.lokips.android.data.model.PaymentFailedBody,
    ): Response<Unit>

    // ----------------------------------------------------------------------
    // Services bookings (ServicesService.swift)
    // ----------------------------------------------------------------------

    @POST("services/bookings")
    suspend fun bookService(
        @Body body: com.lokips.android.data.model.ServiceBookingBody,
    ): Response<Unit>

    /** The signed-in user's own bookings, newest first. */
    @GET("services/bookings/me")
    suspend fun myServiceBookings(): com.lokips.android.data.model.ServiceBookingListEnvelope

    @GET("services/bookings/{id}")
    suspend fun serviceBooking(
        @Path("id") id: String,
    ): com.lokips.android.data.model.ServiceBookingEnvelope

    // ----------------------------------------------------------------------
    // Support (SupportService.swift)
    // ----------------------------------------------------------------------

    @POST("support/tickets")
    suspend fun fileSupportTicket(
        @Body body: CreateSupportTicketPayload,
    ): IdResponse

    @GET("support/tickets/me")
    suspend fun mySupportTickets(): SupportTicketListEnvelope

    @POST("support/callback")
    suspend fun requestSupportCallback(
        @Body body: com.lokips.android.data.model.RequestCallbackPayload,
    ): Response<Unit>
}
