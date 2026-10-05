package com.lokips.android.ui.feature.auth

import androidx.activity.compose.BackHandler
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
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.UserType
import com.lokips.android.data.model.UsernameAvailabilityResponse
import com.lokips.android.data.repository.AuthRepository
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.store.AuthPhase
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.LokipsFloatingField
import com.lokips.android.ui.components.LokipsPillButton
import com.lokips.android.ui.components.PillKind
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.util.Calendar
import javax.inject.Inject

/**
 * Username availability — port of iOS `SignupView.UsernameStatus`.
 * [UNKNOWN]: the check itself failed (offline, rate-limited, server error). It
 * is never reported as available — the old fail-open check claimed "✓ is
 * available" for any name while offline — but it doesn't block Next either:
 * signup itself rejects a taken name and sends the user back here.
 */
enum class UsernameStatus { IDLE, CHECKING, AVAILABLE, TAKEN, INVALID, UNKNOWN }

data class SignupUiState(
    val usernameStatus: UsernameStatus = UsernameStatus.IDLE,
    val isLoading: Boolean = false,
    val serverError: String? = null,
    /** Signup accepted — we're now awaiting the emailed code (no account yet). */
    val signedIn: Boolean = false,
    /**
     * Signup was refused because of the username (409 "username already
     * taken"): the screen goes back to the username step and shows this under
     * the field, every other field kept.
     */
    val usernameRejected: String? = null,
)

/**
 * The live username check both signups share (Blank 67, P-l).
 *
 * [exact] is `GET /auth/username-available` — exact, registered accounts only,
 * so a name a pending signup picked is still free. A server without it 404s;
 * then [legacyTaken] answers with the screen's old check. Anything that fails
 * is [UsernameStatus.UNKNOWN] — "couldn't check", never "available".
 */
internal suspend fun lookUpUsername(
    username: String,
    exact: suspend (String) -> UsernameAvailabilityResponse,
    legacyTaken: suspend (String) -> Boolean,
): UsernameStatus = try {
    val answer = exact(username)
    when {
        answer.available -> UsernameStatus.AVAILABLE
        answer.reason == "invalid" -> UsernameStatus.INVALID
        else -> UsernameStatus.TAKEN
    }
} catch (e: CancellationException) {
    throw e
} catch (_: ApiError.NotFound) {
    try {
        if (legacyTaken(username)) UsernameStatus.TAKEN else UsernameStatus.AVAILABLE
    } catch (e: CancellationException) {
        throw e
    } catch (_: Exception) {
        UsernameStatus.UNKNOWN
    }
} catch (_: Exception) {
    UsernameStatus.UNKNOWN
}

/** A 409 from signup / its code confirm that is about the username, not the code. */
internal fun Throwable?.isUsernameConflict(): Boolean =
    this is ApiError.Conflict && reason.contains("username", ignoreCase = true)

/**
 * What the user typed in the signup wizard, kept OUTSIDE the composable.
 *
 * The email-code step is not part of this wizard: once signup is accepted the
 * root gate swaps the wizard out for `EmailVerificationScreen`, and leaving
 * that screen swaps a FRESH wizard (or the landing) back in. So "back" on the
 * code screen used to throw away every field. Now that screen sets
 * [resumeStep] before cancelling, and whichever host comes back (AuthFlow
 * signed out, MainScaffold's add-account sheet) reopens the wizard, which
 * restores these fields one step back.
 *
 * In memory only, never persisted — it holds the password. Main thread only.
 * Not account-scoped on purpose: it belongs to an account that doesn't exist
 * yet, and is cleared when that account is created or the wizard is closed.
 */
internal object SignupDraft {
    var name = ""
    var email = ""
    var dobMonth = ""
    var dobDay = ""
    var dobYear = ""
    var username = ""
    var password = ""
    /** Step to reopen on: 3 (password) after back from the code, 2 (username) when it was taken. */
    var resumeStep: Int? = null
    /** Shown on the reopened step, e.g. "username @x was just taken …". */
    var resumeError: String? = null

    val hasData: Boolean get() = email.isNotEmpty()

    fun clear() {
        name = ""; email = ""; dobMonth = ""; dobDay = ""; dobYear = ""
        username = ""; password = ""; resumeStep = null; resumeError = null
    }
}

@HiltViewModel
class SignupViewModel @Inject constructor(
    private val sessionManager: SessionManager,
    private val userRepository: UserRepository,
    private val authRepository: AuthRepository,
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
            val status = lookUpUsername(
                u,
                exact = authRepository::usernameAvailable,
                // The pre-endpoint check: a fuzzy user search, matched exactly.
                legacyTaken = { name -> userRepository.search(name, limit = 10).any { it.username.lowercase() == name } },
            )
            if (seq == checkSeq) _state.value = _state.value.copy(usernameStatus = status)
        }
    }

    /**
     * Forget the last attempt's outcome. The add-account sheet's VM is
     * Activity-scoped and outlives the sheet — the gate swaps the whole app out
     * the moment signup is accepted — so a reopened sheet would otherwise see
     * `signedIn = true` and close itself at once.
     */
    fun clearOutcome() {
        _state.value = _state.value.copy(signedIn = false, isLoading = false, serverError = null, usernameRejected = null)
    }

    /** The screen moved to the username step for [SignupUiState.usernameRejected]. */
    fun consumeUsernameRejected() {
        _state.value = _state.value.copy(usernameRejected = null)
    }

    fun createAccount(name: String, username: String, email: String, password: String) {
        _state.value = _state.value.copy(isLoading = true, serverError = null)
        val submitted = email.lowercase()
        viewModelScope.launch {
            sessionManager.signUp(
                name = name,
                username = username.lowercase(),
                email = submitted,
                password = password,
                type = UserType.INDIVIDUAL,
            )
            // Signup no longer returns a user, so success can't be judged by the
            // active account changing any more — nor by "is anyone signed in",
            // which is always true when adding a second account while signed in as
            // A (the old bug: a *failed* signup left phase SignedIn(A) and reported
            // false success). Success is now exactly: the call went through and we
            // are parked on THIS email awaiting its code.
            val pending = sessionManager.phase.value as? AuthPhase.PendingEmailVerification
            val error = sessionManager.lastError.value
            val success = error == null &&
                pending != null &&
                pending.email.equals(submitted, ignoreCase = true)
            // Taken after all (the live check couldn't run, or lost a race):
            // back to the username step, not an error under the password.
            if (!success && error.isUsernameConflict()) {
                _state.value = _state.value.copy(isLoading = false, usernameRejected = error?.message)
                return@launch
            }
            _state.value = _state.value.copy(
                isLoading = false,
                signedIn = success,
                serverError = if (success) null else (error?.message ?: "Couldn't create account. Please try again."),
            )
        }
    }
}

/**
 * Create-account wizard — port of iOS `SignupView`. Three steps: name + email +
 * date of birth → username (live availability) → password. On submit the signup
 * is only RESERVED (the backend emails a code and creates nothing yet); the
 * post-signup EmailVerification gate confirms the code, which is what actually
 * creates the account — so abandoning here no longer burns the username.
 */
@Composable
fun SignupScreen(
    onClose: () -> Unit,
    viewModel: SignupViewModel = hiltViewModel(),
) {
    // Before reading state: see clearOutcome. And: reopened from the code
    // screen's back → the same fields, one step back; otherwise start empty.
    val resumeStep = remember {
        viewModel.clearOutcome()
        SignupDraft.resumeStep.also { if (it == null) SignupDraft.clear() }
    }
    val state by viewModel.state.collectAsStateWithLifecycle()

    var step by remember { mutableStateOf(resumeStep ?: 1) }
    var name by remember { mutableStateOf(SignupDraft.name) }
    var email by remember { mutableStateOf(SignupDraft.email) }
    var dobMonth by remember { mutableStateOf(SignupDraft.dobMonth) }
    var dobDay by remember { mutableStateOf(SignupDraft.dobDay) }
    var dobYear by remember { mutableStateOf(SignupDraft.dobYear) }
    var username by remember { mutableStateOf(SignupDraft.username) }
    var password by remember { mutableStateOf(SignupDraft.password) }
    var showPassword by remember { mutableStateOf(false) }
    var stepError by remember { mutableStateOf(SignupDraft.resumeError) }
    var dobError by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        SignupDraft.resumeStep = null
        SignupDraft.resumeError = null
        // Re-check a restored username so step 2's Next works (and a name taken
        // meanwhile shows as taken).
        if (username.isNotEmpty()) viewModel.checkUsername(username)
    }
    LaunchedEffect(state.signedIn) { if (state.signedIn) onClose() }
    LaunchedEffect(state.usernameRejected) {
        state.usernameRejected?.let { reason ->
            step = 2
            stepError = reason
            viewModel.consumeUsernameRejected()
            viewModel.checkUsername(username)
        }
    }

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

    fun back() {
        stepError = null
        if (step > 1) {
            step -= 1
        } else {
            SignupDraft.clear() // closing the wizard on purpose
            onClose()
        }
    }

    // System back = one step back, like the top-left arrow; without this it
    // closed the whole wizard (or, in the add-account sheet, reached the app
    // underneath) from any step.
    BackHandler { back() }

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

    SignupContent(
        step = step,
        name = name,
        email = email,
        dobMonth = dobMonth,
        dobDay = dobDay,
        dobYear = dobYear,
        username = username,
        password = password,
        showPassword = showPassword,
        stepError = stepError,
        dobError = dobError,
        usernameStatus = state.usernameStatus,
        isLoading = state.isLoading,
        serverError = state.serverError,
        months = months,
        days = days,
        years = years,
        onLeading = { back() },
        onNameChange = { if (it.length <= 50) name = it },
        onEmailChange = { email = it },
        onDobMonthChange = { dobMonth = it },
        onDobDayChange = { dobDay = it },
        onDobYearChange = { dobYear = it },
        onNext1 = { next1() },
        onUsernameChange = { v ->
            val s = v.lowercase().filter { it in 'a'..'z' || it in '0'..'9' || it == '_' }
            username = s
            // A new name: the server's "was just taken" no longer applies.
            stepError = null
            viewModel.checkUsername(s)
        },
        onNext2 = { if (state.usernameStatus.allowsNext()) step = 3 },
        onPasswordChange = { password = it },
        onTogglePassword = { showPassword = !showPassword },
        onCreate = {
            stepError = null
            if (password.length < 8) {
                stepError = "Password must be at least 8 characters"
            } else {
                // Kept for the code screen's back (see SignupDraft).
                SignupDraft.name = name
                SignupDraft.email = email
                SignupDraft.dobMonth = dobMonth
                SignupDraft.dobDay = dobDay
                SignupDraft.dobYear = dobYear
                SignupDraft.username = username
                SignupDraft.password = password
                viewModel.createAccount(name, username, email, password)
            }
        },
    )
}

/**
 * Stateless body of [SignupScreen] — the three-step create-account wizard
 * (name/email/DOB → username → password). Extracted for headless rendering.
 */
@Composable
internal fun SignupContent(
    step: Int,
    name: String,
    email: String,
    dobMonth: String,
    dobDay: String,
    dobYear: String,
    username: String,
    password: String,
    showPassword: Boolean,
    stepError: String?,
    dobError: Boolean,
    usernameStatus: UsernameStatus,
    isLoading: Boolean,
    serverError: String?,
    months: List<String>,
    days: List<String>,
    years: List<String>,
    onLeading: () -> Unit,
    onNameChange: (String) -> Unit,
    onEmailChange: (String) -> Unit,
    onDobMonthChange: (String) -> Unit,
    onDobDayChange: (String) -> Unit,
    onDobYearChange: (String) -> Unit,
    onNext1: () -> Unit,
    onUsernameChange: (String) -> Unit,
    onNext2: () -> Unit,
    onPasswordChange: (String) -> Unit,
    onTogglePassword: () -> Unit,
    onCreate: () -> Unit,
) {
    val colors = LokipsTheme.colors

    val heading = when (step) {
        1 -> "Create your account"
        2 -> "Choose your username"
        else -> "You'll need a password"
    }

    Box(Modifier.fillMaxSize().background(colors.background)) {
        Column(Modifier.fillMaxSize()) {
            AuthTopBar(leadingIsBack = step > 1, onLeading = onLeading)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                BrandLogo(size = 56.dp)
                Text(heading, style = LokipsType.sans(30, FontWeight.Bold), color = colors.ink, modifier = Modifier.padding(bottom = 8.dp))

                when (step) {
                    1 -> {
                        LokipsFloatingField(
                            label = "Name",
                            value = name,
                            onValueChange = onNameChange,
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
                            onValueChange = onEmailChange,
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
                                DobMenu("Month", dobMonth, months, dobError, Modifier.weight(1.4f), onDobMonthChange)
                                DobMenu("Day", dobDay, days, dobError, Modifier.weight(1f), onDobDayChange)
                                DobMenu("Year", dobYear, years, dobError, Modifier.weight(1.1f), onDobYearChange)
                            }
                        }

                        if (stepError != null) {
                            Text(stepError, style = LokipsType.sans(13), color = colors.error)
                        }

                        LokipsPillButton(
                            text = "Next",
                            onClick = onNext1,
                            kind = PillKind.FILLED,
                            modifier = Modifier.padding(top = 8.dp),
                        )
                    }

                    2 -> {
                        LokipsFloatingField(
                            label = "@ username",
                            value = username,
                            onValueChange = onUsernameChange,
                        )

                        // Sent back from the code (or signup) because the name
                        // was taken meanwhile: the server's own words, in place
                        // of the live status, until the name is edited.
                        if (stepError != null) {
                            Text(stepError, style = LokipsType.sans(13), color = colors.error)
                        } else {
                            UsernameStatusView(usernameStatus, username)
                        }

                        LokipsPillButton(
                            text = "Next",
                            onClick = onNext2,
                            kind = PillKind.FILLED,
                            enabled = usernameStatus.allowsNext(),
                            modifier = Modifier.padding(top = 8.dp),
                        )
                    }

                    else -> {
                        Text("Make sure it's 8 characters or more.", style = LokipsType.sans(15), color = colors.muted)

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

                        val pwError = stepError ?: serverError
                        if (pwError != null) {
                            Text(pwError, style = LokipsType.sans(13), color = colors.error)
                        }

                        Box(modifier = Modifier.padding(top = 8.dp)) {
                            LokipsPillButton(
                                text = if (isLoading) "" else "Create account",
                                onClick = onCreate,
                                kind = PillKind.FILLED,
                                enabled = !isLoading,
                            )
                            if (isLoading) {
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
        UsernameStatus.UNKNOWN ->
            Text(USERNAME_UNCHECKED, style = LokipsType.sans(13), color = colors.muted)
        UsernameStatus.IDLE -> Unit
    }
}

/** Next is open for a name known to be free, or one that couldn't be checked (signup decides). */
internal fun UsernameStatus.allowsNext(): Boolean =
    this == UsernameStatus.AVAILABLE || this == UsernameStatus.UNKNOWN

/** Shared with the company wizard so both signups say the same thing. */
internal const val USERNAME_UNCHECKED =
    "Couldn't check if this username is available. Check your connection — we'll check again when you create the account."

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
