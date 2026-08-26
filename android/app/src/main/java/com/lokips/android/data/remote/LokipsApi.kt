package com.lokips.android.data.remote

import com.lokips.android.data.model.AccountActionRequest
import com.lokips.android.data.model.AccountActionResponse
import com.lokips.android.data.model.AccountStatusResponse
import com.lokips.android.data.model.OkResponse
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
import com.lokips.android.data.model.CreateJobPayload
import com.lokips.android.data.model.CreatePostPayload
import com.lokips.android.data.model.CreateReplyPayload
import com.lokips.android.data.model.CreateSupportTicketPayload
import com.lokips.android.data.model.CreateToolPayload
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
import com.lokips.android.data.model.JobApplicationListEnvelope
import com.lokips.android.data.model.JobApplicationRowListEnvelope
import com.lokips.android.data.model.JobCredits
import com.lokips.android.data.model.JobEnvelope
import com.lokips.android.data.model.JobListEnvelope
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
import com.lokips.android.data.model.UpdateJobPayload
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

    @GET("auth/me")
    suspend fun me(): UserEnvelope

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

    @DELETE("users/me")
    suspend fun deleteAccount(): Response<Unit>

    // ----------------------------------------------------------------------
    // Account lifecycle (client spec 2026-08-24) — deactivate / delete with a
    // 31-day grace period / restore. Both destructive calls re-confirm the
    // password server-side.
    // ----------------------------------------------------------------------

    @GET("account/status")
    suspend fun accountStatus(): AccountStatusResponse

    @POST("account/deactivate")
    suspend fun deactivateAccount(@Body body: AccountActionRequest): AccountActionResponse

    @POST("account/delete")
    suspend fun scheduleAccountDeletion(@Body body: AccountActionRequest): AccountActionResponse

    @POST("account/reactivate")
    suspend fun reactivateAccount(): AccountActionResponse

    @POST("account/cancel-deletion")
    suspend fun cancelAccountDeletion(): AccountActionResponse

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

    @GET("posts/{id}")
    suspend fun fetchPost(@Path("id") id: String): PostEnvelope

    // The FULL ordered thread containing this post (head first, ASC). Empty
    // `posts` for a non-thread post. Callable with any member's id — the
    // backend resolves the thread from whichever member you pass.
    @GET("posts/{id}/thread")
    suspend fun postThread(@Path("id") id: String): PostListEnvelope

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
    // Jobs (JobService.swift)
    // ----------------------------------------------------------------------

    @GET("jobs")
    suspend fun listJobs(
        @Query("q") query: String?,
        @Query("mode") mode: String?,
        @Query("type") type: String?,
        @Query("publisherId") publisherId: String?,
        @Query("limit") limit: Int,
    ): JobListEnvelope

    @GET("jobs/{id}")
    suspend fun fetchJob(@Path("id") id: String): JobEnvelope

    @POST("jobs")
    suspend fun createJob(@Body body: CreateJobPayload): JobEnvelope

    @PATCH("jobs/{id}")
    suspend fun updateJob(
        @Path("id") id: String,
        @Body body: UpdateJobPayload,
    ): JobEnvelope

    @PATCH("jobs/{jobId}/applications/{applicantId}")
    suspend fun updateJobApplicationStatus(
        @Path("jobId") jobId: String,
        @Path("applicantId") applicantId: String,
        @Body body: com.lokips.android.data.model.UpdateApplicationStatusBody,
    ): Response<Unit>

    @DELETE("jobs/{id}")
    suspend fun deleteJob(@Path("id") id: String): Response<Unit>

    @POST("jobs/{id}/promote")
    suspend fun promoteJob(@Path("id") id: String): Response<Unit>

    @POST("jobs/{id}/apply")
    suspend fun applyToJob(
        @Path("id") id: String,
        @Body body: com.lokips.android.data.model.ApplyJobPayload,
    ): Response<Unit>

    // NOTE: `DELETE jobs/{id}/apply` (withdraw) is deliberately NOT bound. The
    // backend now always answers 409 "Applications cannot be withdrawn once
    // submitted." — deleting the row was the loophole for applying to the same
    // job twice (client 2026-08-11) — so there is no client affordance for it.

    @GET("jobs/{id}/applications")
    suspend fun jobApplications(@Path("id") id: String): JobApplicationRowListEnvelope

    @GET("me/applications")
    suspend fun myJobApplications(): JobApplicationListEnvelope

    @GET("me/job-credits")
    suspend fun jobCredits(): JobCredits

    @POST("me/job-credits/buy")
    suspend fun buyJobCredits(
        @Body body: com.lokips.android.data.model.BuyJobCreditsPayload,
    ): OrderResponse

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
    // Payments (PaymentsService.swift) — order create + poll
    // ----------------------------------------------------------------------

    @POST("payments/orders")
    suspend fun createPaymentOrder(
        @Body body: com.lokips.android.data.model.CreateOrderBody,
    ): OrderResponse

    @GET("payments/orders/{id}")
    suspend fun fetchPaymentOrder(@Path("id") id: String): OrderEnvelope

    // ----------------------------------------------------------------------
    // Services bookings (ServicesService.swift)
    // ----------------------------------------------------------------------

    @POST("services/bookings")
    suspend fun bookService(
        @Body body: com.lokips.android.data.model.ServiceBookingBody,
    ): Response<Unit>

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
