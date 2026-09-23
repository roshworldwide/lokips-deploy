package com.lokips.android.ui.feature.accountlifecycle

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.core.network.userMessage
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class ReactivationViewModel @Inject constructor(
    private val sessionManager: SessionManager,
    private val userRepository: UserRepository,
) : ViewModel() {

    data class UiState(val isProcessing: Boolean = false, val error: String? = null)

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun reactivate() {
        viewModelScope.launch {
            _ui.update { it.copy(isProcessing = true, error = null) }
            runCatching { userRepository.reactivateAccount() }
                .onSuccess { sessionManager.applyUpdatedUser(it) }
                .onFailure { e -> _ui.update { it.copy(error = e.userMessage("Couldn't reactivate your account. Try again.")) } }
            _ui.update { it.copy(isProcessing = false) }
        }
    }

    fun cancelDeletion() {
        viewModelScope.launch {
            _ui.update { it.copy(isProcessing = true, error = null) }
            runCatching { userRepository.cancelAccountDeletion() }
                .onSuccess { sessionManager.applyUpdatedUser(it) }
                .onFailure { e -> _ui.update { it.copy(error = e.userMessage("Couldn't cancel deletion. Try again.")) } }
            _ui.update { it.copy(isProcessing = false) }
        }
    }
}

/**
 * Post-login gate for a `deactivated` / `pending_deletion` account — shown by
 * [com.lokips.android.ui.app.LokipsApp] in place of the main app until the user
 * either restores the account or signs back out (keeping it deactivated).
 * Signing in itself doesn't restore anything; this screen is the explicit,
 * separate choice the spec requires.
 */
@Composable
fun ReactivationGateScreen(
    user: User,
    onSignOut: () -> Unit,
    vm: ReactivationViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val ui by vm.ui.collectAsStateWithLifecycle()
    val pendingDeletion = user.accountStatus == "pending_deletion"

    Box(Modifier.fillMaxSize().background(colors.background).padding(24.dp), contentAlignment = Alignment.Center) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(LokipsShapes.card)
                .background(colors.surface)
                .padding(28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Box(
                modifier = Modifier.size(72.dp).clip(RoundedCornerShape(50)).background(colors.hover),
                contentAlignment = Alignment.Center,
            ) {
                Text(if (pendingDeletion) "⏰" else "👋", style = LokipsType.sans(32))
            }
            Text("Welcome back!", style = LokipsType.sans(22, FontWeight.ExtraBold), color = colors.ink)

            if (pendingDeletion) {
                val scheduledAt = user.deletionScheduledAt
                val daysRemaining = scheduledAt?.let {
                    ((it - System.currentTimeMillis()) / 86_400_000L).coerceAtLeast(0)
                }
                Text(
                    "Your account is scheduled for permanent deletion on:",
                    style = LokipsType.sans(14),
                    color = colors.muted,
                    textAlign = TextAlign.Center,
                )
                Text(
                    scheduledAt?.let(RelativeTime::absolute) ?: "—",
                    style = LokipsType.sans(18, FontWeight.ExtraBold),
                    color = colors.error,
                )
                if (daysRemaining != null) {
                    Text("$daysRemaining days remaining", style = LokipsType.sans(13), color = colors.muted)
                }
            } else {
                val deactivatedAt = user.deactivatedAt
                Text(
                    buildString {
                        append("Your account was deactivated")
                        if (deactivatedAt != null) append(" on ${RelativeTime.absolute(deactivatedAt)}")
                        append(". Would you like to restore it?")
                    },
                    style = LokipsType.sans(14),
                    color = colors.muted,
                    textAlign = TextAlign.Center,
                )
            }

            if (ui.error != null) {
                Text(ui.error!!, style = LokipsType.sans(13, FontWeight.Medium), color = colors.error)
            }

            Box(Modifier.padding(top = 14.dp))

            if (ui.isProcessing) {
                CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(24.dp))
            } else {
                if (pendingDeletion) {
                    FilledActionButton("Cancel Deletion & Restore Account", color = colors.success, onClick = vm::cancelDeletion)
                } else {
                    FilledActionButton("Reactivate My Account", color = colors.blue, onClick = vm::reactivate)
                }
                OutlinedActionButton("Log Out (Keep Account Deactivated)", onClick = onSignOut)
            }
        }
    }
}

@Composable
private fun FilledActionButton(label: String, color: Color, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 4.dp)
            .clip(LokipsShapes.pill)
            .background(color)
            .clickable { onClick() }
            .padding(vertical = 14.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, style = LokipsType.sans(15, FontWeight.Bold), color = colors.onBrand)
    }
}

@Composable
private fun OutlinedActionButton(label: String, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 8.dp)
            .clip(LokipsShapes.pill)
            .border(1.dp, colors.border, LokipsShapes.pill)
            .clickable { onClick() }
            .padding(vertical = 14.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
    }
}
