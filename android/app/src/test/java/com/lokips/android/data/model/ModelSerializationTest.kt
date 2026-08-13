package com.lokips.android.data.model

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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

    @Test fun job_carries_viewer_application_state() {
        val raw = """
          {"hasApplied":true,"applicationStatus":"shortlisted","id":"j1","publisherId":"u1","title":"Android Engineer",
           "company":"Lokips","location":"Remote","mode":"remote","type":"full_time","salary":"₹40L","experience":"5y",
           "description":"d","skills":[],"tags":[],"isHot":false,"hotUntil":null,"createdAt":1}
        """.trimIndent()
        val job = json.decodeFromString<Job>(raw)
        assertTrue(job.hasApplied)
        assertEquals(JobApplicationStatus.SHORTLISTED, job.applicationStatus)
        assertEquals("Applied · Shortlisted", job.appliedLabel)
    }

    @Test fun job_without_viewer_state_defaults_to_not_applied() {
        val raw = """{"id":"j2","publisherId":"u1","title":"T","description":"d","skills":[],"tags":[],"createdAt":1}"""
        val job = json.decodeFromString<Job>(raw)
        assertFalse(job.hasApplied)
        assertEquals(null, job.applicationStatus)
    }

    @Test fun application_row_decodes_the_whole_submitted_form() {
        val raw = """
          {"applicantId":"a1","name":"Priya","username":"priya","avatar":null,"status":"pending","isHot":true,
           "coverNote":null,"appliedAt":2,"email":"p@x.com","phone":"+91 90000 00000","currentRole":"SDE II",
           "experience":"4-5 years","expectedSalary":"₹30L/yr","noticePeriod":"30 days",
           "whyInterested":"I love the product.","applicantTagline":"Android dev","applicantLocation":"Pune"}
        """.trimIndent()
        val row = json.decodeFromString<JobApplicationRow>(raw)
        assertEquals("p@x.com", row.email)
        assertEquals("30 days", row.noticePeriod)
        assertEquals("Pune", row.applicantLocation)
        // No cover letter → the row preview falls back to the "why interested" answer.
        assertEquals("I love the product.", row.notePreview)
    }

    @Test fun user_decodes_and_phone_gate_within_grace() {
        val raw = """{"id":"u1","name":"A","username":"a","email":"a@b.c","bio":"","type":"individual","joinedDate":"2026-01-01","createdAt":${System.currentTimeMillis()},"subscriptionTier":"free","followers":0,"following":0,"interests":[],"followingList":[]}"""
        val user = json.decodeFromString<User>(raw)
        assertEquals(UserType.INDIVIDUAL, user.type)
        assertFalse(user.mustVerifyPhone) // just signed up → inside the 24h grace window
    }
}
