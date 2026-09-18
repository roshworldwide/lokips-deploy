package com.lokips.android.data.repository

import com.lokips.android.core.network.Page
import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.LokipsNotification
import com.lokips.android.data.model.NotificationFilter
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class NotificationRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun list(
        filter: NotificationFilter = NotificationFilter.ALL,
        cursor: String?,
        limit: Int = 20,
    ): Page<LokipsNotification> =
        apiCall(json) {
            val env = api.notifications(filter.toWire(), limit, cursor)
            Page(env.notifications, env.nextCursor)
        }

    private fun NotificationFilter.toWire(): String = when (this) {
        NotificationFilter.ALL -> "all"
        NotificationFilter.INTERACTIONS -> "interactions"
        NotificationFilter.COMMENTS -> "comments"
        NotificationFilter.FOLLOWS -> "follows"
        NotificationFilter.MESSAGES -> "messages"
    }

    suspend fun unreadCount(): Int =
        apiCall(json) { api.unreadNotificationCount().count }

    suspend fun markSeen(ids: List<String>) {
        if (ids.isEmpty()) return
        apiCall(json) { api.markNotificationsSeen(com.lokips.android.data.model.NotificationSeenBody(ids)) }
    }

    suspend fun markRead(id: String) {
        apiCall(json) { api.markNotificationRead(id) }
    }

    suspend fun markAllRead() {
        apiCall(json) { api.markAllNotificationsRead() }
    }
}
