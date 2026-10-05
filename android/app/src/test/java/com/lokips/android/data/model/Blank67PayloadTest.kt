package com.lokips.android.data.model

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The Blank 67 backend contract, decoded the way the app's Json is configured:
 * every new field is optional, so today's server (without them) still decodes
 * and the new one fills them in.
 */
class Blank67PayloadTest {
    private val json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
        explicitNulls = false
        isLenient = true
    }

    @Test fun follow_response_new_and_old_shapes() {
        val now = json.decodeFromString<FollowResponse>("""{"ok":true,"isFollowing":false,"pending":true,"followers":42}""")
        assertFalse(now.isFollowing)
        assertTrue(now.pending)
        assertEquals(42, now.followers)
        // Today's server: no count.
        val old = json.decodeFromString<FollowResponse>("""{"ok":true,"isFollowing":true,"pending":false}""")
        assertTrue(old.isFollowing)
        assertNull(old.followers)
    }

    @Test fun profile_viewer_fields_are_optional() {
        val signedIn = json.decodeFromString<UserProfileEnvelope>(
            """{"user":{"id":"u","name":"B","username":"bea","isPrivate":true,"isLocked":true,"isFollowing":false,"isFollowRequested":true,"followsYou":true}}""",
        ).user
        assertEquals(false, signedIn.isFollowing)
        assertEquals(true, signedIn.isFollowRequested)
        assertEquals(true, signedIn.followsYou)
        val anonymous = json.decodeFromString<UserProfileEnvelope>("""{"user":{"id":"u","name":"B","username":"bea"}}""").user
        assertNull(anonymous.isFollowing)
        assertNull(anonymous.isFollowRequested)
    }

    @Test fun send_response_carries_the_hydrated_share() {
        val env = json.decodeFromString<MessageEnvelope>(
            """{"message":{"id":"m","conversationId":"c","senderId":"me","body":"","mediaUrl":null,"document":null,
               "replyTo":null,"createdAt":1,"readAt":null,"sharedPostId":"p","deletedForEveryone":false,
               "sharedPost":{"id":"p","media":["https://x/clip.mp4"],"mediaType":"video","content":"",
               "author":{"id":"a","username":"maya","name":"Maya","avatar":null},
               "mediaMeta":[{"width":1080,"height":1920,"duration":3.2}]}}}""",
        )
        val shared = env.message.sharedPost!!
        assertTrue(shared.isVideo)
        assertEquals(1080, shared.firstMediaSize?.width)
        assertEquals("📹 Shared a clip", env.message.preview)
    }

    @Test fun a_share_the_viewer_cannot_open_keeps_its_id() {
        val m = json.decodeFromString<Message>(
            """{"id":"m","conversationId":"c","senderId":"u","body":"","createdAt":1,"sharedPostId":"p","sharedPost":null}""",
        )
        assertEquals("p", m.sharedPostId)
        assertNull(m.sharedPost)
        assertEquals("Shared a post", m.preview)
    }

    @Test fun username_availability() {
        val taken = json.decodeFromString<UsernameAvailabilityResponse>("""{"available":false,"reason":"taken"}""")
        assertFalse(taken.available)
        assertEquals("taken", taken.reason)
        assertTrue(json.decodeFromString<UsernameAvailabilityResponse>("""{"available":true,"reason":null}""").available)
    }

    @Test fun post_media_meta_is_optional_and_lenient() {
        val raw = """{"id":"p","userId":"u","authorName":"A","authorHandle":"a","content":"","media":["https://x/a.mov"],
            "hashtags":[],"replySettings":{"permission":"everyone","canChange":true},"timestamp":"t","createdAt":1,
            "likes":0,"reposts":0,"comments":0,"shares":0,"impressions":0,"mediaMeta":[null]}"""
        val post = json.decodeFromString<Post>(raw)
        assertNull(post.mediaMeta.first())
        // No mediaType at all: a .mov is still a clip (P-f).
        assertTrue(post.isVideo)
    }
}
