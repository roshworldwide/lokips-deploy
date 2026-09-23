package com.lokips.android.ui.feature.auth

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.repository.AuthRepository
import com.lokips.android.ui.components.EmojiCircle
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.components.OtpBoxesField
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

/** Reset flow steps — port of iOS `ForgotPasswordView.Step`. */
enum class ResetStep { FIND, CODE, NEWPASS, DONE }

/**
 * Who is running the reset, which decides both the copy and where the flow ends.
 *
 * The endpoint is the same either way, and it revokes every session for the
 * account (`revokeAllSessions` in the backend's `/auth/password-reset/confirm-code`),
 * so a signed-in user who changes their password is holding a dead token the
 * moment it succeeds — [CHANGE] therefore has to end in a sign-out, not a
 * dismissed sheet.
 */
enum class ResetMode {
    /** Signed out, reached from Login. Ends back on Login. */
    FORGOT,

    /** Signed in, reached from Settings › Account. Ends signed out, on Login. */
    CHANGE,
}

data class ForgotPasswordUiState(
    val step: ResetStep = ResetStep.FIND,
    val isLoading: Boolean = false,
    val error: String? = null,
)

@HiltViewModel
class ForgotPasswordViewModel @Inject constructor(
    private val authRepository: AuthRepository,
) : ViewModel() {

    private val _state = MutableStateFlow(ForgotPasswordUiState())
    val state: StateFlow<ForgotPasswordUiState> = _state.asStateFlow()

    fun find(identifier: String) {
        _state.value = _state.value.copy(isLoading = true, error = null)
        viewModelScope.launch {
            try {
                authRepository.requestPasswordReset(identifier)
                _state.value = _state.value.copy(isLoading = false, step = ResetStep.CODE)
            } catch (e: Exception) {
                _state.value = _state.value.copy(isLoading = false, error = "Something went wrong. Try again.")
            }
        }
    }

    /** Step 2 is purely local validation in iOS — advance once 6 digits are present. */
    fun submitCode(code: String) {
        if (code.length != 6) {
            _state.value = _state.value.copy(error = "Enter the 6-digit code.")
        } else {
            _state.value = _state.value.copy(error = null, step = ResetStep.NEWPASS)
        }
    }

    fun reset(identifier: String, code: String, newPassword: String, confirmPassword: String) {
        when {
            newPassword.length < 8 -> {
                _state.value = _state.value.copy(error = "Password must be at least 8 characters"); return
            }
            newPassword != confirmPassword -> {
                _state.value = _state.value.copy(error = "Passwords do not match"); return
            }
        }
        _state.value = _state.value.copy(isLoading = true, error = null)
        viewModelScope.launch {
            try {
                authRepository.confirmPasswordReset(identifier, code, newPassword)
                _state.value = _state.value.copy(isLoading = false, step = ResetStep.DONE)
            } catch (e: Exception) {
                _state.value = _state.value.copy(isLoading = false, error = "Invalid or expired code.")
            }
        }
    }

    fun clearError() {
        if (_state.value.error != null) _state.value = _state.value.copy(error = null)
    }
}

/**
 * Password reset — port of iOS `ForgotPasswordView`. Four centred steps: find →
 * code → new password → done, with emoji headers, six code boxes, and the web's
 * black primary button. Shown as a sheet over Login; [onClose] dismisses.
 */
@Composable
fun ForgotPasswordScreen(
    onClose: () -> Unit,
    /**
     * Where the flow lands once the password has actually changed, as opposed to
     * [onClose], which is "the user backed out". They differ for [ResetMode.CHANGE]:
     * backing out leaves you in Settings, finishing signs you out to Login.
     */
    onCompleted: () -> Unit = onClose,
    mode: ResetMode = ResetMode.FORGOT,
    /** Pre-fills the account field — the signed-in user's own email, from Settings. */
    prefillIdentifier: String? = null,
    viewModel: ForgotPasswordViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()

    var identifier by remember { mutableStateOf(prefillIdentifier.orEmpty()) }
    var code by remember { mutableStateOf("") }
    var newPassword by remember { mutableStateOf("") }
    var confirmPassword by remember { mutableStateOf("") }

    // The confirmation is held for 2s (the iOS .task sleep) and then the flow
    // hands off: back to Login when signed out, out of the session entirely when
    // the password was changed from Settings.
    LaunchedEffect(state.step) {
        if (state.step == ResetStep.DONE) {
            kotlinx.coroutines.delay(2000)
            onCompleted()
        }
    }

    ForgotPasswordContent(
        state = state,
        mode = mode,
        identifier = identifier,
        code = code,
        newPassword = newPassword,
        confirmPassword = confirmPassword,
        onIdentifierChange = { identifier = it; viewModel.clearError() },
        onCodeChange = { code = it; viewModel.clearError() },
        onNewPasswordChange = { newPassword = it; viewModel.clearError() },
        onConfirmPasswordChange = { confirmPassword = it; viewModel.clearError() },
        onClose = onClose,
        onFind = { viewModel.find(identifier) },
        onSubmitCode = { viewModel.submitCode(code) },
        onReset = { viewModel.reset(identifier, code, newPassword, confirmPassword) },
    )
}

/**
 * Stateless body of [ForgotPasswordScreen] — the four-step reset flow (find →
 * code → new password → done). Extracted for headless rendering.
 */
@Composable
internal fun ForgotPasswordContent(
    state: ForgotPasswordUiState,
    mode: ResetMode = ResetMode.FORGOT,
    identifier: String,
    code: String,
    newPassword: String,
    confirmPassword: String,
    onIdentifierChange: (String) -> Unit,
    onCodeChange: (String) -> Unit,
    onNewPasswordChange: (String) -> Unit,
    onConfirmPasswordChange: (String) -> Unit,
    onClose: () -> Unit,
    onFind: () -> Unit,
    onSubmitCode: () -> Unit,
    onReset: () -> Unit,
) {
    val colors = LokipsTheme.colors

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background),
    ) {
        // Toolbar: a leading "Cancel".
        Box(Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 4.dp)) {
            TextButton(onClick = onClose, modifier = Modifier.align(Alignment.CenterStart)) {
                Text("Cancel", style = LokipsType.sans(15), color = colors.blue)
            }
        }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.height(20.dp))

            when (state.step) {
                ResetStep.FIND -> {
                    val changing = mode == ResetMode.CHANGE
                    EmojiCircle(emoji = "🔑")
                    Spacer(Modifier.height(16.dp))
                    // Signed-in users aren't "finding" anything — the account is
                    // already known and pre-filled; they're confirming it's them.
                    Heading(if (changing) "Confirm it's you" else "Find your account")
                    Subtitle(
                        if (changing) "We'll send a reset code to your registered email and phone"
                        else "Enter your email or phone number",
                    )
                    LokipsTextField(
                        value = identifier,
                        onValueChange = onIdentifierChange,
                        placeholder = "Email or phone number",
                    )
                    Spacer(Modifier.height(8.dp))
                    ErrorText(state.error)
                    BlackButton(
                        label = if (changing) "Send Reset Code" else "Find Account",
                        enabled = identifier.trim().isNotEmpty(),
                        isLoading = state.isLoading,
                    ) { onFind() }
                    Spacer(Modifier.height(16.dp))
                    Text(
                        if (changing) "← Back to settings" else "← Back to login",
                        style = LokipsType.sans(14),
                        color = colors.muted,
                        modifier = Modifier.clickable { onClose() },
                    )
                }

                ResetStep.CODE -> {
                    EmojiCircle(emoji = "📬")
                    Spacer(Modifier.height(16.dp))
                    Heading("Enter reset code")
                    Subtitle("We sent a code to your email and phone number")
                    OtpBoxesField(code = code, onCodeChange = onCodeChange, hasError = state.error != null)
                    Spacer(Modifier.height(16.dp))
                    ErrorText(state.error)
                    BlackButton(label = "Verify Code", enabled = true, isLoading = false) {
                        onSubmitCode()
                    }
                }

                ResetStep.NEWPASS -> {
                    EmojiCircle(emoji = "🔒")
                    Spacer(Modifier.height(16.dp))
                    Heading("Create new password")
                    Subtitle("Must be at least 8 characters")
                    LokipsTextField(
                        value = newPassword,
                        onValueChange = onNewPasswordChange,
                        placeholder = "New password",
                        isSecure = true,
                    )
                    Spacer(Modifier.height(8.dp))
                    LokipsTextField(
                        value = confirmPassword,
                        onValueChange = onConfirmPasswordChange,
                        placeholder = "Confirm new password",
                        isSecure = true,
                    )
                    Spacer(Modifier.height(8.dp))
                    ErrorText(state.error)
                    BlackButton(label = "Reset Password", enabled = true, isLoading = state.isLoading) {
                        onReset()
                    }
                }

                ResetStep.DONE -> {
                    EmojiCircle(emoji = "✅")
                    Spacer(Modifier.height(16.dp))
                    // Changing the password revoked every session for the account,
                    // this device's included — so both modes genuinely end on Login.
                    Heading(if (mode == ResetMode.CHANGE) "Password Changed!" else "Password Reset!")
                    Subtitle(
                        if (mode == ResetMode.CHANGE) "Signing you out — sign in again with your new password"
                        else "Redirecting to login...",
                    )
                }
            }
        }
    }
}

@Composable
private fun Heading(text: String) {
    Text(
        text,
        style = LokipsType.sans(22, FontWeight.Black),
        color = LokipsTheme.colors.ink,
        modifier = Modifier.padding(bottom = 4.dp),
    )
}

@Composable
private fun Subtitle(text: String) {
    Text(
        text,
        style = LokipsType.sans(14),
        color = LokipsTheme.colors.muted,
        textAlign = TextAlign.Center,
        modifier = Modifier.padding(bottom = 24.dp),
    )
}

@Composable
private fun ErrorText(error: String?) {
    if (error != null) {
        Text(
            error,
            style = LokipsType.sans(13),
            color = LokipsTheme.colors.error,
            modifier = Modifier.padding(bottom = 12.dp),
        )
    }
}

/**
 * Web ForgotPassword's black primary button (#0F1419 enabled / #CFD9DE disabled),
 * rendered adaptively via ink/border so it stays legible in dark mode — port of
 * iOS `blackButton`.
 */
@Composable
private fun BlackButton(
    label: String,
    enabled: Boolean,
    isLoading: Boolean,
    onClick: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val active = enabled && !isLoading
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(52.dp)
            .clip(LokipsShapes.pill)
            .background(if (enabled) colors.ink else colors.border)
            .let { if (active) it.clickable { onClick() } else it },
        contentAlignment = Alignment.Center,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (isLoading) {
                CircularProgressIndicator(color = colors.background, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
            }
            Text(
                label,
                style = LokipsType.sans(16, FontWeight.Bold),
                color = if (enabled) colors.background else colors.muted,
            )
        }
    }
}
