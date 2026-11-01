package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.AccountStatusDto
import com.lokips.android.data.model.AppealBody
import com.lokips.android.data.model.BackupCodesDto
import com.lokips.android.data.model.CodeBody
import com.lokips.android.data.model.DataExportDto
import com.lokips.android.data.model.EmailChangeBody
import com.lokips.android.data.model.FiledReportDto
import com.lokips.android.data.model.InterestGroupDto
import com.lokips.android.data.model.ListPageDto
import com.lokips.android.data.model.MutedWordBody
import com.lokips.android.data.model.MutedWordDto
import com.lokips.android.data.model.GoogleLinkBody
import com.lokips.android.data.model.GrievanceOfficerDto
import com.lokips.android.data.model.IdentityDto
import com.lokips.android.data.model.MutedWordPatch
import com.lokips.android.data.model.PasskeyDto
import com.lokips.android.data.model.User
import com.lokips.android.data.model.PatchSettingsBody
import com.lokips.android.data.model.ProblemBody
import com.lokips.android.data.model.ReauthAnswerDto
import com.lokips.android.data.model.ReauthBody
import com.lokips.android.data.model.SessionDto
import com.lokips.android.data.model.SettingsAnswerDto
import com.lokips.android.data.model.SubscriptionDto
import com.lokips.android.data.model.TwoStepSetupDto
import com.lokips.android.data.model.TwoStepStateDto
import com.lokips.android.data.model.VerificationDto
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Settings v2's one network boundary (handoff item 1, Part C).
 *
 * Every method throws a typed `ApiError` through [apiCall], as the app's other
 * 24 repositories do — call sites map it to copy with `Throwable.userMessage`.
 * Two of those errors carry meaning here that they do not elsewhere:
 *
 *  - **`ApiError.ReauthRequired`** — the server wants the password again before
 *    this one action. The session is fine; the caller shows the confirm sheet
 *    and retries. Never a sign-out.
 *  - **`ApiError.NotFound` on [settings]** — the build is ahead of its backend,
 *    so the store falls back to today's Settings screen for the session (A3.4).
 *
 * The endpoints the spec lists but this build never calls are deliberately
 * absent: `/me/posts/remove-location`, `/me/jobs/:id`,
 * `/me/feed/not-interested` and `/me/contacts` all belong to rows the server
 * withholds, so their rows cannot render and the calls would be dead code.
 */
@Singleton
class SettingsRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {

    // ── The document ────────────────────────────────────────────────────────

    suspend fun settings(): SettingsAnswerDto = apiCall(json) { api.settings() }

    /**
     * Sends only the keys being changed. The answer is the **whole** document,
     * which is what lets the store replace its values wholesale on success.
     */
    suspend fun patch(changes: Map<String, JsonElement>, timeZone: String? = null): SettingsAnswerDto =
        apiCall(json) { api.patchSettings(PatchSettingsBody(changes = changes, timeZone = timeZone)) }

    // ── Security ────────────────────────────────────────────────────────────

    /** Current device first; `lastActiveAt` is an ISO string. */
    suspend fun sessions(): List<SessionDto> = apiCall(json) { api.mySessions() }

    suspend fun revokeSession(id: String) {
        apiCall(json) { api.revokeSession(id) }
    }

    /** Deliberately not reauth-gated, so it is quick when an account is at risk. */
    suspend fun revokeOtherSessions() {
        apiCall(json) { api.revokeOtherSessions() }
    }

    suspend fun twoStep(): TwoStepStateDto = apiCall(json) { api.twoStep() }

    /** Needs reauth. Answers a secret, an `otpauth://` URL and the QR code as a grid of modules. */
    suspend fun twoStepSetup(): TwoStepSetupDto = apiCall(json) { api.twoStepSetup() }

    /** Turns it on, and hands back the one-time backup codes. */
    suspend fun twoStepConfirm(code: String): BackupCodesDto =
        apiCall(json) { api.twoStepConfirm(CodeBody(code)) }

    /** Needs reauth. The old codes stop working. */
    suspend fun twoStepNewBackupCodes(): BackupCodesDto =
        apiCall(json) { api.twoStepNewBackupCodes() }

    /** Needs reauth. */
    suspend fun twoStepDisable() {
        apiCall(json) { api.twoStepDisable() }
    }

    /**
     * "Confirm it's you" (A6.3).
     *
     * Three answers worth telling apart: `confirmed` outright; `challenge ==
     * "two_step"` when the password was right and a code is still owed; and a
     * thrown `ApiError.InvalidCredentials` for a wrong password or code.
     *
     * The code leg also expires on its own — the server answers
     * `400 not_allowed "Enter your password first."` — so a caller that sits on
     * the code field must send the viewer back to the password step rather than
     * showing a generic failure they cannot get past.
     */
    suspend fun reauth(password: String? = null, totp: String? = null, backupCode: String? = null): ReauthAnswerDto =
        apiCall(json) { api.reauth(ReauthBody(password = password, totp = totp, backupCode = backupCode)) }

    suspend fun startEmailChange(newEmail: String) {
        apiCall(json) { api.startEmailChange(EmailChangeBody(newEmail)) }
    }

    /**
     * Answers `{ ok: true }` only, so the caller must refresh the session's user
     * (`SessionManager.refreshMe`) for the Account page's Email row to update.
     */
    suspend fun confirmEmailChange(code: String) {
        apiCall(json) { api.confirmEmailChange(CodeBody(code)) }
    }

    // ── Your data ───────────────────────────────────────────────────────────

    suspend fun latestExport(): DataExportDto = apiCall(json) { api.latestExport() }

    /** Needs reauth. 429 `locked` means one a day has already been asked for. */
    suspend fun requestExport() {
        apiCall(json) { api.requestExport() }
    }

    /**
     * Needs reauth. The URL is itself the credential, so it must open in an
     * external browser and only after being checked for an https scheme (C11).
     */
    suspend fun exportLink(): String = apiCall(json) { api.exportLink().url }

    // ── Safety and support ──────────────────────────────────────────────────

    suspend fun accountStatus(): AccountStatusDto = apiCall(json) { api.myAccountStatus() }

    suspend fun appeal(itemId: String, text: String) {
        apiCall(json) { api.appealAccountStatus(itemId, AppealBody(text)) }
    }

    /** Newest first, last 90 days. Wording arrives ready to render. */
    suspend fun reports(): List<FiledReportDto> = apiCall(json) { api.myReports() }

    /** Answers the LKP-##### reference the viewer can quote. */
    suspend fun reportProblem(body: ProblemBody): String =
        apiCall(json) { api.reportProblem(body).reference }

    // ── Plan ────────────────────────────────────────────────────────────────

    suspend fun subscription(): SubscriptionDto = apiCall(json) { api.mySubscription() }

    suspend fun verification(): VerificationDto = apiCall(json) { api.myVerification() }

    // ── Passkeys, Grievance Officer, View profile as ────────────────────────

    suspend fun passkeys(): List<PasskeyDto> = apiCall(json) { api.myPasskeys() }

    /** Needs reauth. The WebAuthn creation options, as the JSON text Credential Manager takes. */
    suspend fun passkeyOptions(): String = apiCall(json) { api.passkeyOptions() }.toString()

    /** Needs reauth. [responseJson] is Credential Manager's `registrationResponseJson`, sent as it is. */
    suspend fun addPasskey(responseJson: String): PasskeyDto =
        apiCall(json) { api.addPasskey(json.parseToJsonElement(responseJson)) }

    /** Needs reauth. */
    suspend fun removePasskey(id: String) {
        apiCall(json) { api.removePasskey(id) }
    }

    // ── Linked sign-ins ─────────────────────────────────────────────────────

    /** The Google or Apple sign-ins linked to the account, oldest first. */
    suspend fun identities(): List<IdentityDto> = apiCall(json) { api.myIdentities() }

    /** Needs reauth. [idToken] is the Google ID token Credential Manager returned; the server verifies it. */
    suspend fun linkGoogle(idToken: String) {
        apiCall(json) { api.linkGoogle(GoogleLinkBody(idToken)) }
    }

    /** Needs reauth. [provider] is "google" or "apple". The account's last way to log in is refused. */
    suspend fun unlinkIdentity(provider: String) {
        apiCall(json) { api.unlinkIdentity(provider) }
    }

    suspend fun grievanceOfficer(): GrievanceOfficerDto = apiCall(json) { api.grievanceOfficer() }

    /** [viewAs] is "public" or "follower". A private account is a locked stub to "public". */
    suspend fun profileAs(viewAs: String): User = apiCall(json) { api.myProfileAs(viewAs) }

    // ── Lists, words, interests ─────────────────────────────────────────────

    /**
     * Only [SettingsList] values reach this route. `muted` and `blocked` live on
     * `/mutes` and `/blocks` with a different shape — `BlockRepository` owns
     * those, and the people-list screen picks its source per kind.
     */
    suspend fun list(list: SettingsList, cursor: String? = null): ListPageDto =
        apiCall(json) { api.settingsList(list.wire, cursor) }

    suspend fun addToList(list: SettingsList, userId: String) {
        apiCall(json) { api.addToSettingsList(list.wire, userId) }
    }

    suspend fun removeFromList(list: SettingsList, userId: String) {
        apiCall(json) { api.removeFromSettingsList(list.wire, userId) }
    }

    suspend fun mutedWords(): List<MutedWordDto> = apiCall(json) { api.mutedWords() }

    /**
     * [duration] is write-only: the server turns it into an absolute
     * `expiresAt` and never sends it back, so a row's "6 days left" is computed
     * from that date.
     */
    suspend fun addMutedWord(text: String, duration: String = "forever", scope: List<String>? = null): MutedWordDto =
        apiCall(json) { api.addMutedWord(MutedWordBody(text = text, duration = duration, scope = scope)) }

    suspend fun updateMutedWord(id: String, duration: String? = null, scope: List<String>? = null): MutedWordDto =
        apiCall(json) { api.updateMutedWord(id, MutedWordPatch(duration = duration, scope = scope)) }

    suspend fun deleteMutedWord(id: String) {
        apiCall(json) { api.deleteMutedWord(id) }
    }

    suspend fun interestCatalog(): List<InterestGroupDto> = apiCall(json) { api.interestCatalog() }
}

/**
 * The lists `/me/lists/:list` actually accepts. `restricted` is here because the
 * route takes it, even though the server withholds the `lists.restricted`
 * feature so its row never renders — the enum describes the endpoint, not the UI.
 */
enum class SettingsList(val wire: String) {
    CLOSE_FRIENDS("close_friends"),
    DROPS_HIDDEN("drops_hidden"),
    RESTRICTED("restricted"),
}
