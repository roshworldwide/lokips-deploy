package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.UserStub
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class BlockRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun block(userId: String): Boolean =
        apiCall(json) { api.block(userId).isBlocked }

    suspend fun unblock(userId: String): Boolean =
        apiCall(json) { api.unblock(userId).isBlocked }

    suspend fun blocked(): List<UserStub> =
        apiCall(json) { api.blockedUsers().blocked }

    suspend fun mute(userId: String): Boolean =
        apiCall(json) { api.mute(userId).isMuted }

    suspend fun unmute(userId: String): Boolean =
        apiCall(json) { api.unmute(userId).isMuted }

    suspend fun muted(): List<UserStub> =
        apiCall(json) { api.mutedUsers().muted }
}
