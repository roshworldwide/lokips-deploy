package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.RegisterDeviceBody
import com.lokips.android.data.model.UnregisterDeviceBody
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/**
 * `POST /devices/register` + `/devices/unregister` — port of iOS
 * `DeviceTokenService`. Used when FCM hands us a fresh token (first launch /
 * rotation) and on sign-out.
 *
 * NOTE: the backend's `RegisterBody` field name is **`apnsToken`** even on
 * Android — confirmed against `backend/src/routes/devices.routes.ts` (the
 * column is a single OS-push token per device; the comment there explicitly
 * says Android sends its FCM token in `apnsToken` with `platform="android"`).
 * So this repo's `deviceToken` parameter is serialized into the `apnsToken`
 * field. Cross-check: BACKEND-DOCS.md if the contract ever changes.
 */
@Singleton
class DeviceTokenRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    /** Idempotent on the backend (INSERT OR REPLACE on the token column). */
    suspend fun register(deviceToken: String) {
        apiCall(json) {
            api.registerDevice(RegisterDeviceBody(apnsToken = deviceToken, platform = "android"))
        }
    }

    suspend fun unregister(deviceToken: String) {
        apiCall(json) { api.unregisterDevice(UnregisterDeviceBody(apnsToken = deviceToken)) }
    }
}
