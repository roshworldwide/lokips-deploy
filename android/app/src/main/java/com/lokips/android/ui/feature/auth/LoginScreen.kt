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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.store.AuthPhase
import com.lokips.android.store.MultiAccountStore
import com.lokips.android.store.SessionManager
import com.lokips.android.data.repository.AuthRepository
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

data class LoginUiState(
    val isLoading: Boolean = false,
    val serverError: String? = null,
    val signedIn: Boolean = false,
    val isCheckingIdentifier: Boolean = false,
)

@HiltViewModel
class LoginViewModel @Inject constructor(
    private val sessionManager: SessionManager,
    private val authRepository: AuthRepository,
    private val multiAccountStore: MultiAccountStore,
) : ViewModel() {

    private val _state = MutableStateFlow(LoginUiState())
    val state: StateFlow<LoginUiState> = _state.asStateFlow()

    fun clearError() {
        if (_state.value.serverError != null) {
            _state.value = _state.value.copy(serverError = null)
        }
    }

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
                    val activeId = (sessionManager.phase.value as? AuthPhase.SignedIn)?.user?.id
                    val err = when {
                        !exists ->
                            "This username/email is not registered. Please check and try again."
                        multiAccountStore.hasLiveSession(userId) ->
                            "This account is already logged in on this device. Please switch to it or log out first."
                        userId != null && userId == activeId &&
                            multiAccountStore.isSessionLive(sessionManager.activeToken()) ->
                            "This account is already logged in on this device. Please switch to it or log out first."
                        else -> null
                    }
                    _state.value = _state.value.copy(isCheckingIdentifier = false, serverError = err)
                    if (err == null) onProceed()
                }
                .onFailure {
                    _state.value = _state.value.copy(isCheckingIdentifier = false)
                    onProceed()
                }
        }
    }

    fun login(identifier: String, password: String) {
        _state.value = _state.value.copy(isLoading = true, serverError = null)
        val priorId = (sessionManager.phase.value as? AuthPhase.SignedIn)?.user?.id
        viewModelScope.launch {
            sessionManager.signIn(identifier, password)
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
}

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

    LaunchedEffect(state.signedIn) { if (state.signedIn) onClose() }

    LaunchedEffect(Unit) { viewModel.clearError() }

    val identifierTrimmed = identifier.trim()
    val displayError = localError ?: state.serverError

    fun back() {
        if (step == 2) {
            step = 1
            localError = null
            viewModel.clearError()
        } else onClose()
    }

    LoginContent(
        step = step,
        identifier = identifier,
        password = password,
        showPassword = showPassword,
        displayError = displayError,
        isLoading = state.isLoading,
        onLeading = { back() },
        onIdentifierChange = { identifier = it },
        onPasswordChange = { password = it; localError = null; viewModel.clearError() },
        onTogglePassword = { showPassword = !showPassword },
        onNext = {
            if (identifierTrimmed.isEmpty()) {
                localError = "Enter email or username"
            } else {
                localError = null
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
) {
    val colors = LokipsTheme.colors
    val identifierTrimmed = identifier.trim()

    Box(Modifier.fillMaxSize().background(colors.background)) {
        Column(Modifier.fillMaxSize()) {
            AuthTopBar(
                leadingIsBack = step == 2,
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
