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
import com.lokips.android.data.model.CollabRequestResponse
import com.lokips.android.data.model.CompanyEnvelope
import com.lokips.android.data.model.CompanyListResponse
import com.lokips.android.data.model.ConversationListEnvelope
import com.lokips.android.data.model.CountResponse
import com.lokips.android.data.model.CreateAdCampaignPayload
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
import retrofit2.http.Header
import retrofit2.http.Headers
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
    suspend fun signIn(@Body body: com.lokips.android.data.model.SignInPayload): com.lokips.android.data.model.LoginAnswerDto

    /** The code step of a two-step login; [signIn] answered a `challengeId` instead of a session. */
    @POST("auth/login/two-step")
    suspend fun signInTwoStep(@Body body: com.lokips.android.data.model.TwoStepLoginBody): AuthResponse

    /** Public. `{ passkeys: Boolean }` — whether the login screen offers "Log in with a passkey". */
    @GET("auth/config")
    suspend fun authConfig(): com.lokips.android.data.model.AuthConfigDto

    /** Public. WebAuthn request options (a discoverable credential: no username needed). */
    @POST("auth/passkey/options")
    suspend fun passkeyLoginOptions(): kotlinx.serialization.json.JsonElement

    /** Public. The body is Credential Manager's `authenticationResponseJson`, passed through untouched. */
    @POST("auth/passkey")
    suspend fun passkeySignIn(@Body body: kotlinx.serialization.json.JsonElement): AuthResponse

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
    // (followed → interest-matched → recent). The Clips screen passes "video".
    // `since` (a previous batch's `servedAt`) puts the posts that went live
    // after it first — the "N new posts" pill's refresh.
    @GET("feed")
    suspend fun feedForYou(
        @Query("limit") limit: Int,
        @Query("cursor") cursor: String?,
        @Query("contentType") contentType: String? = null,
        @Query("since") since: Long? = null,
    ): PostListEnvelope

    /** How many unseen posts went live after [since] (a batch's `servedAt`), plus up to three authors. */
    @GET("feed/new")
    suspend fun feedNewPosts(
        @Query("since") since: Long,
        @Query("contentType") contentType: String? = null,
    ): com.lokips.android.data.model.NewPostsResponse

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

    /** The GIF picker's default grid. The backend proxies GIPHY; 503 when it has no key. */
    @GET("gifs/trending")
    suspend fun gifsTrending(@Query("offset") offset: Int): com.lokips.android.data.model.GifPage

    @GET("gifs/search")
    suspend fun gifsSearch(
        @Query("q") q: String,
        @Query("offset") offset: Int,
    ): com.lokips.android.data.model.GifPage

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
    ): kotlinx.serialization.json.JsonObject // decoded row by row — parseShareRecipients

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

    /** Typing / recording heartbeat (backend messageExtras.routes.ts): `state` typing | recording | idle. */
    @POST("conversations/{conversationId}/activity")
    suspend fun postActivity(
        @Path("conversationId") conversationId: String,
        @Body body: com.lokips.android.data.model.ActivityPayload,
    ): Response<Unit>

    // Messages v2 (backend messageExtras.routes.ts; handoff 27 Oct 2026, items 2 and 4).

    @POST("messages/uploads")
    suspend fun messageUploadTicket(
        @Body body: com.lokips.android.data.model.UploadTicketPayload,
    ): com.lokips.android.data.model.UploadTicket

    /** The ticket's signed URL (our own API; the signature is the auth). Streams, so a 200 MB video never sits in memory. */
    @PUT
    suspend fun putMessageUpload(
        @retrofit2.http.Url url: String,
        @Body body: okhttp3.RequestBody,
    ): Response<Unit>

    /** 409 while the file is being scanned, 410 once removed for safety. */
    @retrofit2.http.Streaming
    @GET("conversations/{conversationId}/messages/{messageId}/file")
    suspend fun messageFile(
        @Path("conversationId") conversationId: String,
        @Path("messageId") messageId: String,
    ): Response<okhttp3.ResponseBody>

    @retrofit2.http.Streaming
    @GET("conversations/{conversationId}/messages/{messageId}/voice")
    suspend fun messageVoice(
        @Path("conversationId") conversationId: String,
        @Path("messageId") messageId: String,
    ): Response<okhttp3.ResponseBody>

    /** The caller's whole choice, replacing any earlier one; an empty list withdraws it. */
    @POST("conversations/{conversationId}/messages/{messageId}/poll/votes")
    suspend fun votePoll(
        @Path("conversationId") conversationId: String,
        @Path("messageId") messageId: String,
        @Body body: com.lokips.android.data.model.PollVotesPayload,
    ): com.lokips.android.data.model.PollEnvelope

    @GET("conversations/{conversationId}/messages/{messageId}/poll/votes")
    suspend fun pollVoters(
        @Path("conversationId") conversationId: String,
        @Path("messageId") messageId: String,
        @Query("optionId") optionId: String,
        @Query("cursor") cursor: String? = null,
    ): com.lokips.android.data.model.PollVotersPage

    @POST("conversations/{conversationId}/messages/{messageId}/poll/close")
    suspend fun closePoll(
        @Path("conversationId") conversationId: String,
        @Path("messageId") messageId: String,
    ): com.lokips.android.data.model.PollEnvelope

    /** One reaction per person: setting another replaces it. */
    @PUT("conversations/{conversationId}/messages/{messageId}/reaction")
    suspend fun setReaction(
        @Path("conversationId") conversationId: String,
        @Path("messageId") messageId: String,
        @Body body: com.lokips.android.data.model.ReactionPayload,
    ): com.lokips.android.data.model.ReactionsEnvelope

    @DELETE("conversations/{conversationId}/messages/{messageId}/reaction")
    suspend fun clearReaction(
        @Path("conversationId") conversationId: String,
        @Path("messageId") messageId: String,
    ): com.lokips.android.data.model.ReactionsEnvelope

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
    // Settings v2 (handoff item 1, Part C; iOS builds 51+ use the same routes)
    //
    // Several of these answer a BARE ARRAY, and their timestamps are ISO
    // strings rather than the epoch millis the rest of /api/v1 uses — they
    // serialise through me.routes.ts's own `iso()` helper. Both are modelled as
    // they are rather than normalised, so the shapes stay checkable against
    // the route file.
    // ----------------------------------------------------------------------

    @GET("me/settings")
    suspend fun settings(): com.lokips.android.data.model.SettingsAnswerDto

    /** A partial merge; the answer is the whole document again. */
    @PATCH("me/settings")
    suspend fun patchSettings(
        @Body body: com.lokips.android.data.model.PatchSettingsBody,
    ): com.lokips.android.data.model.SettingsAnswerDto

    @GET("me/sessions")
    suspend fun mySessions(): List<com.lokips.android.data.model.SessionDto>

    @DELETE("me/sessions/{id}")
    suspend fun revokeSession(@Path("id") id: String): OkResponse

    @POST("me/sessions/revoke-others")
    suspend fun revokeOtherSessions(): OkResponse

    @GET("me/two-step")
    suspend fun twoStep(): com.lokips.android.data.model.TwoStepStateDto

    @POST("me/two-step/setup")
    suspend fun twoStepSetup(): com.lokips.android.data.model.TwoStepSetupDto

    /** Deliberately not reauth-gated: the setup's reauth covers typing the code. */
    @POST("me/two-step/confirm")
    suspend fun twoStepConfirm(
        @Body body: com.lokips.android.data.model.CodeBody,
    ): com.lokips.android.data.model.BackupCodesDto

    @POST("me/two-step/backup-codes")
    suspend fun twoStepNewBackupCodes(): com.lokips.android.data.model.BackupCodesDto

    @DELETE("me/two-step")
    suspend fun twoStepDisable(): OkResponse

    /** "Confirm it's you" (A6.3). A 401 here is about what was typed, not the session. */
    @POST("auth/reauth")
    suspend fun reauth(
        @Body body: com.lokips.android.data.model.ReauthBody,
    ): com.lokips.android.data.model.ReauthAnswerDto

    @POST("me/email-change")
    suspend fun startEmailChange(@Body body: com.lokips.android.data.model.EmailChangeBody): OkResponse

    /** Answers `{ ok: true }` — the caller refreshes the session's user itself. */
    @POST("me/email-change/confirm")
    suspend fun confirmEmailChange(@Body body: com.lokips.android.data.model.CodeBody): OkResponse

    @GET("me/exports/latest")
    suspend fun latestExport(): com.lokips.android.data.model.DataExportDto

    @POST("me/exports")
    suspend fun requestExport(): OkResponse

    @POST("me/exports/latest/link")
    suspend fun exportLink(): com.lokips.android.data.model.ExportLinkDto

    @GET("me/account-status")
    suspend fun myAccountStatus(): com.lokips.android.data.model.AccountStatusDto

    @POST("me/account-status/{id}/appeal")
    suspend fun appealAccountStatus(
        @Path("id") id: String,
        @Body body: com.lokips.android.data.model.AppealBody,
    ): OkResponse

    @GET("me/reports")
    suspend fun myReports(): List<com.lokips.android.data.model.FiledReportDto>

    @GET("me/subscription")
    suspend fun mySubscription(): com.lokips.android.data.model.SubscriptionDto

    @GET("me/verification")
    suspend fun myVerification(): com.lokips.android.data.model.VerificationDto

    // ── Refer & User Fest (pack Part C, 4 Nov 2026) ─────────────────────────
    // Not built on the backend yet; `refer_v1` keeps the section out of the
    // menu until they are. Paths are relative to /api/v1/, so the pack's
    // "/v1/refer" is "refer" here.

    @GET("refer")
    suspend fun referHub(): com.lokips.android.data.model.ReferHubDto

    @GET("refer/joining")
    suspend fun referJoining(): com.lokips.android.data.model.ReferJoiningDto

    @GET("refer/diwali")
    suspend fun referDiwali(): com.lokips.android.data.model.ReferDiwaliDto

    /**
     * C6. The key is made once, when the "Your gift" pop-up opens, and reused
     * for every retry of that same pop-up — so a flaky network can never draw
     * a second gift.
     */
    @POST("refer/{campaign}/claim")
    suspend fun referClaim(
        @Path("campaign") campaign: String,
        @Header("Idempotency-Key") idempotencyKey: String,
    ): com.lokips.android.data.model.ReferClaimDto

    /** C4. Always 204, pass or fail. */
    @POST("refer/device")
    suspend fun referDeviceCheck(
        @Body body: com.lokips.android.data.model.ReferDeviceBody,
    ): Response<Unit>

    /** Public, no sign-in: who is behind an invite code. 404 when it is unknown. */
    @GET("invites/{code}")
    suspend fun inviteByCode(@Path("code") code: String): com.lokips.android.data.model.ReferInviteDto

    // Passkeys: the bodies are the standard WebAuthn JSON, passed through untouched.
    @GET("me/passkeys")
    suspend fun myPasskeys(): List<com.lokips.android.data.model.PasskeyDto>

    @POST("me/passkeys/options")
    suspend fun passkeyOptions(): kotlinx.serialization.json.JsonElement

    @POST("me/passkeys")
    suspend fun addPasskey(@Body body: kotlinx.serialization.json.JsonElement): com.lokips.android.data.model.PasskeyDto

    @DELETE("me/passkeys/{id}")
    suspend fun removePasskey(@Path("id") id: String): OkResponse

    // Linked sign-ins (A6.8): a bare array. Linking and unlinking are reauth-gated.
    @GET("me/identities")
    suspend fun myIdentities(): List<com.lokips.android.data.model.IdentityDto>

    @POST("me/identities/google")
    suspend fun linkGoogle(@Body body: com.lokips.android.data.model.GoogleLinkBody): kotlinx.serialization.json.JsonElement

    @DELETE("me/identities/{provider}")
    suspend fun unlinkIdentity(@Path("provider") provider: String): kotlinx.serialization.json.JsonElement

    @GET("legal/grievance-officer")
    suspend fun grievanceOfficer(): com.lokips.android.data.model.GrievanceOfficerDto

    /** The caller's own profile as `public` or a `follower` sees it (C8): the one route that takes `viewAs`. */
    @GET("users/me/profile")
    suspend fun myProfileAs(@Query("viewAs") viewAs: String): com.lokips.android.data.model.User

    @GET("me/muted-words")
    suspend fun mutedWords(): List<com.lokips.android.data.model.MutedWordDto>

    @POST("me/muted-words")
    suspend fun addMutedWord(
        @Body body: com.lokips.android.data.model.MutedWordBody,
    ): com.lokips.android.data.model.MutedWordDto

    @PATCH("me/muted-words/{id}")
    suspend fun updateMutedWord(
        @Path("id") id: String,
        @Body body: com.lokips.android.data.model.MutedWordPatch,
    ): com.lokips.android.data.model.MutedWordDto

    @DELETE("me/muted-words/{id}")
    suspend fun deleteMutedWord(@Path("id") id: String): OkResponse

    /**
     * Only `close_friends`, `drops_hidden` and `restricted` — the live
     * `ListParam` refuses `muted` and `blocked`, which keep their older
     * `/mutes` and `/blocks` routes above.
     */
    @GET("me/lists/{list}")
    suspend fun settingsList(
        @Path("list") list: String,
        @Query("cursor") cursor: String? = null,
    ): com.lokips.android.data.model.ListPageDto

    @PUT("me/lists/{list}/{userId}")
    suspend fun addToSettingsList(@Path("list") list: String, @Path("userId") userId: String): OkResponse

    @DELETE("me/lists/{list}/{userId}")
    suspend fun removeFromSettingsList(@Path("list") list: String, @Path("userId") userId: String): OkResponse

    /** The grouped interests catalog. Topic ids are today's interest titles. */
    @GET("interests")
    suspend fun interestCatalog(): List<com.lokips.android.data.model.InterestGroupDto>

    @POST("support/problems")
    suspend fun reportProblem(
        @Body body: com.lokips.android.data.model.ProblemBody,
    ): com.lokips.android.data.model.ProblemReceiptDto

    // ----------------------------------------------------------------------
    // Drops (experimental; 404 unless the backend runs with DROPS_ENABLED)
    // ----------------------------------------------------------------------

    @GET("drops/mine")
    suspend fun myDrops(): com.lokips.android.data.model.DropsEnvelope

    @GET("drops/people")
    suspend fun dropPeople(): com.lokips.android.data.model.DropPeopleEnvelope

    @GET("drops/events")
    suspend fun dropEvents(): com.lokips.android.data.model.DropEventsEnvelope

    /**
     * Item 3, C1: one account's live drops, for the ring on their profile.
     * **404 when there is nothing visible** ("No drops to show.") — that is the
     * documented signal to drop the ring, not an error to surface.
     */
    @GET("drops/people/{userId}")
    suspend fun dropPerson(@Path("userId") userId: String): com.lokips.android.data.model.DropPersonEnvelope

    /**
     * Item 3, C1: one drop with its context, opened from a `drop_mention` card
     * or notification. `available` and `canReshare` are computed for the viewer,
     * so A2.4 re-checks this right before uploading a reshare.
     */
    @GET("drops/{id}")
    suspend fun dropById(@Path("id") id: String): com.lokips.android.data.model.DropLookupEnvelope

    /**
     * Item 3, A2.1: people this viewer may name. One endpoint, two states — no
     * `q` returns up to 20 people they follow, newest-followed first; with `q`
     * it searches. Both honour the recipient's `mentions.who` and blocks in
     * either direction, which `users/search` does not.
     */
    @GET("drops/mention-suggestions")
    suspend fun dropMentionSuggestions(
        @Query("q") q: String? = null,
    ): com.lokips.android.data.model.DropMentionPeopleEnvelope

    /** Text fields first, then `file` — the server reads `eventId` before storing the bytes. */
    @Multipart
    @POST("drops")
    @Headers("X-Read-Timeout: 300") // up to 200 MB, buffered and stored before the server answers
    suspend fun postDrop(@Part parts: List<MultipartBody.Part>): com.lokips.android.data.model.DropsEnvelope

    @DELETE("drops/{id}")
    suspend fun deleteDrop(@Path("id") id: String): OkResponse

    @POST("drops/{id}/like")
    suspend fun likeDrop(@Path("id") id: String, @Body body: com.lokips.android.data.model.DropLikePayload): OkResponse

    @POST("drops/{id}/replies")
    suspend fun replyToDrop(@Path("id") id: String, @Body body: com.lokips.android.data.model.DropReplyPayload): OkResponse

    /** Owner only (403 otherwise). */
    @GET("drops/{id}/viewers")
    suspend fun dropViewers(@Path("id") id: String): com.lokips.android.data.model.DropViewersEnvelope

    /** Item 9: hides the whole drop from the reporter from now on. */
    @POST("drops/{id}/reports")
    suspend fun reportDrop(@Path("id") id: String, @Body body: com.lokips.android.data.model.DropReportPayload): com.lokips.android.data.model.DropReportResponse

    @POST("drops/seen")
    suspend fun markDropsSeen(@Body body: com.lokips.android.data.model.DropSeenPayload): OkResponse

    @Multipart
    @POST("drops/events")
    suspend fun createDropEvent(@Part parts: List<MultipartBody.Part>): com.lokips.android.data.model.DropEventEnvelope

    @DELETE("drops/events/{id}")
    suspend fun deleteDropEvent(@Path("id") id: String): OkResponse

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

    /** Event tracking v3 batch sink (`core/analytics/EventPoster`); the verdicts are not read. */
    @POST("events")
    suspend fun postEvents(@Body body: com.lokips.android.core.analytics.ClientEventBatch): okhttp3.ResponseBody

    @GET("search")
    suspend fun search(
        @Query("q") q: String,
        @Query("type") type: String,
        @Query("limit") limit: Int,
        // Posts and hashtag posts: the server sorts ("latest" | "top") and pages.
        @Query("sort") sort: String? = null,
        @Query("offset") offset: Int? = null,
    ): SearchResults

    /** Ranked trending hashtags — `{ topics: [{ tag, count }] }`. */
    @GET("trending/topics")
    suspend fun trendingTopics(): com.lokips.android.data.model.TrendingTopicsResponse

    /** Search's Trending tab: the curated hero card + the ranked list with categories (snake_case). */
    @GET("trending")
    suspend fun searchTrending(): com.lokips.android.data.model.SearchTrendingResponse

    /** Search's News tab: curated hero cards + "More stories" rows, shown above `posts/news` (snake_case). */
    @GET("news")
    suspend fun searchNews(): com.lokips.android.data.model.SearchNewsResponse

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
