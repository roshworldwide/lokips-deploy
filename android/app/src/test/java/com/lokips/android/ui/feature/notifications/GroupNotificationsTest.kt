package com.lokips.android.ui.feature.notifications

import com.lokips.android.data.model.LokipsNotification
import com.lokips.android.data.model.NotificationType
import org.junit.Assert.assertEquals
import org.junit.Test

/** Same cases as web `lib/notifications.test.ts` — both clients must fold the same rows. */
class GroupNotificationsTest {
    private val hour = 60 * 60 * 1000L

    private fun n(id: String, type: NotificationType, at: Long, postId: String? = null, conversationId: String? = null) =
        LokipsNotification(id = id, type = type, actorId = "a-$id", postId = postId, conversationId = conversationId, createdAt = at)

    @Test
    fun `folds likes on one post and one chat into a row each, within a day, newest first`() {
        val t = 100 * hour
        val groups = groupNotifications(
            listOf(
                n("1", NotificationType.LIKE, t, postId = "p"),
                n("2", NotificationType.MESSAGE, t - hour, conversationId = "c"),
                n("3", NotificationType.LIKE, t - 2 * hour, postId = "p"),
                n("4", NotificationType.REPLY, t - 3 * hour, postId = "p"), // replies never group
                n("5", NotificationType.MESSAGE, t - 4 * hour, conversationId = "c"),
                n("6", NotificationType.LIKE, t - 30 * hour, postId = "p"), // a day older than the group's newest
            ),
        )
        assertEquals(listOf(listOf("1", "3"), listOf("2", "5"), listOf("4"), listOf("6")), groups.map { g -> g.map { it.id } })
    }

    @Test
    fun `shortTime is now, then minutes, then hours inside a day`() {
        val now = 1_000 * hour
        assertEquals("now", shortTime(now - 59_000, now))
        assertEquals("5m", shortTime(now - 5 * 60_000, now))
        assertEquals("3h", shortTime(now - 3 * hour, now))
    }
}
