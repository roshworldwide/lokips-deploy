package com.lokips.android.ui.feature.auth

import com.lokips.android.core.auth.TokenStore
import com.lokips.android.core.network.ApiError
import com.lokips.android.core.network.AuthEventBus
import com.lokips.android.data.model.SignUpPendingResponse
import com.lokips.android.data.repository.AuthRepository
import com.lokips.android.store.AuthPhase
import com.lokips.android.data.model.UsernameAvailabilityResponse
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.feature.companies.CreateCompanyViewModel
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.Json
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import java.net.UnknownHostException

/**
 * Sign-up A1 / A2 (Blank 67, P-l): an exact availability check that never
 * claims "available" when it couldn't check, and a username taken while the
 * code was pending sends the user back to the username step — with a code
 * screen that isn't stuck on "Verifying…" afterwards.
 */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
class SignupUsernameTest {

    private val dispatcher = StandardTestDispatcher()

    @Before fun setUp() {
        Dispatchers.setMain(dispatcher)
        SignupDraft.clear()
    }

    @After fun tearDown() {
        Dispatchers.resetMain()
        SignupDraft.clear()
    }

    private val taken = ApiError.Conflict("username @maya was just taken — go back and choose another")

    @Test
    fun `the exact endpoint decides available, taken and invalid`() = runTest {
        val never: suspend (String) -> Boolean = { error("legacy check must not run") }
        assertEquals(UsernameStatus.AVAILABLE, lookUpUsername("maya", { UsernameAvailabilityResponse(true, null) }, never))
        assertEquals(UsernameStatus.TAKEN, lookUpUsername("maya", { UsernameAvailabilityResponse(false, "taken") }, never))
        assertEquals(UsernameStatus.INVALID, lookUpUsername("9x", { UsernameAvailabilityResponse(false, "invalid") }, never))
    }

    @Test
    fun `a failed check is unknown - never available`() = runTest {
        val offline: suspend (String) -> UsernameAvailabilityResponse = { throw ApiError.Network(UnknownHostException()) }
        assertEquals(UsernameStatus.UNKNOWN, lookUpUsername("maya", offline) { false })
        val limited: suspend (String) -> UsernameAvailabilityResponse = { throw ApiError.RateLimited(30) }
        assertEquals(UsernameStatus.UNKNOWN, lookUpUsername("maya", limited) { false })
        assertTrue(UsernameStatus.UNKNOWN.allowsNext())
        assertFalse(UsernameStatus.TAKEN.allowsNext())
    }

    @Test
    fun `an older server without the endpoint falls back to the old check`() = runTest {
        val missing: suspend (String) -> UsernameAvailabilityResponse = { throw ApiError.NotFound(null) }
        assertEquals(UsernameStatus.TAKEN, lookUpUsername("maya", missing) { true })
        assertEquals(UsernameStatus.AVAILABLE, lookUpUsername("maya", missing) { false })
        assertEquals(UsernameStatus.UNKNOWN, lookUpUsername("maya", missing) { throw ApiError.Network(UnknownHostException()) })
    }

    @Test
    fun `a username 409 on the code returns to step 2 and leaves no stuck Verifying`() = runTest(dispatcher) {
        SignupDraft.email = "maya@example.com"
        SignupDraft.username = "maya"
        val session = mockk<SessionManager>(relaxed = true) {
            every { pendingEmail } returns "maya@example.com"
            every { user } returns null
            coEvery { confirmEmailOtp(any(), any()) } throws taken
        }
        val vm = EmailVerificationViewModel(session)
        vm.onCodeChange("123456")

        vm.verify()
        advanceUntilIdle()

        assertEquals(2, SignupDraft.resumeStep)
        assertEquals(taken.reason, SignupDraft.resumeError)
        assertFalse(vm.state.value.isSubmitting)
        assertEquals("", vm.state.value.code)
        coVerify { session.cancelPendingAccount() }
    }

    @Test
    fun `back on the code screen goes one step back with the draft kept`() = runTest(dispatcher) {
        SignupDraft.email = "maya@example.com"
        SignupDraft.password = "secret123"
        val session = mockk<SessionManager>(relaxed = true) { every { pendingEmail } returns "maya@example.com" }
        val vm = EmailVerificationViewModel(session)

        vm.goBack()
        advanceUntilIdle()

        assertEquals(3, SignupDraft.resumeStep)
        assertEquals("secret123", SignupDraft.password)
        coVerify { session.cancelPendingAccount() }
    }

    // ── Company signup ───────────────────────────────────────────────────

    private fun companyAtCodeStep(session: SessionManager): CreateCompanyViewModel {
        val vm = CreateCompanyViewModel(
            context = RuntimeEnvironment.getApplication(),
            companyRepository = mockk(relaxed = true),
            uploadRepository = mockk(relaxed = true),
            authRepository = mockk(relaxed = true) {
                coEvery { usernameAvailable(any()) } returns UsernameAvailabilityResponse(true, null)
            },
            sessionManager = session,
            draftStore = mockk(relaxed = true),
        )
        vm.setName("Acme Labs")
        vm.setUsername("acmelabs")
        vm.setIndustry("Technology")
        vm.setSize("1-10 employees")
        vm.advance() // → 2
        vm.setEmail("hello@acme.io")
        vm.setCity("Pune")
        vm.advance() // → 3
        vm.setDescription("We build things.")
        vm.advance() // → 4
        vm.setAdminEmail("admin@acme.io")
        vm.setPassword("password123")
        vm.setConfirmPassword("password123")
        vm.advance() // → signup → 5
        return vm
    }

    private fun signedOutSession(lastError: ApiError? = null) = mockk<SessionManager>(relaxed = true) {
        every { isSignedIn } returns false
        every { user } returns null
        every { this@mockk.lastError } returns MutableStateFlow(lastError)
    }

    @Test
    fun `company - a username 409 on the code goes back to step 1 with every field kept`() = runTest(dispatcher) {
        val session = signedOutSession()
        coEvery { session.confirmEmailOtp(any(), any()) } throws taken
        val vm = companyAtCodeStep(session)
        advanceUntilIdle()
        assertEquals(5, vm.ui.value.step)

        vm.setVerificationCode("123456")
        vm.advance()
        advanceUntilIdle()

        val ui = vm.ui.value
        assertEquals(1, ui.step)
        assertEquals(taken.reason, ui.usernameError)
        assertEquals(UsernameStatus.TAKEN, ui.usernameStatus)
        assertEquals("Acme Labs", ui.name)
        assertEquals("hello@acme.io", ui.email)
        assertEquals("admin@acme.io", ui.adminEmail)
        assertEquals("password123", ui.password)
        assertFalse(ui.isVerifying)
        // Editing the ID clears the server's message.
        vm.setUsername("acmelabs2")
        assertNull(vm.ui.value.usernameError)
    }

    @Test
    fun `company - back on the code step returns to step 4 with everything kept`() = runTest(dispatcher) {
        val vm = companyAtCodeStep(signedOutSession())
        advanceUntilIdle()
        assertEquals(5, vm.ui.value.step)
        vm.back()
        assertEquals(4, vm.ui.value.step)
        assertEquals("admin@acme.io", vm.ui.value.adminEmail)
        assertEquals("password123", vm.ui.value.confirmPassword)
        assertEquals("acmelabs", vm.ui.value.username)
    }

    @Test
    fun `each accepted signup is a new attempt, so the code screen gets fresh state`() = runTest(dispatcher) {
        val auth = mockk<AuthRepository>()
        coEvery { auth.signUp(any(), any(), any(), any(), any(), any()) } returns SignUpPendingResponse(email = "a@b.co")
        val tokens = mockk<TokenStore>(relaxed = true) { every { read() } returns null }
        val s = SessionManager(
            auth, tokens, AuthEventBus(), mockk(relaxed = true), Json { ignoreUnknownKeys = true },
            mockk(relaxed = true), RuntimeEnvironment.getApplication(), CoroutineScope(Dispatchers.Unconfined),
        )
        s.signUp("A", "first", "a@b.co", "password1")
        val first = s.phase.value as AuthPhase.PendingEmailVerification
        s.signUp("A", "second", "a@b.co", "password1")
        val second = s.phase.value as AuthPhase.PendingEmailVerification
        assertEquals(first.email, second.email)
        assertTrue(second.attempt > first.attempt)
        verify(exactly = 0) { tokens.write(any()) }
    }
}
