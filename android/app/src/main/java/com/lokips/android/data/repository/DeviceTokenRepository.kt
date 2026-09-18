package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.RegisterDeviceBody
import com.lokips.android.data.model.UnregisterDeviceBody
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class DeviceTokenRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun register(deviceToken: String) {
        apiCall(json) {
            api.registerDevice(RegisterDeviceBody(apnsToken = deviceToken, platform = "android"))
        }
    }

    suspend fun unregister(deviceToken: String) {
        apiCall(json) { api.unregisterDevice(UnregisterDeviceBody(apnsToken = deviceToken)) }
    }
}
