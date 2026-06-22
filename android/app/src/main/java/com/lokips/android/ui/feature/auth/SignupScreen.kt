package com.lokips.android.ui.feature.auth

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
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
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.UserType
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.store.AuthPhase
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.LokipsFloatingField
import com.lokips.android.ui.components.LokipsPillButton
import com.lokips.android.ui.components.PillKind
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.util.Calendar
import javax.inject.Inject

/** Username availability — port of iOS `SignupView.UsernameStatus`. */
enum class UsernameStatus { IDLE, CHECKING, AVAILABLE, TAKEN, INVALID }

data class SignupUiState(
    val usernameStatus: UsernameStatus = UsernameStatus.IDLE,
    val isLoading: Boolean = false,
    val serverError: String? = null,
    val signedIn: Boolean = false,
)

@HiltViewModel
class SignupViewModel @Inject constructor(
    private val sessionManager: SessionManager,
    private val userRepository: UserRepository,
) : ViewModel() {

    private val _state = MutableStateFlow(SignupUiState())
    val state: StateFlow<SignupUiState> = _state.asStateFlow()

    private var checkSeq = 0

    private val usernameRegex = Regex("^[a-z][a-z0-9_]{2,19}$")

    /** Debounced live availability check — mirrors iOS `checkUsername`. */
    fun checkUsername(raw: String) {
        val u = raw
        val seq = ++checkSeq
        if (u.length < 3) {
            _state.value = _state.value.copy(usernameStatus = UsernameStatus.IDLE)
            return
        }
        if (!usernameRegex.matches(u)) {
            _state.value = _state.value.copy(usernameStatus = UsernameStatus.INVALID)
            return
        }
        _state.value = _state.value.copy(usernameStatus = UsernameStatus.CHECKING)
        viewModelScope.launch {
            delay(300) // debounce
            if (seq != checkSeq) return@launch
            val status = try {
                val results = userRepository.search(u, limit = 10)
                if (seq != checkSeq) return@launch
                if (results.any { it.username.lowercase() == u }) UsernameStatus.TAKEN else UsernameStatus.AVAILABLE
            } catch (e: Exception) {
                UsernameStatus.AVAILABLE // fail open, like the web
            }
            if (seq == checkSeq) _state.value = _state.value.copy(usernameStatus = status)
        }
    }

    fun createAccount(name: String, username: String, email: String, password: String) {
        _state.value = _state.value.copy(isLoading = true, serverError = null)
        viewModelScope.launch {
            sessionManager.signUp(
                name = name,
                username = username.lowercase(),
                email = email.lowercase(),
                password = password,
                type = UserType.INDIVIDUAL,
            )
            val signedIn = sessionManager.phase.value is AuthPhase.SignedIn
            _state.value = _state.value.copy(
                isLoading = false,
                signedIn = signedIn,
                serverError = if (signedIn) null else sessionManager.lastError.value?.message,
            )
        }
    }
}

/**
 * Create-account wizard — port of iOS `SignupView`. Three steps: name + email +
 * date of birth → username (live availability) → password. On submit the account
 * is created; the post-signup EmailVerification gate handles verification.
 */
@Composable
fun SignupScreen(
    onClose: () -> Unit,
    viewModel: SignupViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val state by viewModel.state.collectAsStateWithLifecycle()

    var step by remember { mutableStateOf(1) }
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var dobMonth by remember { mutableStateOf("") }
    var dobDay by remember { mutableStateOf("") }
    var dobYear by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var showPassword by remember { mutableStateOf(false) }
    var stepError by remember { mutableStateOf<String?>(null) }
    var dobError by remember { mutableStateOf(false) }

    LaunchedEffect(state.signedIn) { if (state.signedIn) onClose() }

    val months = remember {
        listOf(
            "January", "February", "March", "April", "May", "June",
            "July", "August", "September", "October", "November", "December",
        )
    }
    val days = remember { (1..31).map { it.toString() } }
    val years = remember {
        val current = Calendar.getInstance().get(Calendar.YEAR)
        ((current - 100)..current).reversed().map { it.toString() }
    }

    val heading = when (step) {
        1 -> "Create your account"
        2 -> "Choose your username"
        else -> "You'll need a password"
    }

    fun back() {
        stepError = null
        if (step > 1) step -= 1 else onClose()
    }

    fun next1() {
        stepError = null
        dobError = false
        when {
            name.trim().isEmpty() -> stepError = "Name is required"
            !isValidEmail(email) -> stepError = "Enter a valid email address."
            dobMonth.isEmpty() || dobDay.isEmpty() || dobYear.isEmpty() -> {
                stepError = "Date of birth is required"; dobError = true
            }
            else -> step = 2
        }
    }

    Box(Modifier.fillMaxSize().background(colors.background)) {
        Column(Modifier.fillMaxSize()) {
            AuthTopBar(leadingIsBack = step > 1, onLeading = { back() })
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Text(heading, style = LokipsType.sans(30, FontWeight.Bold), color = colors.ink, modifier = Modifier.padding(bottom = 8.dp))

                when (step) {
                    1 -> {
                        LokipsFloatingField(
                            label = "Name",
                            value = name,
                            onValueChange = { if (it.length <= 50) name = it },
                            trailing = {
                                Text(
                                    "${name.length}/50",
                                    style = LokipsType.sans(12),
                                    color = colors.muted,
                                    modifier = Modifier.padding(end = 8.dp),
                                )
                            },
                        )

                        LokipsFloatingField(
                            label = "Email",
                            value = email,
                            onValueChange = { email = it },
                            keyboardType = KeyboardType.Email,
                        )

                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("Date of birth", style = LokipsType.sans(15, FontWeight.Bold), color = colors.ink)
                            Text(
                                "This will not be shown publicly. Confirm your own age, even if this account is for a business, a pet, or something else.",
                                style = LokipsType.sans(13),
                                color = colors.muted,
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                DobMenu("Month", dobMonth, months, dobError, Modifier.weight(1.4f)) { dobMonth = it }
                                DobMenu("Day", dobDay, days, dobError, Modifier.weight(1f)) { dobDay = it }
                                DobMenu("Year", dobYear, years, dobError, Modifier.weight(1.1f)) { dobYear = it }
                            }
                        }

                        if (stepError != null) {
                            Text(stepError!!, style = LokipsType.sans(13), color = colors.error)
                        }

                        LokipsPillButton(
                            text = "Next",
                            onClick = { next1() },
                            kind = PillKind.FILLED,
                            modifier = Modifier.padding(top = 8.dp),
                        )
                    }

                    2 -> {
                        LokipsFloatingField(
                            label = "@ username",
                            value = username,
                            onValueChange = { v ->
                                val s = v.lowercase().filter { it in 'a'..'z' || it in '0'..'9' || it == '_' }
                                username = s
                                viewModel.checkUsername(s)
                            },
                        )

                        UsernameStatusView(state.usernameStatus, username)

                        LokipsPillButton(
                            text = "Next",
                            onClick = { if (state.usernameStatus == UsernameStatus.AVAILABLE) step = 3 },
                            kind = PillKind.FILLED,
                            enabled = state.usernameStatus == UsernameStatus.AVAILABLE,
                            modifier = Modifier.padding(top = 8.dp),
                        )
                    }

                    else -> {
                        Text("Make sure it's 8 characters or more.", style = LokipsType.sans(15), color = colors.muted)

                        LokipsFloatingField(
                            label = "Password",
                            value = password,
                            onValueChange = { password = it },
                            isSecure = !showPassword,
                            imeAction = ImeAction.Done,
                            trailing = {
                                IconButton(onClick = { showPassword = !showPassword }, modifier = Modifier.size(36.dp)) {
                                    Icon(
                                        if (showPassword) Icons.Filled.VisibilityOff else Icons.Filled.Visibility,
                                        contentDescription = if (showPassword) "Hide password" else "Show password",
                                        tint = colors.muted,
                                    )
                                }
                            },
                        )

                        val pwError = stepError ?: state.serverError
                        if (pwError != null) {
                            Text(pwError, style = LokipsType.sans(13), color = colors.error)
                        }

                        Box(modifier = Modifier.padding(top = 8.dp)) {
                            LokipsPillButton(
                                text = if (state.isLoading) "" else "Create account",
                                onClick = {
                                    stepError = null
                                    if (password.length < 8) {
                                        stepError = "Password must be at least 8 characters"
                                    } else {
                                        viewModel.createAccount(name, username, email, password)
                                    }
                                },
                                kind = PillKind.FILLED,
                                enabled = !state.isLoading,
                            )
                            if (state.isLoading) {
                                CircularProgressIndicator(
                                    color = colors.onBrand,
                                    strokeWidth = 2.dp,
                                    modifier = Modifier.align(Alignment.Center).size(20.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun UsernameStatusView(status: UsernameStatus, username: String) {
    val colors = LokipsTheme.colors
    when (status) {
        UsernameStatus.CHECKING ->
            Text("Checking availability...", style = LokipsType.sans(13), color = colors.muted)
        UsernameStatus.AVAILABLE ->
            Text("✓ @$username is available", style = LokipsType.sans(13), color = colors.success)
        UsernameStatus.TAKEN ->
            Text("✗ @$username is already taken. Try another.", style = LokipsType.sans(13), color = colors.error)
        UsernameStatus.INVALID ->
            Text(
                "Username must be 3-20 characters. Lowercase letters, numbers, underscores only. Must start with a letter.",
                style = LokipsType.sans(13),
                color = colors.error,
            )
        UsernameStatus.IDLE -> Unit
    }
}

@Composable
private fun DobMenu(
    label: String,
    selection: String,
    options: List<String>,
    hasError: Boolean,
    modifier: Modifier = Modifier,
    onSelect: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    var expanded by remember { mutableStateOf(false) }
    Box(modifier = modifier) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp)
                .clip(RoundedCornerShape(8.dp))
                .border(1.dp, if (hasError) colors.error else colors.border, RoundedCornerShape(8.dp))
                .clickable { expanded = true }
                .padding(horizontal = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = selection.ifEmpty { label },
                style = LokipsType.sans(14),
                color = if (selection.isEmpty()) colors.muted else colors.ink,
                maxLines = 1,
                modifier = Modifier.weight(1f),
            )
            Icon(
                Icons.Filled.KeyboardArrowDown,
                contentDescription = null,
                tint = colors.muted,
                modifier = Modifier.size(16.dp),
            )
        }
        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
            modifier = Modifier.heightIn(max = 320.dp).background(colors.surface),
        ) {
            options.forEach { opt ->
                DropdownMenuItem(
                    text = { Text(opt, style = LokipsType.sans(15), color = colors.ink) },
                    onClick = { onSelect(opt); expanded = false },
                )
            }
        }
    }
}

private fun isValidEmail(s: String): Boolean =
    Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$").containsMatchIn(s)
