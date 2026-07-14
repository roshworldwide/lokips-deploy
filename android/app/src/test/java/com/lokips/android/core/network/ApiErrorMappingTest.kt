package com.lokips.android.core.network

import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import retrofit2.HttpException
import retrofit2.Response
import java.io.IOException

/** Mirrors the iOS `HTTPClient.decode` status → typed-error mapping. */
class ApiErrorMappingTest {
    private val json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
        explicitNulls = false
        isLenient = true
    }

    private fun http(code: Int, body: String): HttpException =
        HttpException(Response.error<Any>(code, body.toResponseBody("application/json".toMediaType())))

    private suspend fun mapped(code: Int, body: String = "{}"): ApiError =
        runCatching { apiCall(json) { throw http(code, body) } }.exceptionOrNull() as ApiError

    @Test fun maps_401_to_unauthorized() = runTest {
        assertTrue(mapped(401) is ApiError.Unauthorized)
    }

    @Test fun maps_403_to_forbidden_with_message() = runTest {
        val e = mapped(403, """{"message":"Nope"}""")
        assertTrue(e is ApiError.Forbidden)
        assertEquals("Nope", (e as ApiError.Forbidden).reason)
    }

    @Test fun maps_404_to_not_found() = runTest {
        assertTrue(mapped(404) is ApiError.NotFound)
    }

    @Test fun maps_409_to_conflict() = runTest {
        assertTrue(mapped(409) is ApiError.Conflict)
    }

    @Test fun maps_400_with_details_to_validation() = runTest {
        val e = mapped(400, """{"error":"ValidationError","details":[{"path":"email","message":"Invalid email"}]}""")
        assertTrue(e is ApiError.Validation)
        e as ApiError.Validation
        assertEquals("email", e.fields.first().path)
        assertEquals("Invalid email", e.fields.first().message)
    }

    @Test fun maps_400_without_details_to_server() = runTest {
        assertTrue(mapped(400, """{"message":"Bad request"}""") is ApiError.Server)
    }

    @Test fun maps_429_to_rate_limited() = runTest {
        assertTrue(mapped(429) is ApiError.RateLimited)
    }

    @Test fun maps_500_to_server_with_requestId() = runTest {
        val e = mapped(500, """{"message":"Boom","requestId":"abc"}""")
        assertTrue(e is ApiError.Server)
        e as ApiError.Server
        assertEquals(500, e.statusCode)
        assertEquals("abc", e.requestId)
    }

    @Test fun maps_ioexception_to_network() = runTest {
        val e = runCatching { apiCall(json) { throw IOException("offline") } }.exceptionOrNull()
        assertTrue(e is ApiError.Network)
    }
}
