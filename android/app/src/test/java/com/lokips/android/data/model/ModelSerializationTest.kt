package com.lokips.android.data.model

import kotlinx.serialization.json.Json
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

    @Test fun opinion_thread_decodes_without_author_identity() {
        val raw = """
          {"topic":{"id":"ltp_1","slug":"diwali2026","name":"L.diwali2026","description":"Plans?","logo":null,
                    "createdAt":1,"opinionCount":1,"views":12,"creatorHandle":"alice","isSaved":true},
           "opinions":[{"id":"opn_1","topicId":"ltp_1","authorOpinionId":"opinion7X9K2M","text":"Love it",
                        "avatarSeed":"draft-ab12cd34","upvotes":3,"downvotes":1,"views":40,"createdAt":2,
                        "myVote":"up","isSaved":false,"isMine":false}],
           "nextCursor":null,"focus":null}
        """.trimIndent()
        val d = json.decodeFromString<LTopicDetailEnvelope>(raw)
        assertEquals("alice", d.topic.creatorHandle)
        assertTrue(d.topic.isSaved)
        val o = d.opinions.single()
        assertEquals("opinion7X9K2M", o.authorOpinionId)
        assertEquals(2, o.score)
        assertEquals("up", o.myVote)
        assertFalse(o.isMine)
        assertNull(o.topic)
        assertNull(d.focus)
    }

    @Test fun my_opinions_carry_their_topic_and_self_user_gets_opinion_id() {
        val mine = json.decodeFromString<MyOpinionsEnvelope>(
            """{"opinionId":"opinionABC123","handle":"n","opinions":[{"id":"o","topicId":"t","authorOpinionId":"opinionABC123","text":"b","avatarSeed":"s","createdAt":1,"myVote":null,"isMine":true,"topic":{"id":"t","slug":"T","name":"L.T","description":"d"}}],"nextCursor":"c"}""",
        )
        assertEquals("L.T", mine.opinions.single().topic?.name)
        assertNull(mine.opinions.single().myVote)
        assertEquals("c", mine.nextCursor)
        val user = json.decodeFromString<User>("""{"id":"u","name":"N","username":"n","opinionId":"opinionABC123"}""")
        assertEquals("opinionABC123", user.opinionId)
    }
}
