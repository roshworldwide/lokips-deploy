package com.lokips.android.data.repository

import com.lokips.android.core.common.MutedWords
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.remote.LokipsApi
import com.lokips.android.data.repository.PostRepository.FeedKind
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory

/**
 * `GET /feed` carries the viewer's muted words. A server that doesn't know the
 * parameter rejects it with a 400 (its query schema is strict); the feed is
 * then asked for once more without it, as iOS and web do, instead of leaving
 * everyone with a muted word without a Social feed or Videos.
 */
class PostRepositoryMutedFallbackTest {
    private val json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
        explicitNulls = false
        isLenient = true
    }
    private val server = MockWebServer().apply { start() }

    @After fun tearDown() = server.shutdown()

    private fun repository(muted: String?): PostRepository {
        val api = Retrofit.Builder()
            .baseUrl(server.url("/api/v1/"))
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(LokipsApi::class.java)
        val mutedWords = mockk<MutedWords> { every { feedQuery() } returns muted }
        return PostRepository(api, json, mutedWords)
    }

    private fun enqueue(code: Int, body: String) =
        server.enqueue(MockResponse().setResponseCode(code).setHeader("Content-Type", "application/json").setBody(body))

    private val page = """{"posts":[],"nextCursor":"next"}"""

    @Test fun an_unknown_muted_key_is_retried_once_without_it() = runTest {
        enqueue(400, """{"error":"Bad Request","message":"Unrecognized key(s) in object: 'muted'","statusCode":400}""")
        enqueue(200, page)

        val result = repository("crypto\nspoilers")
            .feed(FeedKind.FOR_YOU, cursor = "c1", contentType = "video")

        assertEquals("next", result.nextCursor)
        assertEquals(2, server.requestCount)
        val first = server.takeRequest().requestUrl!!
        assertEquals("crypto\nspoilers", first.queryParameter("muted"))
        val retry = server.takeRequest().requestUrl!!
        assertNull(retry.queryParameter("muted"))
        // Everything else about the request stays the same.
        assertEquals("c1", retry.queryParameter("cursor"))
        assertEquals("video", retry.queryParameter("contentType"))
        assertEquals("20", retry.queryParameter("limit"))
    }

    @Test fun a_validation_error_on_muted_is_retried_without_it() = runTest {
        enqueue(400, """{"error":"ValidationError","details":[{"path":"muted","message":"at most 50 muted words"}]}""")
        enqueue(200, page)

        val result = repository("crypto").feed(FeedKind.FOR_YOU, cursor = null)

        assertEquals("next", result.nextCursor)
        assertEquals("crypto", server.takeRequest().requestUrl!!.queryParameter("muted"))
        assertNull(server.takeRequest().requestUrl!!.queryParameter("muted"))
    }

    @Test fun other_failures_are_not_retried() = runTest {
        enqueue(500, """{"message":"Boom"}""")
        enqueue(200, page)

        val error = runCatching { repository("crypto").feed(FeedKind.FOR_YOU, cursor = null) }.exceptionOrNull()

        assertTrue(error is ApiError.Server && error.statusCode == 500)
        assertEquals(1, server.requestCount)
    }

    @Test fun without_muted_words_a_400_is_not_retried() = runTest {
        enqueue(400, """{"message":"Bad request"}""")
        enqueue(200, page)

        val error = runCatching { repository(null).feed(FeedKind.FOR_YOU, cursor = null) }.exceptionOrNull()

        assertTrue(error is ApiError.Server && error.statusCode == 400)
        assertEquals(1, server.requestCount)
        assertNull(server.takeRequest().requestUrl!!.queryParameter("muted"))
    }
}
