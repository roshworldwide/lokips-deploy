package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.ReferClaimDto
import com.lokips.android.data.model.ReferDeviceBody
import com.lokips.android.data.model.ReferDiwaliDto
import com.lokips.android.data.model.ReferHubDto
import com.lokips.android.data.model.ReferInviterDto
import com.lokips.android.data.model.ReferJoiningDto
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/**
 * `/refer/` and `/invites/` — Refer & User Fest (pack Part C).
 *
 * The only network boundary for the section. Nothing here counts friends,
 * decides eligibility or picks a gift; the screens render what the server
 * sends and nothing else.
 */
@Singleton
class ReferRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun hub(): ReferHubDto = apiCall(json) { api.referHub() }

    suspend fun joining(): ReferJoiningDto = apiCall(json) { api.referJoining() }

    suspend fun diwali(): ReferDiwaliDto = apiCall(json) { api.referDiwali() }

    /**
     * Draw and claim. [idempotencyKey] is made once per "Your gift" pop-up and
     * reused on every retry, so the same key always returns the same gift
     * (C6.1) — a timeout after the server has drawn can never cost a second
     * one.
     */
    suspend fun claim(campaign: String, idempotencyKey: String): ReferClaimDto =
        apiCall(json) { api.referClaim(campaign, idempotencyKey) }

    /**
     * C4, best effort. The server answers 204 whether the Play Integrity
     * verdict passed or not, so there is nothing to report back and nothing
     * for a caller to retry on — a failure here only means the account will
     * not count as a referral, which the hub's own `reason` already says.
     */
    suspend fun deviceCheck(integrityToken: String?, androidIdHash: String?) {
        apiCall(json) {
            api.referDeviceCheck(
                ReferDeviceBody(platform = "android", integrityToken = integrityToken, androidIdHash = androidIdHash),
            )
        }
    }

    /**
     * Who is behind an invite code. **Null means the code is unknown** (the
     * route answers 404) — that is the signal to show "This invite code isn't
     * valid.", not an error state. A network failure still throws.
     */
    suspend fun inviter(code: String): ReferInviterDto? =
        try {
            apiCall(json) { api.inviteByCode(code) }.inviter
        } catch (e: com.lokips.android.core.network.ApiError.NotFound) {
            null
        }
}
