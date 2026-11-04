package com.lokips.android.ui.feature.auth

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
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material.icons.outlined.Fingerprint
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.network.ApiError
import com.lokips.android.store.AuthPhase
import com.lokips.android.store.SessionManager
import com.lokips.android.data.repository.AuthRepository
import com.lokips.android.ui.feature.settings.Passkeys
import com.lokips.android.ui.feature.settings.findActivity
import com.lokips.android.ui.components.LokipsFloatingField
import com.lokips.android.ui.components.LokipsPillButton
import com.lokips.android.ui.components.PillKind
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

/** State the Login VM owns: the in-flight flag and the last server error message. */
data class LoginUiState(
    val isLoading: Boolean = false,
    val serverError: String? = null,
    val signedIn: Boolean = false,
    /** True while the identifier pre-check runs (step 1 → 2). */
    val isCheckingIdentifier: Boolean = false,
    /**
     * The identifier belongs to the account that is LIVE on this device right
     * now (its token was just re-verified against /auth/me). The user picks
     * "Continue this session" or "Sign in again" instead of hitting a wall.
     */
    val activeSessionConflict: Boolean = false,
    /**
     * Set when the password was right but the account has two-step verification on: the
     * server holds this login until a code arrives (`POST /auth/login/two-step`). The
     * screen shows the code step while it is set.
     */
    val twoStepChallengeId: String? = null,
)

@HiltViewModel
class LoginViewModel @Inject constructor(
    private val sessionManager: SessionManager,
    private val authRepository: AuthRepository,
) : ViewModel() {

    private val _state = MutableStateFlow(LoginUiState())
    val state: StateFlow<LoginUiState> = _state.asStateFlow()

    private val _passkeysOffered = MutableStateFlow(false)

    /** The server says passkeys are on (`GET /auth/config`); "Log in with a passkey" shows only then, and silently not when unknown. */
    val passkeysOffered: StateFlow<Boolean> = _passkeysOffered.asStateFlow()

    init {
        viewModelScope.launch { _passkeysOffered.value = authRepository.passkeysOffered() }
    }

    /** Drop any error from a previous attempt (or a previous account's attempt)
     *  so stale "password incorrect" / "session expired" text never re-appears
     *  when the login sheet is reopened or the user edits the password. */
    fun clearError() {
        if (_state.value.serverError != null) {
            _state.value = _state.value.copy(serverError = null)
        }
    }

    /**
     * Validate the identifier BEFORE asking for a password:
     *   1. is it a registered account at all?
     *   2. is that exact account the one ACTIVELY signed in right now?
     * [onProceed] runs only when both checks pass.
     *
     * Only a LIVE session blocks — NOT mere membership in [multiAccountStore],
     * and not a cached SignedIn phase either. The active token is re-probed
     * against /auth/me first: if it has expired or been revoked (the ~12–14 day
     * silent logout), the probe 401s, [SessionManager] force-signs-out exactly
     * like a manual logout, and the user simply signs in again. Only when the
     * probe confirms the session is alive do we raise [LoginUiState.activeSessionConflict].
     */
    fun checkIdentifier(identifier: String, onProceed: () -> Unit) {
        val ident = identifier.trim().removePrefix("@")
        if (ident.isEmpty()) {
            _state.value = _state.value.copy(serverError = "Enter email or username")
            return
        }
        _state.value = _state.value.copy(isCheckingIdentifier = true, serverError = null)
        viewModelScope.launch {
            runCatching { authRepository.exists(ident) }
                .onSuccess { (exists, userId) ->
                    if (!exists) {
                        _state.value = _state.value.copy(
                            isCheckingIdentifier = false,
                            serverError = "This username/email is not registered. Please check and try again.",
                        )
                        return@onSuccess
                    }
                    if (userId != null && userId == sessionManager.user?.id) {
                        sessionManager.refreshMe(silently = true)
                        if (sessionManager.user?.id == userId) {
                            _state.value = _state.value.copy(isCheckingIdentifier = false, activeSessionConflict = true)
                            return@onSuccess
                        }
                    }
                    _state.value = _state.value.copy(isCheckingIdentifier = false)
                    onProceed()
                }
                .onFailure {
                    // Never strand the user on a network hiccup — let them try
                    // the password; login itself will report the real problem.
                    _state.value = _state.value.copy(isCheckingIdentifier = false)
                    onProceed()
                }
        }
    }

    /** "Sign in again" from the conflict dialog: a fresh login replaces the live session. */
    fun dismissConflict() {
        _state.value = _state.value.copy(activeSessionConflict = false)
    }

    fun login(identifier: String, password: String) {
        _state.value = _state.value.copy(isLoading = true, serverError = null)
        // Judge success by the active account changing, not "is anyone signed in":
        // when adding an account while signed in as A, a failed sign-in leaves the
        // phase at SignedIn(A), which the old check misread as success.
        val priorId = (sessionManager.phase.value as? AuthPhase.SignedIn)?.user?.id
        viewModelScope.launch {
            val challenge = sessionManager.signIn(identifier, password)
            if (challenge != null) {
                // Not an error: the password was right and the server wants a code before it starts a session.
                _state.value = LoginUiState(twoStepChallengeId = challenge)
                return@launch
            }
            val newUser = (sessionManager.phase.value as? AuthPhase.SignedIn)?.user
            val success = newUser != null && newUser.id != priorId
            val err = sessionManager.lastError.value
            _state.value = LoginUiState(
                isLoading = false,
                serverError = if (success) null else (err?.message ?: "Sign-in failed"),
                signedIn = success,
            )
        }
    }

    /** The code step (A6.5): a 6-digit [code], or one backup code when [isBackup]. */
    fun submitTwoStep(code: String, isBackup: Boolean) {
        val challenge = _state.value.twoStepChallengeId ?: return
        _state.value = _state.value.copy(isLoading = true, serverError = null)
        val priorId = (sessionManager.phase.value as? AuthPhase.SignedIn)?.user?.id
        viewModelScope.launch {
            sessionManager.signInTwoStep(challenge, code.trim(), isBackup)
            val newUser = (sessionManager.phase.value as? AuthPhase.SignedIn)?.user
            if (newUser != null && newUser.id != priorId) {
                _state.value = LoginUiState(signedIn = true)
                return@launch
            }
            val kept = _state.value.copy(isLoading = false)
            _state.value = when (val err = sessionManager.lastError.value) {
                is ApiError.InvalidCredentials -> kept.copy(serverError = "That code didn't work.")
                is ApiError.RateLimited -> kept.copy(serverError = "Too many wrong codes. Try again in an hour.")
                // Five wrong codes end the challenge (or it expired): the password has to be sent again.
                is ApiError.Conflict, is ApiError.NotFound ->
                    LoginUiState(serverError = "Too many attempts. Log in again.")
                else -> kept.copy(serverError = err?.message ?: "That code didn't work.")
            }
        }
    }

    /** Back out of the code step to the password. */
    fun cancelTwoStep() {
        _state.value = _state.value.copy(twoStepChallengeId = null, isLoading = false, serverError = null)
    }

    /**
     * "Log in with a passkey": the server's request options, then [assert] (Credential Manager, which
     * needs the activity, so the screen supplies it), then the assertion back to the server. A passkey
     * is a whole login — it never asks for the two-step code.
     */
    internal suspend fun loginWithPasskey(assert: suspend (String) -> Passkeys.Outcome) {
        if (_state.value.isLoading) return
        _state.value = _state.value.copy(isLoading = true, serverError = null)
        val priorId = (sessionManager.phase.value as? AuthPhase.SignedIn)?.user?.id
        val options = try {
            authRepository.passkeyOptions()
        } catch (e: ApiError) {
            null
        }
        when (val outcome = if (options == null) Passkeys.Outcome.Failed else assert(options)) {
            is Passkeys.Outcome.Ok -> {
                sessionManager.signInWithPasskey(outcome.json)
                val newUser = (sessionManager.phase.value as? AuthPhase.SignedIn)?.user
                _state.value = if (newUser != null && newUser.id != priorId) {
                    LoginUiState(signedIn = true)
                } else {
                    LoginUiState(serverError = PASSKEY_FAILED)
                }
            }
            Passkeys.Outcome.Cancelled -> _state.value = _state.value.copy(isLoading = false)
            Passkeys.Outcome.NoCredential ->
                _state.value = LoginUiState(serverError = "There's no passkey for Lokips on this phone.")
            Passkeys.Outcome.Failed -> _state.value = LoginUiState(serverError = PASSKEY_FAILED)
        }
    }

    private companion object {
        const val PASSKEY_FAILED = "Couldn't log in with a passkey."
    }
}

/**
 * Sign-in screen — port of iOS `LoginView`. Two steps: identifier → "Next", then
 * password → "Log in", with a back arrow on step 2 and an X (close) on step 1.
 * Google/Apple buttons surface a "coming soon" message.
 */
@Composable
fun LoginScreen(
    onClose: () -> Unit,
    onForgotPassword: () -> Unit,
    onSignUp: () -> Unit,
    viewModel: LoginViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val state by viewModel.state.collectAsStateWithLifecycle()

    var identifier by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var showPassword by remember { mutableStateOf(false) }
    var step by remember { mutableStateOf(1) }
    var localError by remember { mutableStateOf<String?>(null) }
    var socialProvider by remember { mutableStateOf<String?>(null) }
    // The two-step code step (A6.5) takes over from the password while the server holds the login.
    var code by remember { mutableStateOf("") }
    var usingBackupCode by remember { mutableStateOf(false) }
    val passkeysOffered by viewModel.passkeysOffered.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val activity = LocalContext.current.findActivity()
    val shownStep = if (state.twoStepChallengeId != null) 3 else step

    // The gate (RootView parallel) routes away on sign-in; close the sheet too.
    LaunchedEffect(state.signedIn) { if (state.signedIn) onClose() }

    // Fresh sheet, fresh slate — never show a previous attempt's error, or its code step
    // (the add-account sheet's view-model outlives the sheet, while `step` above does not).
    LaunchedEffect(Unit) {
        viewModel.clearError()
        viewModel.cancelTwoStep()
    }

    val identifierTrimmed = identifier.trim()
    // The identifier pre-check reports on step 1, so surface serverError there
    // as well — previously only step 2 rendered it.
    val displayError = localError ?: state.serverError

    fun back() {
        if (state.twoStepChallengeId != null) {
            code = ""
            usingBackupCode = false
            viewModel.cancelTwoStep()
        } else if (step == 2) {
            step = 1
            localError = null
            viewModel.clearError()
        } else onClose()
    }

    LoginContent(
        step = shownStep,
        identifier = identifier,
        password = password,
        showPassword = showPassword,
        displayError = displayError,
        isLoading = state.isLoading,
        code = code,
        usingBackupCode = usingBackupCode,
        onCodeChange = { code = it; viewModel.clearError() },
        onSubmitCode = {
            viewModel.submitTwoStep(code, usingBackupCode)
            code = ""
        },
        onToggleBackupCode = {
            usingBackupCode = !usingBackupCode
            code = ""
            viewModel.clearError()
        },
        showPasskey = passkeysOffered && activity != null,
        onPasskey = {
            if (activity != null) {
                scope.launch { viewModel.loginWithPasskey { options -> Passkeys.get(activity, options) } }
            }
        },
        onLeading = { back() },
        onIdentifierChange = { identifier = it },
        onPasswordChange = { password = it; localError = null; viewModel.clearError() },
        onTogglePassword = { showPassword = !showPassword },
        onNext = {
            if (identifierTrimmed.isEmpty()) {
                localError = "Enter email or username"
            } else {
                localError = null
                // Verify the account exists AND isn't already on this device
                // before asking for a password.
                viewModel.checkIdentifier(identifierTrimmed) { step = 2 }
            }
        },
        onLogin = {
            if (password.isEmpty()) {
                localError = "Please enter your password"
            } else {
                localError = null
                viewModel.login(identifier, password)
            }
        },
        onForgotPassword = onForgotPassword,
        onSignUp = onSignUp,
        onSocial = { socialProvider = it },
    )

    if (state.activeSessionConflict) {
        AlertDialog(
            onDismissRequest = { viewModel.dismissConflict() },
            title = { Text("Already signed in", style = LokipsType.sans(17, FontWeight.Bold), color = colors.ink) },
            text = {
                Text(
                    "This account is already signed in on this device.",
                    style = LokipsType.sans(15),
                    color = colors.muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    viewModel.dismissConflict()
                    onClose()
                }) { Text("Continue this session", color = colors.blue) }
            },
            dismissButton = {
                TextButton(onClick = {
                    viewModel.dismissConflict()
                    step = 2
                }) { Text("Sign in again", color = colors.muted) }
            },
            containerColor = colors.surface,
        )
    }

    socialProvider?.let { provider ->
        AlertDialog(
            onDismissRequest = { socialProvider = null },
            title = { Text("$provider Sign-In", style = LokipsType.sans(17, FontWeight.Bold), color = colors.ink) },
            text = {
                Text(
                    "$provider authentication will be available soon. For now, please create an account using email and password.",
                    style = LokipsType.sans(15),
                    color = colors.muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    socialProvider = null
                    onSignUp()
                }) { Text("Create account", color = colors.blue) }
            },
            dismissButton = {
                TextButton(onClick = { socialProvider = null }) { Text("Close", color = colors.muted) }
            },
            containerColor = colors.surface,
        )
    }
}

/**
 * Stateless body of [LoginScreen] — the two-step identifier → password form.
 * Extracted for headless rendering; social buttons invoke [onSocial] with the
 * provider name.
 */
@Composable
internal fun LoginContent(
    step: Int,
    identifier: String,
    password: String,
    showPassword: Boolean,
    displayError: String?,
    isLoading: Boolean,
    onLeading: () -> Unit,
    onIdentifierChange: (String) -> Unit,
    onPasswordChange: (String) -> Unit,
    onTogglePassword: () -> Unit,
    onNext: () -> Unit,
    onLogin: () -> Unit,
    onForgotPassword: () -> Unit,
    onSignUp: () -> Unit,
    onSocial: (String) -> Unit,
    // The two-step code step (step 3) and the passkey button; defaulted so the identifier and password steps render as before.
    code: String = "",
    usingBackupCode: Boolean = false,
    onCodeChange: (String) -> Unit = {},
    onSubmitCode: () -> Unit = {},
    onToggleBackupCode: () -> Unit = {},
    showPasskey: Boolean = false,
    onPasskey: () -> Unit = {},
) {
    val colors = LokipsTheme.colors
    val identifierTrimmed = identifier.trim()

    Box(Modifier.fillMaxSize().background(colors.background)) {
        Column(Modifier.fillMaxSize()) {
            AuthTopBar(
                leadingIsBack = step >= 2,
                onLeading = onLeading,
            )
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                BrandLogo(size = 56.dp)
                Text(
                    "Sign in to Lokips",
                    style = LokipsType.sans(30, FontWeight.Bold),
                    color = colors.ink,
                    modifier = Modifier.padding(bottom = 8.dp),
                )

                if (step == 1) {
                    SocialButton(title = "Sign in with Google", icon = { GoogleGlyph() }, height = 44.dp) {
                        onSocial("Google")
                    }
                    if (showPasskey) {
                        SocialButton(
                            title = "Log in with a passkey",
                            icon = { Icon(Icons.Outlined.Fingerprint, null, tint = colors.ink, modifier = Modifier.size(20.dp)) },
                            height = 44.dp,
                            onClick = onPasskey,
                        )
                    }
                    SocialButton(title = "Sign in with Apple", icon = { AppleGlyph() }, height = 44.dp) {
                        onSocial("Apple")
                    }

                    OrDivider()

                    LokipsFloatingField(
                        label = "Email, or username",
                        value = identifier,
                        onValueChange = onIdentifierChange,
                        keyboardType = KeyboardType.Email,
                    )

                    if (displayError != null) {
                        Text(displayError, style = LokipsType.sans(13), color = colors.error)
                    }

                    LokipsPillButton(
                        text = "Next",
                        onClick = onNext,
                        kind = PillKind.FILLED,
                        enabled = identifierTrimmed.isNotEmpty(),
                        modifier = Modifier.padding(top = 8.dp),
                    )

                    LokipsPillButton(text = "Forgot password?", onClick = onForgotPassword, kind = PillKind.OUTLINE_BRAND)

                    SignupFooter(onSignUp = onSignUp)
                } else if (step == 3) {
                    // The password was right; the server wants a code (or a backup code) before it starts a session.
                    Text(
                        if (usingBackupCode) "Enter one of your backup codes." else "Enter the 6-digit code from your authenticator app.",
                        style = LokipsType.sans(15),
                        color = colors.muted,
                    )
                    LokipsFloatingField(
                        label = if (usingBackupCode) "Backup code" else "Code",
                        value = code,
                        onValueChange = onCodeChange,
                        keyboardType = if (usingBackupCode) KeyboardType.Ascii else KeyboardType.Number,
                        imeAction = ImeAction.Done,
                    )

                    if (displayError != null) {
                        Text(displayError, style = LokipsType.sans(13), color = colors.error)
                    }

                    Box(modifier = Modifier.padding(top = 8.dp)) {
                        LokipsPillButton(
                            text = if (isLoading) "" else "Log in",
                            onClick = onSubmitCode,
                            kind = PillKind.FILLED,
                            enabled = code.isNotBlank() && !isLoading,
                        )
                        if (isLoading) {
                            CircularProgressIndicator(
                                color = colors.onBrand,
                                strokeWidth = 2.dp,
                                modifier = Modifier.align(Alignment.Center).size(20.dp),
                            )
                        }
                    }

                    LokipsPillButton(
                        text = if (usingBackupCode) "Use your authenticator app" else "Use a backup code",
                        onClick = onToggleBackupCode,
                        kind = PillKind.OUTLINE_BRAND,
                    )
                } else {
                    LokipsFloatingField(
                        label = "Password",
                        value = password,
                        onValueChange = onPasswordChange,
                        isSecure = !showPassword,
                        imeAction = ImeAction.Done,
                        trailing = {
                            IconButton(onClick = onTogglePassword, modifier = Modifier.size(36.dp)) {
                                Icon(
                                    if (showPassword) Icons.Filled.VisibilityOff else Icons.Filled.Visibility,
                                    contentDescription = if (showPassword) "Hide password" else "Show password",
                                    tint = colors.muted,
                                )
                            }
                        },
                    )

                    if (displayError != null) {
                        Text(displayError, style = LokipsType.sans(13), color = colors.error)
                    }

                    Box(modifier = Modifier.padding(top = 8.dp)) {
                        LokipsPillButton(
                            text = if (isLoading) "" else "Log in",
                            onClick = onLogin,
                            kind = PillKind.FILLED,
                            enabled = password.isNotEmpty() && !isLoading,
                        )
                        if (isLoading) {
                            CircularProgressIndicator(
                                color = colors.onBrand,
                                strokeWidth = 2.dp,
                                modifier = Modifier.align(Alignment.Center).size(20.dp),
                            )
                        }
                    }

                    SignupFooter(onSignUp = onSignUp)
                }
            }
        }
    }
}

@Composable
private fun SignupFooter(onSignUp: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text("Don't have an account?", style = LokipsType.sans(14), color = colors.muted)
        Spacer(Modifier.size(4.dp))
        Text(
            "Sign up",
            style = LokipsType.sans(14, FontWeight.Medium),
            color = colors.blue,
            modifier = Modifier.clickable { onSignUp() },
        )
    }
}
