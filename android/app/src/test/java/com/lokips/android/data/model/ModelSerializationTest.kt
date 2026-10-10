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

    // ── Blank 65 payloads ────────────────────────────────────────────────────

    private val postJson =
        """{"id":"p1","userId":"u1","authorName":"A","authorHandle":"a","content":"#cats","media":["https://cdn/x.mp4"],"mediaType":"video","hashtags":["cats"],"replySettings":{"permission":"everyone","canChange":true},"timestamp":"t","createdAt":1,"likes":0,"reposts":0,"comments":0,"shares":0,"impressions":12400}"""

    @Test fun feed_batch_carries_served_at() {
        val env = json.decodeFromString<PostListEnvelope>("""{"posts":[$postJson],"nextCursor":null,"servedAt":1759480000123}""")
        assertEquals(1_759_480_000_123L, env.servedAt)
        // Older servers / other lists: absent → null.
        assertNull(json.decodeFromString<PostListEnvelope>("""{"posts":[]}""").servedAt)
    }

    @Test fun new_posts_count_and_authors() {
        val r = json.decodeFromString<NewPostsResponse>(
            """{"count":7,"authors":[{"id":"u1","name":"Meera","username":"meera","avatar":"https://cdn/m.jpg"},{"id":"u2","name":"Arjun","username":"arjun","avatar":null}]}""",
        )
        assertEquals(7, r.count)
        assertEquals(listOf("meera", "arjun"), r.authors.map { it.username })
        assertNull(r.authors[1].avatar)
    }

    @Test fun search_results_carry_clips() {
        val r = json.decodeFromString<SearchResults>("""{"clips":[$postJson]}""")
        assertEquals(listOf("p1"), r.clips?.map { it.id })
        assertEquals(12_400, r.clips?.single()?.impressions)
        assertNull(json.decodeFromString<SearchResults>("""{"posts":[]}""").clips)
    }

    /** Search's curated cards are snake_case (the admin panel's contract), and only http(s) articles may open. */
    @Test fun search_cards_decode_snake_case_and_gate_article_urls() {
        val trending = json.decodeFromString<SearchTrendingResponse>(
            """{"hero":{"id":3,"slot":"trending_hero","kind":"topic_broadcast","badge_label":"Live · Delhi","badge_color":"purple",
                "headline":"Paper leak protest","hashtag":"#paperleak2026","article_url":null,"article_source":null,
                "chips":["#PaperLeak","Politics"],"post_count":19200,"cta_label":"View →","created_at":"2026-10-09T11:30:00.000Z"},
               "list":[{"rank":1,"hashtag":"#paperleak2026","post_count":19200,"category":"Politics"}]}""",
        )
        val hero = trending.hero!!
        assertFalse(hero.isArticle)
        assertEquals("Live · Delhi", hero.badgeLabel)
        assertEquals(19_200, hero.postCount)
        assertEquals(listOf("#PaperLeak", "Politics"), hero.chips)
        assertEquals("Politics", trending.list.single().category)
        assertNull(json.decodeFromString<SearchTrendingResponse>("""{"hero":null,"list":[]}""").hero)

        val news = json.decodeFromString<SearchNewsResponse>(
            """{"heroes":[],"features":[
                 {"id":9,"kind":"external_article","badge_label":"Mint · 3h","headline":"Nifty","article_url":"https://www.livemint.com/x","chips":null,"post_count":0,"cta_label":"Read Now →"},
                 {"id":10,"kind":"external_article","badge_label":"x","headline":"y","article_url":"javascript:alert(1)","post_count":0,"cta_label":"z"}]}""",
        )
        assertEquals("https://www.livemint.com/x", news.features[0].webUrl)
        assertTrue(news.features[0].chips.isEmpty()) // null coerces to the default
        assertNull(news.features[1].webUrl)
        assertEquals("HTTP://a.b", HeroCard(kind = "external_article", articleUrl = " HTTP://a.b ").webUrl)
    }

    @Test fun saved_opinions_decode_topics_and_opinions_with_their_topic() {
        val raw = """
          {"topics":[{"id":"t1","slug":"diwali2026","name":"L.diwali2026","description":"Diwali plans","logo":null,
                      "createdAt":1759000000000,"opinionCount":89,"views":6400,"creatorHandle":"diya","isSaved":true}],
           "opinions":[{"id":"o1","topicId":"t1","authorOpinionId":"opnion7X9K2M","text":"Kaju katli","avatarSeed":"s1",
                        "upvotes":145,"downvotes":3,"score":142,"views":5102,"createdAt":1759001000000,"myVote":"up",
                        "isSaved":true,"isMine":false,
                        "topic":{"id":"t1","slug":"diwali2026","name":"L.diwali2026","description":"Diwali plans"}}]}
        """.trimIndent()
        val r = json.decodeFromString<SavedOpinionsEnvelope>(raw)
        assertEquals("diya", r.topics.single().creatorHandle)
        val o = r.opinions.single()
        assertEquals("L.diwali2026", o.topic?.name)
        assertEquals(142, o.score)
        assertEquals("up", o.myVote)
    }

    @Test fun my_opinions_carry_the_viewers_opinion_id() {
        val r = json.decodeFromString<MyOpinionsEnvelope>("""{"opinionId":"opnion7X9K2M","handle":"bapu","opinions":[],"nextCursor":null}""")
        assertEquals("opnion7X9K2M", r.opinionId)
    }

    /**
     * Blank 65 E — the follow-list flow: another user's Followers list, then the
     * profile of the person tapped in it. Both payloads were captured from the
     * current backend (local run, 2026-10-03) and must decode cleanly, or the
     * tap would land on an error instead of the profile.
     */
    @Test fun follow_list_and_the_tapped_profile_decode() {
        val followers = json.decodeFromString<UserListResponse>(
            """{"users":[{"id":"usr_mus2puwy_8e17d3039a3d","name":"Alice Viewer","username":"alice65","bio":"","avatar":null,"banner":null,"type":"individual","isVerified":false,"verifiedAt":null,"isOnboarded":false,"allowMessages":true,"joinedDate":"2026-10-03T07:31:38.818Z","createdAt":1791012698818,"tagline":null,"industry":null,"companySize":null,"country":null,"city":null,"description":null,"currentRole":null,"professionalCompany":null,"companyLink":null,"website":null,"location":null,"pinnedPostId":null,"birthday":null,"skills":[],"isPrivate":false,"whoCanMessage":"everyone","subscriptionTier":"free","subscriptionStartedAt":null,"accountStatus":"active","deactivatedAt":null,"deletionScheduledAt":null,"cvPublished":false,"followers":0,"following":1,"postsCount":0,"interests":[],"followingList":[]},{"id":"usr_mus2pvee_c8d9b2c464b6","name":"Carol Fan","username":"carol65","bio":"","avatar":null,"banner":null,"type":"individual","isVerified":false,"verifiedAt":null,"isOnboarded":false,"allowMessages":true,"joinedDate":"2026-10-03T07:31:39.446Z","createdAt":1791012699446,"tagline":null,"industry":null,"companySize":null,"country":null,"city":null,"description":null,"currentRole":null,"professionalCompany":null,"companyLink":null,"website":null,"location":null,"pinnedPostId":null,"birthday":null,"skills":[],"isPrivate":false,"whoCanMessage":"everyone","subscriptionTier":"free","subscriptionStartedAt":null,"accountStatus":"active","deactivatedAt":null,"deletionScheduledAt":null,"cvPublished":false,"followers":1,"following":1,"postsCount":0,"interests":[],"followingList":[]}]}""",
        )
        assertEquals(listOf("alice65", "carol65"), followers.users.map { it.username })
        val tapped = followers.users.last()
        val profile = json.decodeFromString<UserProfileEnvelope>(
            """{"user":{"id":"usr_mus2pvee_c8d9b2c464b6","name":"Carol Fan","username":"carol65","bio":"","avatar":null,"banner":null,"type":"individual","isVerified":false,"verifiedAt":null,"isOnboarded":false,"allowMessages":true,"joinedDate":"2026-10-03T07:31:39.446Z","createdAt":1791012699446,"tagline":null,"industry":null,"companySize":null,"country":null,"city":null,"description":null,"currentRole":null,"professionalCompany":null,"companyLink":null,"website":null,"location":null,"pinnedPostId":null,"birthday":null,"skills":[],"isPrivate":false,"whoCanMessage":"everyone","subscriptionTier":"free","subscriptionStartedAt":null,"accountStatus":"active","deactivatedAt":null,"deletionScheduledAt":null,"cvPublished":false,"followers":1,"following":1,"postsCount":0,"interests":[],"followingList":["usr_mus2pv5z_a0ac15adcd5a"],"blockedByMe":false,"contactEmail":null}}""",
        )
        assertEquals(tapped.username, profile.user.username)
        assertEquals(1, profile.user.followers)
        assertFalse(profile.hasBlockedYou)
    }
}
