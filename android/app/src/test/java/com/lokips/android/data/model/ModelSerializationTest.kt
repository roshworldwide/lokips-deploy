package com.lokips.android.data.model

import kotlinx.serialization.json.Json
import com.lokips.android.store.BlockedAccount
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Decodes realistic backend JSON into the ported models (1:1 with iOS Codable). */
class ModelSerializationTest {
    private val json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
        explicitNulls = false
        isLenient = true
    }

    @Test fun decodes_post_with_viewer_state_and_counts() {
        val raw = """
          {"id":"p1","userId":"u1","authorName":"Alice","authorHandle":"alice","authorAvatar":null,
           "content":"hello #world @bob","media":["http://img/1.jpg"],"mediaType":"image","hashtags":["world"],
           "replySettings":{"permission":"everyone","canChange":true},
           "timestamp":"2026-01-01T00:00:00Z","createdAt":1735689600000,
           "likes":5,"reposts":2,"comments":1,"shares":0,"impressions":10,"isLiked":true,"isSaved":false}
        """.trimIndent()
        val post = json.decodeFromString<Post>(raw)
        assertEquals("p1", post.id)
        assertEquals(5, post.likes)
        assertTrue(post.isLiked)
        assertEquals(PostMediaType.IMAGE, post.mediaType)
        assertEquals("http://img/1.jpg", post.heroMediaUrl)
        assertEquals(ReplyPermission.EVERYONE, post.replySettings.permission)
        // No bot fields on the wire (a human author, or an older server) → no badge.
        assertFalse(post.authorIsBot)
        assertNull(post.authorBotLabel)
        assertNull(post.authorBadgeLabel)
    }

    @Test fun post_optimistic_like_helper_mirrors_ios() {
        val raw = """{"id":"p","userId":"u","authorName":"A","authorHandle":"a","content":"x","media":[],"hashtags":[],"replySettings":{"permission":"everyone","canChange":true},"timestamp":"t","createdAt":0,"likes":3,"reposts":0,"comments":0,"shares":0,"impressions":0}"""
        val post = json.decodeFromString<Post>(raw)
        val liked = post.adjustingLikes(1)
        assertEquals(4, liked.likes)
        assertTrue(liked.isLiked)
    }

    @Test fun tool_decodes_renamed_snake_keys() {
        val raw = """{"id":"t1","sellerId":"u9","name":"Widget","slug":"widget","tagline":"t","description":"d","priceInr":4999,"isPublished":true,"createdAt":1,"imageUrl":"http://i/x.png","likesCount":7,"savesCount":3,"commentsCount":2}"""
        val tool = json.decodeFromString<Tool>(raw)
        assertEquals("u9", tool.ownerId)            // sellerId -> ownerId
        assertEquals("http://i/x.png", tool.image)  // imageUrl -> image
        assertEquals(7, tool.likes)                 // likesCount -> likes
        assertEquals(3, tool.saves)
        assertEquals(2, tool.comments)
    }

    @Test fun notification_unknown_type_coerces_to_unknown() {
        val raw = """{"id":"n1","type":"tool_version_published","isRead":false,"createdAt":1}"""
        val n = json.decodeFromString<LokipsNotification>(raw)
        assertEquals(NotificationType.UNKNOWN, n.type)
    }

    @Test fun user_decodes_and_phone_gate_within_grace() {
        val raw = """{"id":"u1","name":"A","username":"a","email":"a@b.c","bio":"","type":"individual","joinedDate":"2026-01-01","createdAt":${System.currentTimeMillis()},"subscriptionTier":"free","followers":0,"following":0,"interests":[],"followingList":[]}"""
        val user = json.decodeFromString<User>(raw)
        assertEquals(UserType.INDIVIDUAL, user.type)
        assertFalse(user.mustVerifyPhone) // just signed up → inside the 24h grace window
    }

    // MARK: - Bot badge (R2): the badge shows iff the *IsBot field is true.

    private val postBase = """"id":"p","userId":"u","authorName":"A","authorHandle":"a","content":"x","media":[],"hashtags":[],"replySettings":{"permission":"everyone","canChange":true},"timestamp":"t","createdAt":0,"likes":0,"reposts":0,"comments":0,"shares":0,"impressions":0"""
    private fun post(extra: String = "") = json.decodeFromString<Post>("{$postBase$extra}")

    @Test fun post_bot_author_decodes_with_custom_label() {
        val post = post(""","authorIsBot":true,"authorBotLabel":"Newsbot"""")
        assertTrue(post.authorIsBot)
        assertEquals("Newsbot", post.authorBotLabel)
        assertEquals("Newsbot", post.authorBadgeLabel)
    }

    @Test fun post_bot_author_without_label_falls_back_to_automated() {
        assertEquals("Automated", post(""","authorIsBot":true""").authorBadgeLabel)
        assertEquals("Automated", post(""","authorIsBot":true,"authorBotLabel":"   """").authorBadgeLabel)
        assertEquals("Automated", post(""","authorIsBot":true,"authorBotLabel":null""").authorBadgeLabel)
    }

    @Test fun post_badge_is_never_inferred_without_the_flag() {
        assertNull(post(""","authorBotLabel":"Newsbot"""").authorBadgeLabel)
        assertNull(post(""","authorIsBot":false,"authorBotLabel":"Newsbot"""").authorBadgeLabel)
        // coerceInputValues: an explicit null coerces to the default instead of failing the list.
        assertNull(post(""","authorIsBot":null""").authorBadgeLabel)
    }

    @Test fun reply_bot_author_fields_are_optional() {
        val base = """"id":"r1","postId":"p1","userId":"u","authorName":"A","authorHandle":"a","content":"hi","mentionedUsers":[],"timestamp":"t","createdAt":0,"likes":0,"reposts":0"""
        val human = json.decodeFromString<Reply>("{$base}")
        assertFalse(human.authorIsBot)
        assertNull(human.authorBadgeLabel)
        val bot = json.decodeFromString<Reply>("""{$base,"authorIsBot":true,"authorBotLabel":"Automated"}""")
        assertTrue(bot.authorIsBot)
        assertEquals("Automated", bot.authorBadgeLabel)
        assertEquals("Automated", json.decodeFromString<Reply>("""{$base,"authorIsBot":true}""").authorBadgeLabel)
    }

    @Test fun user_bot_fields_are_optional_and_fall_back() {
        val base = """"id":"u1","name":"A","username":"a""""
        val human = json.decodeFromString<User>("{$base}")
        assertFalse(human.isBot)
        assertNull(human.botLabel)
        assertNull(human.badgeLabel)
        assertEquals("Automated", json.decodeFromString<User>("""{$base,"isBot":true}""").badgeLabel)
        assertEquals("Market Bot", json.decodeFromString<User>("""{$base,"isBot":true,"botLabel":"Market Bot"}""").badgeLabel)
        assertNull(json.decodeFromString<User>("""{$base,"isBot":false,"botLabel":"Market Bot"}""").badgeLabel)
    }

    @Test fun user_stub_bot_fields_are_optional() {
        val base = """"id":"u1","name":"A","username":"a""""
        assertNull(json.decodeFromString<UserStub>("{$base}").badgeLabel)
        val bot = json.decodeFromString<UserStub>("""{$base,"isBot":true,"botLabel":"Automated"}""")
        assertTrue(bot.isBot)
        assertEquals("Automated", bot.badgeLabel)
    }

    @Test fun notification_actor_bot_fields_are_top_level_and_optional() {
        val base = """"id":"n1","type":"like","actorId":"u9","payload":{"userName":"Bot","userHandle":"bot"},"isRead":false,"createdAt":1"""
        val human = json.decodeFromString<LokipsNotification>("{$base}")
        assertFalse(human.actorIsBot)
        assertNull(human.actorBadgeLabel)
        val bot = json.decodeFromString<LokipsNotification>("""{$base,"actorIsBot":true,"actorBotLabel":"Automated"}""")
        assertTrue(bot.actorIsBot)
        assertEquals("Automated", bot.actorBadgeLabel)
        assertEquals("Automated", json.decodeFromString<LokipsNotification>("""{$base,"actorIsBot":true}""").actorBadgeLabel)
    }

    @Test fun cached_blocked_account_without_badge_label_still_decodes() {
        val old = json.decodeFromString<BlockedAccount>("""{"id":"u1","name":"A","username":"a","avatar":null}""")
        assertNull(old.badgeLabel)
    }

    // MARK: - Bot-free analytics (R3)

    @Test fun dashboard_decodes_bot_free_totals_and_top_posts() {
        val raw = """
          {"overview":{"totalPosts":3,"totalLikes":7,"totalReplies":2,"totalReposts":1,"totalImpressions":400,
                       "totalFollowers":5,"totalTools":0,"profileViews":9,"toolImpressions":0},
           "topPosts":[{"id":"p1","content":"hi","likes":7,"replies":2,"reposts":1,"impressions":400}],
           "topTools":[]}
        """.trimIndent()
        val d = json.decodeFromString<AnalyticsDashboard>(raw)
        assertEquals(2, d.overview.totalReplies)
        assertEquals(10, d.overview.totalEngagement)
        assertEquals(2.5, d.overview.engagementRate!!, 0.0001)
        assertEquals(2, d.topPosts.single().replies)
        assertEquals(1, d.topPosts.single().reposts)
    }

    @Test fun dashboard_from_older_server_leaves_new_fields_null() {
        val raw = """
          {"overview":{"totalPosts":3,"totalLikes":7,"totalReposts":1,"totalImpressions":400,
                       "totalFollowers":5,"totalTools":0,"profileViews":9},
           "topPosts":[{"id":"p1","content":"hi","likes":7,"impressions":400}]}
        """.trimIndent()
        val d = json.decodeFromString<AnalyticsDashboard>(raw)
        assertNull(d.overview.totalReplies)
        assertNull(d.overview.totalEngagement)
        assertNull(d.overview.engagementRate)
        assertNull(d.topPosts.single().replies)
        assertNull(d.topPosts.single().reposts)
    }

    @Test fun dashboard_engagement_rate_is_zero_without_impressions() {
        val raw = """{"overview":{"totalPosts":1,"totalLikes":1,"totalReplies":0,"totalReposts":0,"totalImpressions":0,"totalFollowers":0,"totalTools":0,"profileViews":0},"topPosts":[]}"""
        assertEquals(0.0, json.decodeFromString<AnalyticsDashboard>(raw).overview.engagementRate!!, 0.0)
    }
}
