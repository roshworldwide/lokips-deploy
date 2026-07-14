package com.lokips.android.ui.feature.auth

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
)

@HiltViewModel
class EmailVerificationViewModel @Inject constructor(
    private val sessionManager: SessionManager,
) : ViewModel() {

    private val _state = MutableStateFlow(EmailVerificationUiState())
    val state: StateFlow<EmailVerificationUiState> = _state.asStateFlow()

    val email: String get() = sessionManager.user?.email ?: ""

    private var didRequest = false

    /** Fire the initial OTP request once (iOS `.task { guard !didRequest }`). */
    fun onAppear() {
        if (didRequest) return
        didRequest = true
        viewModelScope.launch {
            try {
                sessionManager.requestEmailOtp()
                startCooldown()
            } catch (e: Exception) {
                _state.value = _state.value.copy(error = "Could not send a code. Tap “Resend code” to try again.")
            }
        }
    }

    fun onCodeChange(code: String) {
        _state.value = _state.value.copy(code = code)
    }

    /** Confirm; on success SessionManager refreshes `me` and the gate routes away. */
    fun verify() {
        if (_state.value.isSubmitting) return
        _state.value = _state.value.copy(isSubmitting = true)
        viewModelScope.launch {
            try {
                sessionManager.confirmEmailOtp(_state.value.code)
                _state.value = _state.value.copy(isSubmitting = false)
            } catch (e: Exception) {
                _state.value = _state.value.copy(isSubmitting = false, error = "Invalid code. Please try again.", code = "")
            }
        }
    }

    fun resend() {
        viewModelScope.launch {
            try {
                sessionManager.requestEmailOtp()
                startCooldown()
            } catch (e: Exception) {
                _state.value = _state.value.copy(error = "Could not resend the code.")
            }
        }
    }

    /** "← Go back" — sign out; the root gate returns to the landing flow. */
    fun signOut() {
        viewModelScope.launch { sessionManager.signOut() }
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
 * on the sixth digit, a 30s resend timer, and "← Go back" (signs out). On success
 * SessionManager refreshes the user and the root gate routes onward — no manual
 * onDone needed.
 */
@Composable
fun EmailVerificationScreen(
    onDone: () -> Unit = {},
    viewModel: EmailVerificationViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()

    LaunchedEffect(Unit) { viewModel.onAppear() }

    val masked = remember(viewModel.email) { maskEmail(viewModel.email) }

    EmailVerificationContent(
        state = state,
        maskedEmail = masked,
        onCodeChange = viewModel::onCodeChange,
        onComplete = { viewModel.verify() },
        onResend = { viewModel.resend() },
        onGoBack = { viewModel.signOut(); onDone() },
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
