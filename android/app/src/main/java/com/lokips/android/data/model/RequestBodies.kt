package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/**
 * Small request-body types that the iOS services build inline (local
 * `struct Body: Encodable { ... }`). Naming them as `@Serializable` classes lets
 * the Retrofit `@Body` params stay strongly typed instead of hand-rolled JSON.
 * Each maps to one endpoint's POST/PATCH body.
 */

/** Body for `POST /posts/:id/share` — optional analytics channel. */
@Serializable
data class ShareBody(val channel: String? = null)

/** Body for `POST /tools/:id/report` and `POST /clubs/:id/posts/:postId/report`. */
@Serializable
data class ReportBody(val reason: String? = null)

/** Body for `POST /tools/:id/comments`. */
@Serializable
data class ToolCommentBody(val content: String)

/** Body for `POST /tools/:id/collaborate` — optional pitch message. */
@Serializable
data class CollaborateBody(val message: String? = null)

/** Body for `POST /tools/:id/versions` (a collaborator submits a new version). */
@Serializable
data class UploadVersionBody(
    val version: String,
    val notes: String? = null,
    val fileUrl: String? = null,
)

/** Body for `PATCH /jobs/:id/applications/:applicantId` — new applicant status. */
@Serializable
data class UpdateApplicationStatusBody(val status: String)

/** Body for `POST /conversations` — find-or-create a DM with the target user. */
@Serializable
data class FindOrCreateConversationBody(val targetUserId: String)

/** Body for `POST /devices/register`. NOTE: backend column/field is `apnsToken` */
/** even on Android (single OS push token); `platform` distinguishes ios|android. */
@Serializable
data class RegisterDeviceBody(
    val apnsToken: String,
    val platform: String,
)

/** Body for `POST /devices/unregister`. */
@Serializable
data class UnregisterDeviceBody(val apnsToken: String)

/** Body for `POST /services/bookings` — physical/in-person service booking. */
@Serializable
data class ServiceBookingBody(
    val serviceId: String,
    val form: Map<String, String>,
)

/** `POST /notifications/read` — bulk mark-seen as items scroll into view. */
@Serializable
data class NotificationSeenBody(val ids: List<String>)
