package com.lokips.android.ui.feature.auth

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.network.ApiError
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.EmojiCircle
import com.lokips.android.ui.components.OtpBoxesField
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

data class EmailVerificationUiState(
    val code: String = "",
    val error: String? = null,
    val isSubmitting: Boolean = false,
    val resendCooldown: Int = 30,
    /** Address the code went to. For a pending signup there is no user to read it from. */
    val email: String = "",
)

@HiltViewModel
class EmailVerificationViewModel @Inject constructor(
    private val sessionManager: SessionManager,
) : ViewModel() {

    private val _state = MutableStateFlow(
        EmailVerificationUiState(email = sessionManager.pendingEmail ?: sessionManager.user?.email ?: ""),
    )
    val state: StateFlow<EmailVerificationUiState> = _state.asStateFlow()

    val email: String get() = _state.value.email

    /** True while no account exists yet — the confirm call is what creates it. */
    private val isPendingSignup: Boolean get() = sessionManager.pendingEmail != null

    private var didRequest = false

    /**
     * Fire the initial OTP request once (iOS `.task { guard !didRequest }`).
     *
     * [pendingEmail] is supplied by the root gate for the post-signup flow, where
     * there is no signed-in user to read an address from.
     *
     * Signup now sends the verification email itself, so in the pending flow we
     * only start the resend timer — re-requesting would email a second code.
     */
    fun onAppear(pendingEmail: String? = null) {
        val resolved = pendingEmail?.takeIf { it.isNotBlank() }
            ?: sessionManager.pendingEmail
            ?: sessionManager.user?.email
        if (resolved != null && resolved != _state.value.email) {
            _state.value = _state.value.copy(email = resolved)
        }
        if (didRequest) return
        didRequest = true
        if (isPendingSignup) {
            startCooldown()
            return
        }
        viewModelScope.launch {
            try {
                sessionManager.requestEmailOtp(_state.value.email.ifBlank { null })
                startCooldown()
            } catch (e: Exception) {
                _state.value = _state.value.copy(error = "Could not send a code. Tap “Resend code” to try again.")
            }
        }
    }

    fun onCodeChange(code: String) {
        _state.value = _state.value.copy(code = code)
    }

    /**
     * Confirm the code. For a pending signup this is the call that CREATES the
     * account: SessionManager persists the returned token + user and flips to
     * SignedIn, so the gate advances to onboarding. For an existing account it
     * just refreshes `me`. Either way the gate routes away — no manual onDone.
     */
    fun verify() {
        if (_state.value.isSubmitting) return
        _state.value = _state.value.copy(isSubmitting = true)
        viewModelScope.launch {
            try {
                val wasPendingSignup = isPendingSignup
                sessionManager.confirmEmailOtp(_state.value.code, _state.value.email.ifBlank { null })
                if (wasPendingSignup) SignupDraft.clear() // the account exists now
                _state.value = _state.value.copy(isSubmitting = false)
            } catch (e: ApiError.Conflict) {
                // A pending signup doesn't hold its username (backend migration
                // 051): someone verified with it first. Back to the username
                // step with everything else kept, rather than "Invalid code".
                if (isPendingSignup && e.isUsernameConflict() && SignupDraft.hasData) {
                    SignupDraft.resumeStep = 2
                    SignupDraft.resumeError = e.reason
                    // Leave nothing behind: the next attempt gets a fresh
                    // instance (keyed per attempt), but a stuck "Verifying…"
                    // here is exactly what blocked the retry (Blank 67, A1).
                    _state.value = _state.value.copy(isSubmitting = false, code = "", error = null)
                    sessionManager.cancelPendingAccount()
                } else {
                    _state.value = _state.value.copy(isSubmitting = false, error = e.message, code = "")
                }
            } catch (e: Exception) {
                _state.value = _state.value.copy(isSubmitting = false, error = "Invalid code. Please try again.", code = "")
            }
        }
    }

    fun resend() {
        viewModelScope.launch {
            try {
                sessionManager.requestEmailOtp(_state.value.email.ifBlank { null })
                startCooldown()
            } catch (e: Exception) {
                _state.value = _state.value.copy(error = "Could not resend the code.")
            }
        }
    }

    /**
     * "← Go back" — abandon this half-finished signup and return to the previous
     * account if there is one (else the landing flow). For a pending signup there
     * is nothing to remove or revoke: the account was never created. For a legacy
     * unverified account it drops the entry from the local switcher WITHOUT
     * calling signOut(), which used to revoke the brand-new session → "session
     * expired" when re-selecting it later.
     */
    fun goBack() {
        // A signup awaiting its code goes back ONE step — to the wizard's
        // password step with every field kept — not to the start.
        if (isPendingSignup && SignupDraft.hasData) SignupDraft.resumeStep = 3
        viewModelScope.launch { sessionManager.cancelPendingAccount() }
    }

    private fun startCooldown() {
        _state.value = _state.value.copy(resendCooldown = 30)
        viewModelScope.launch {
            while (_state.value.resendCooldown > 0) {
                delay(1000)
                _state.value = _state.value.copy(resendCooldown = _state.value.resendCooldown - 1)
            }
        }
    }
}

/**
 * Post-signup email-verification gate — port of iOS `EmailVerificationView`.
 * Centred: 📧 circle, masked email, six auto-advancing code boxes that auto-submit
 * on the sixth digit, a 30s resend timer, and "← Go back".
 *
 * Two entry points, both handled by the same VM:
 *  - `AuthPhase.PendingEmailVerification` — no account exists yet; the gate passes
 *    the reserved [pendingEmail] and confirming the code creates the account;
 *  - `AuthPhase.SignedIn` with `emailVerified == false` (e.g. a legacy account) —
 *    [pendingEmail] is null and the address comes from the signed-in user.
 *
 * On success SessionManager updates the phase and the root gate routes onward —
 * no manual onDone needed.
 */
@Composable
fun EmailVerificationScreen(
    pendingEmail: String? = null,
    onDone: () -> Unit = {},
    viewModel: EmailVerificationViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()

    LaunchedEffect(pendingEmail) { viewModel.onAppear(pendingEmail) }
    // System back on a pending signup's code = "← Go back" (one step back).
    // Without it, back on this root-level screen closed the app. A legacy
    // signed-in unverified account keeps the system default.
    BackHandler(enabled = pendingEmail != null) { viewModel.goBack(); onDone() }

    val masked = remember(state.email) { maskEmail(state.email) }

    EmailVerificationContent(
        state = state,
        maskedEmail = masked,
        onCodeChange = viewModel::onCodeChange,
        onComplete = { viewModel.verify() },
        onResend = { viewModel.resend() },
        onGoBack = { viewModel.goBack(); onDone() },
    )
}

/**
 * Stateless body of [EmailVerificationScreen] — the centred email-OTP form.
 * Extracted for headless rendering.
 */
@Composable
internal fun EmailVerificationContent(
    state: EmailVerificationUiState,
    maskedEmail: String,
    onCodeChange: (String) -> Unit,
    onComplete: () -> Unit,
    onResend: () -> Unit,
    onGoBack: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val masked = maskedEmail

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .padding(horizontal = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Spacer(Modifier.height(20.dp))
        EmojiCircle(emoji = "📧")
        Spacer(Modifier.height(16.dp))

        Text("Verify your email", style = LokipsType.sans(22, FontWeight.Black), color = colors.ink, modifier = Modifier.padding(bottom = 4.dp))

        Text(
            buildAnnotatedString {
                withStyle(SpanStyle(color = colors.muted)) { append("We sent a 6-digit code to ") }
                withStyle(SpanStyle(color = colors.ink, fontWeight = FontWeight.Bold)) { append(masked) }
            },
            style = LokipsType.sans(14),
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(bottom = 24.dp),
        )

        OtpBoxesField(
            code = state.code,
            onCodeChange = onCodeChange,
            hasError = state.error != null,
            onComplete = onComplete,
        )
        Spacer(Modifier.height(16.dp))

        if (state.error != null) {
            Text(state.error!!, style = LokipsType.sans(13), color = colors.error, modifier = Modifier.padding(bottom = 12.dp))
        }
        if (state.isSubmitting) {
            Text("Verifying...", style = LokipsType.sans(14), color = colors.blue, modifier = Modifier.padding(bottom = 12.dp))
        }

        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            modifier = Modifier.padding(bottom = 24.dp),
        ) {
            Text("Didn't receive the code?", style = LokipsType.sans(14), color = colors.muted)
            if (state.resendCooldown > 0) {
                Text("Resend in ${state.resendCooldown}s", style = LokipsType.sans(14), color = colors.muted)
            } else {
                Text(
                    "Resend code",
                    style = LokipsType.sans(14, FontWeight.SemiBold),
                    color = colors.blue,
                    modifier = Modifier.clickable { onResend() },
                )
            }
        }

        Text(
            "← Go back",
            style = LokipsType.sans(14),
            color = colors.muted,
            modifier = Modifier.clickable { onGoBack() },
        )
    }
}

/** Web: `email.replace(/(.{2})(.*)(@.*)/, …)` — keep 2, star up to 5, keep domain. */
private fun maskEmail(email: String): String {
    val at = email.indexOf('@')
    if (at < 0) return email
    val local = email.substring(0, at)
    if (local.length <= 2) return email
    val domain = email.substring(at)
    val stars = "*".repeat(minOf(local.length - 2, 5))
    return local.take(2) + stars + domain
}
