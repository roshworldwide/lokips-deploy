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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.PhoneCountry
import com.lokips.android.core.network.ApiError
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.CountryCodePickerButton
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
import androidx.compose.ui.text.input.KeyboardType
import javax.inject.Inject

/** Phone-verify steps — port of iOS `PhoneVerifyView.Step`. */
enum class PhoneStep { PHONE, OTP, DONE }

data class PhoneVerifyUiState(
    val step: PhoneStep = PhoneStep.PHONE,
    val error: String? = null,
    val isSubmitting: Boolean = false,
)

@HiltViewModel
class PhoneVerifyViewModel @Inject constructor(
    private val sessionManager: SessionManager,
) : ViewModel() {

    private val _state = MutableStateFlow(PhoneVerifyUiState())
    val state: StateFlow<PhoneVerifyUiState> = _state.asStateFlow()

    fun sendCode(e164: String, localLen: Int) {
        // Android's PhoneCountry carries no per-country length, so apply a generic
        // E.164 subscriber check (4–15 digits) — covers every dial code in the list.
        if (localLen < 4) {
            _state.value = _state.value.copy(error = "Enter a valid phone number")
            return
        }
        _state.value = _state.value.copy(error = null, isSubmitting = true)
        viewModelScope.launch {
            try {
                sessionManager.requestPhoneOtp(e164)
                _state.value = _state.value.copy(isSubmitting = false, step = PhoneStep.OTP)
            } catch (e: ApiError) {
                _state.value = _state.value.copy(isSubmitting = false, error = e.message)
            } catch (e: Exception) {
                _state.value = _state.value.copy(isSubmitting = false, error = e.message ?: "Something went wrong")
            }
        }
    }

    fun verifyOtp(e164: String, code: String) {
        if (code.length != 6) {
            _state.value = _state.value.copy(error = "Enter the 6-digit code.")
            return
        }
        _state.value = _state.value.copy(error = null, isSubmitting = true)
        viewModelScope.launch {
            try {
                sessionManager.confirmPhoneOtp(e164, code) // updates phase → gate routes onward
                _state.value = _state.value.copy(isSubmitting = false, step = PhoneStep.DONE)
            } catch (e: ApiError) {
                _state.value = _state.value.copy(isSubmitting = false, error = e.message)
            } catch (e: Exception) {
                _state.value = _state.value.copy(isSubmitting = false, error = e.message ?: "Something went wrong")
            }
        }
    }

    fun changeNumber() {
        _state.value = _state.value.copy(step = PhoneStep.PHONE, error = null)
    }

    fun clearError() {
        if (_state.value.error != null) _state.value = _state.value.copy(error = null)
    }
}

/**
 * Full-screen phone-verification gate — port of iOS `PhoneVerifyView`. Shown when
 * the signed-in user must verify phone after the 24h grace period. Three steps:
 * phone (📱) → OTP (🔐) → done (✅), blue buttons. On confirm, SessionManager
 * updates the user and the root gate routes onward.
 */
@Composable
fun PhoneVerifyScreen(
    onDone: () -> Unit = {},
    viewModel: PhoneVerifyViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()

    var country by remember { mutableStateOf(PhoneCountry.india) }
    var local by remember { mutableStateOf("") }
    var otp by remember { mutableStateOf("") }

    PhoneVerifyContent(
        state = state,
        country = country,
        local = local,
        otp = otp,
        onCountrySelect = { country = it },
        onLocalChange = { v -> local = v.filter { it.isDigit() }.take(15); viewModel.clearError() },
        onOtpChange = { otp = it; viewModel.clearError() },
        onSend = { e164, len -> viewModel.sendCode(e164, len) },
        onVerify = { e164, code -> viewModel.verifyOtp(e164, code) },
        onChangeNumber = { otp = ""; viewModel.changeNumber() },
    )
}

/**
 * Stateless body of [PhoneVerifyScreen] — the phone → OTP → done step machine.
 * Extracted for headless rendering.
 */
@Composable
internal fun PhoneVerifyContent(
    state: PhoneVerifyUiState,
    country: PhoneCountry,
    local: String,
    otp: String,
    onCountrySelect: (PhoneCountry) -> Unit,
    onLocalChange: (String) -> Unit,
    onOtpChange: (String) -> Unit,
    onSend: (String, Int) -> Unit,
    onVerify: (String, String) -> Unit,
    onChangeNumber: () -> Unit,
) {
    val colors = LokipsTheme.colors

    val e164 = "${country.dialCode}$local"

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Spacer(Modifier.height(20.dp))

        when (state.step) {
            PhoneStep.PHONE -> {
                EmojiCircle(emoji = "📱")
                Spacer(Modifier.height(16.dp))
                Heading("Verify your phone number")
                Subtitle("Your 24-hour grace period has ended. Please verify your phone number to continue using Lokips.")
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    CountryCodePickerButton(country = country, onSelect = onCountrySelect)
                    LokipsTextField(
                        value = local,
                        onValueChange = onLocalChange,
                        placeholder = "Phone number (digits only)",
                        keyboardType = KeyboardType.Number,
                        modifier = Modifier.weight(1f),
                    )
                }
                Spacer(Modifier.height(8.dp))
                LeftError(state.error)
                BlueButton(if (state.isSubmitting) "Sending…" else "Send Verification Code", state.isSubmitting) {
                    onSend(e164, local.length)
                }
            }

            PhoneStep.OTP -> {
                EmojiCircle(emoji = "🔐")
                Spacer(Modifier.height(16.dp))
                Heading("Enter OTP")
                Subtitle("Code sent to $e164")
                OtpBoxesField(code = otp, onCodeChange = onOtpChange, hasError = state.error != null)
                Spacer(Modifier.height(16.dp))
                LeftError(state.error)
                BlueButton(if (state.isSubmitting) "Verifying…" else "Verify", state.isSubmitting) {
                    onVerify(e164, otp)
                }
                Spacer(Modifier.height(16.dp))
                Text(
                    "← Change number",
                    style = LokipsType.sans(14),
                    color = colors.muted,
                    modifier = Modifier.clickable { onChangeNumber() },
                )
            }

            PhoneStep.DONE -> {
                Text("✅", fontSize = 64.sp, modifier = Modifier.padding(bottom = 16.dp))
                Heading("Phone Verified!")
                Text("Redirecting you to Lokips…", style = LokipsType.sans(14), color = colors.blue)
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
        textAlign = TextAlign.Center,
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
private fun LeftError(error: String?) {
    if (error != null) {
        Text(
            error,
            style = LokipsType.sans(13),
            color = LokipsTheme.colors.error,
            modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
        )
    }
}

@Composable
private fun BlueButton(label: String, disabled: Boolean, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(48.dp)
            .clip(LokipsShapes.pill)
            .background(colors.blue)
            .let { if (!disabled) it.clickable { onClick() } else it },
        contentAlignment = Alignment.Center,
    ) {
        Text(label, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.onBrand)
    }
}
