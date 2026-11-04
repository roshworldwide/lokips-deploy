package com.lokips.android.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

/**
 * Settings v2's wire types (handoff item 1, Part C), against `/me/...` and the
 * roots in `settingsRoot.routes.ts`. iOS builds 51+ already speak this.
 *
 * Two shapes recur and are worth knowing before reading on:
 *
 *  - **`values` is a flat map keyed by dotted strings** (`privacy.private_account`),
 *    not a nested object, and its values are mixed types — booleans, strings,
 *    arrays of ints. So it stays `Map<String, JsonElement>` and the store reads
 *    each key against the schema's declared type. Modelling it as a data class
 *    would mean a Kotlin field per key and a release to add one.
 *  - **`summaries` is snake_case**, unlike the rest of `/api/v1`, because it is
 *    generated straight from SQL column names. Hence the `@SerialName`s.
 */

/** `GET /me/settings` and the answer to every `PATCH` — always the whole document. */
@Serializable
data class SettingsAnswerDto(
    val values: Map<String, JsonElement> = emptyMap(),
    /** Keys and features the server really applies, so the app may draw them. */
    val supported: List<String> = emptyList(),
    val summaries: SettingsSummariesDto = SettingsSummariesDto(),
    /** The server's idea of the account's time zone, when it has one. */
    val timeZone: String? = null,
)

/**
 * The counts and states the rows show on their right (A2.3). Every field is
 * defaulted: the server adds to this object as features land, and a build that
 * has not heard of one must still read the rest.
 */
@Serializable
data class SettingsSummariesDto(
    @SerialName("two_step") val twoStep: String = "off",
    val passkeys: Int = 0,
    val sessions: Int = 0,
    /**
     * The linked providers: strings ("google") today. Kept as raw JSON, read by
     * [identityProviders], so a server that sends `{ provider, … }` objects later
     * cannot make the whole settings document fail to decode.
     */
    val identities: List<JsonElement> = emptyList(),
    /** "free" | "portfolio" | "bureaucrat". */
    val plan: String = "free",
    /** "verified" | "not_verified" | "in_review". */
    val verification: String = "not_verified",
    val lists: Map<String, Int> = emptyMap(),
    @SerialName("muted_words") val mutedWords: Int = 0,
    val interests: Int = 0,
    @SerialName("account_status") val accountStatus: String = "good",
)

/**
 * `PATCH /me/settings`. A partial merge — only the keys being changed go up,
 * and the answer is the whole document again.
 */
@Serializable
data class PatchSettingsBody(
    val changes: Map<String, JsonElement> = emptyMap(),
    val timeZone: String? = null,
)

// ── Security ────────────────────────────────────────────────────────────────

/**
 * `GET /me/sessions` — a **bare array**, no envelope, current device first.
 *
 * Note what the live route does not send, against A6.7: there is no `place`, so
 * the "Mumbai, India" line renders nothing, and no `createdAt`. Timestamps here
 * are **ISO strings**, not the epoch millis the rest of `/api/v1` uses, because
 * these routes serialise through their own `iso()` helper.
 */
@Serializable
data class SessionDto(
    val id: String,
    val device: String = "",
    val app: String = "",
    val lastActiveAt: String? = null,
    val current: Boolean = false,
)

/** `GET /me/two-step`. `enabledAt` is an ISO string. */
@Serializable
data class TwoStepStateDto(
    val enabled: Boolean = false,
    val enabledAt: String? = null,
    val backupCodesLeft: Int = 0,
)

/**
 * `POST /me/two-step/setup`. [qrModules] is the QR code as a square grid, one string
 * per row of `'0'`/`'1'` characters with no quiet zone, so the app draws it itself
 * (`SettingsV2Qr.kt`) and needs no QR library. It is absent from an older server,
 * and the screen then shows only the key and the `otpauth://` link. [qrSvg] is the
 * same code as SVG for the web; Android does not use it.
 */
@Serializable
data class TwoStepSetupDto(
    val secret: String = "",
    val otpauthUrl: String = "",
    val qrModules: List<String>? = null,
    val qrSvg: String? = null,
)

/** `POST /me/two-step/confirm` and `/backup-codes`. The field is `backupCodes`. */
@Serializable data class BackupCodesDto(val backupCodes: List<String> = emptyList())

/** `POST /auth/reauth`: confirmed outright, or a two-step code is still owed. */
@Serializable
data class ReauthAnswerDto(
    val confirmed: Boolean = false,
    /** "two_step" when the password was right but a code is needed. */
    val challenge: String? = null,
)

@Serializable data class ReauthBody(
    val password: String? = null,
    val totp: String? = null,
    val backupCode: String? = null,
)

@Serializable data class EmailChangeBody(val newEmail: String)

@Serializable data class CodeBody(val code: String)

// ── Your data ───────────────────────────────────────────────────────────────

/**
 * `GET /me/exports/latest`. The field is **`status`**, not `state`, and it is
 * "none" | "preparing" | "ready" — the route folds `failed`, `expired` and a
 * ready-but-past-expiry export into "none", so the client has three cases, not
 * A6.15's four. `emailMasked` is what the "we'll email b•••@gmail.com" line
 * shows, already masked server-side.
 */
@Serializable
data class DataExportDto(
    val status: String = "none",
    val readyAt: String? = null,
    val expiresAt: String? = null,
    val emailMasked: String? = null,
)

/**
 * `POST /me/exports/latest/link`: a signed URL that **is** the credential, which
 * is why it opens in an external browser rather than anything holding the app's
 * session (C11, and `safeHttps` before it is used).
 */
@Serializable data class ExportLinkDto(val url: String = "")

// ── Safety and support ──────────────────────────────────────────────────────

/** `GET /me/account-status`. */
@Serializable
data class AccountStatusDto(
    val standing: String = "good",
    /** The server's own wording for the standing — do not retype it. */
    val explanation: String = "",
    val items: List<Item> = emptyList(),
) {
    @Serializable
    data class Item(
        val id: String,
        /** "warning" | "content_removed" | "feature_limit". */
        val kind: String = "warning",
        val rule: String = "",
        val detail: String? = null,
        /** Only ever the viewer's own content, and text only. */
        val preview: String? = null,
        val createdAt: Long = 0,
        val appeal: Appeal? = null,
    )

    @Serializable
    data class Appeal(
        /** "available" | "sent" | "decided" | "unavailable". */
        val state: String = "unavailable",
        val reviewDays: Int = 7,
        val outcome: String? = null,
    )
}

@Serializable data class AppealBody(val text: String)

/**
 * `GET /me/reports`: what the viewer reported in the last 90 days, as a **bare
 * array**, newest first.
 *
 * `targetLabel` and `reason` arrive already worded ("A post by @riya",
 * "Hate speech") — A6.17's rows render them as given rather than re-deriving
 * copy from a code. `status` is only ever "in_review", "action_taken" or
 * "no_violation": the route folds the raw statuses, so there is no "received".
 */
@Serializable
data class FiledReportDto(
    val id: String,
    /** "post" | "drop". */
    val target: String = "",
    val targetLabel: String = "",
    val reason: String = "",
    val status: String = "in_review",
    val createdAt: String? = null,
)

/** `POST /support/problems` → the LKP-##### the viewer can quote. */
@Serializable
data class ProblemBody(
    val category: String,
    val description: String,
    val screenshotKey: String? = null,
    val appVersion: String? = null,
    val platform: String? = "android",
    val osVersion: String? = null,
    val device: String? = null,
)

@Serializable data class ProblemReceiptDto(val reference: String = "")

// ── Plan and verification ───────────────────────────────────────────────────

/**
 * `GET /me/subscription`. `status` is "none" | "active" | "ending"; `renewsAt`
 * is an ISO string and only present for a store subscription. `invoices` is
 * always empty today, so A6.14's billing-history group hides itself.
 */
@Serializable
data class SubscriptionDto(
    val plan: String = "free",
    val status: String = "none",
    val renewsAt: String? = null,
    val endsAt: String? = null,
    /** "google" | "apple" | "web" — where it was bought, so where to manage it. */
    val store: String? = null,
    val manageUrl: String? = null,
    val invoices: List<InvoiceDto> = emptyList(),
)

@Serializable
data class InvoiceDto(
    val id: String,
    val amountLabel: String = "",
    val paidAt: String? = null,
    val url: String? = null,
)

/** `GET /me/verification`. */
/**
 * `GET /me/verification`. The date field is **`since`**, not `verifiedAt`, and
 * the live route answers only "verified" or "not_verified" — "in_review" is in
 * the spec but nothing sets it yet. `applyUrl` is never sent, so A6.14 shows no
 * Apply button.
 */
@Serializable
data class VerificationDto(
    val state: String = "not_verified",
    val since: String? = null,
    val applyUrl: String? = null,
)

// ── Lists, words, interests ─────────────────────────────────────────────────

/**
 * `GET /me/lists/:list` — **only** `close_friends`, `drops_hidden` and
 * `restricted`. The spec's C2 says all five lists share this route; the live
 * `ListParam` does not accept `muted` or `blocked`, which are served by the
 * older `GET /mutes` and `GET /blocks` with a different shape
 * ([MutedListResponse] / [BlockedListResponse], `username`/`avatar` rather than
 * `handle`/`avatarUrl`). The counts for all five do come through
 * [SettingsSummariesDto.lists], so the rows' values are unaffected.
 */
@Serializable
data class ListPageDto(
    val people: List<ListPersonDto> = emptyList(),
    val cursor: String? = null,
)

@Serializable
data class ListPersonDto(
    val id: String,
    val name: String = "",
    val handle: String = "",
    val avatarUrl: String? = null,
    val isVerified: Boolean = false,
    val plan: SubscriptionTier = SubscriptionTier.FREE,
)

/** `GET|POST /me/muted-words`, `PATCH|DELETE /me/muted-words/:id`. */
/**
 * A muted word. `GET /me/muted-words` answers a **bare array**, no envelope.
 *
 * Note there is no `duration` on the way back: the server stores an absolute
 * `expiresAt` (an ISO string, or null for forever) and the duration is a
 * write-only convenience. So the row's "6 days left" is computed from
 * `expiresAt`, not read.
 */
@Serializable
data class MutedWordDto(
    val id: String,
    val text: String = "",
    val expiresAt: String? = null,
    /** Any of "posts", "message_requests"; defaults to posts server-side. */
    val scope: List<String> = emptyList(),
)

@Serializable
data class MutedWordBody(
    val text: String,
    val duration: String = "forever",
    val scope: List<String>? = null,
)

@Serializable
data class MutedWordPatch(
    val duration: String? = null,
    val scope: List<String>? = null,
)

/** `GET /interests`: the grouped catalog. Topic ids are today's titles. */
@Serializable
data class InterestGroupDto(
    val id: String,
    val title: String = "",
    val topics: List<InterestTopicDto> = emptyList(),
)

@Serializable data class InterestTopicDto(val id: String, val title: String = "")

// ── Passkeys, Grievance Officer ─────────────────────────────────────────────

/** `GET /me/passkeys` (a bare array) and the answer to `POST /me/passkeys`. Dates are ISO strings. */
@Serializable
data class PasskeyDto(
    val id: String,
    val name: String? = null,
    val createdAt: String? = null,
    val lastUsedAt: String? = null,
)

/**
 * `GET /me/identities` (a bare array): the Google or Apple sign-in linked to the account.
 * [provider] is "google" or "apple"; [email] is the provider's address, when it gave one.
 */
@Serializable
data class IdentityDto(
    val provider: String = "",
    val email: String? = null,
    val linkedAt: String? = null,
)

/** `POST /me/identities/google`: the ID token Credential Manager returned. */
@Serializable data class GoogleLinkBody(val idToken: String)

/** The provider names in `summaries.identities`, whether the server sends strings or objects. */
fun SettingsSummariesDto.identityProviders(): List<String> = identities.mapNotNull { item ->
    when (item) {
        is JsonPrimitive -> item.contentOrNull
        is JsonObject -> (item["provider"] as? JsonPrimitive)?.contentOrNull
        else -> null
    }
}

/**
 * `GET /legal/grievance-officer`: from the server's config, so legal can change it
 * without a release. The route is a 404 until `GRIEVANCE_OFFICER_*` is set, and
 * the Grievance Officer row is not offered until `grievance` is in `supported`.
 */
@Serializable
data class GrievanceOfficerDto(
    val name: String = "",
    val designation: String = "",
    val email: String = "",
    val address: String? = null,
    val acknowledgeHours: Int = 24,
    val resolveDays: Int = 15,
)
