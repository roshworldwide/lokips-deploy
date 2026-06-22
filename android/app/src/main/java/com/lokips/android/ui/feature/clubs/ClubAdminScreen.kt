package com.lokips.android.ui.feature.clubs

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.outlined.PersonSearch
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.Club
import com.lokips.android.data.model.ClubMember
import com.lokips.android.data.model.ClubMemberStatus
import com.lokips.android.data.model.ClubRole
import com.lokips.android.data.repository.ClubRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Club admin panel — approve pending members, promote to admin.
 * Port of iOS `ClubAdminView`. Gated to owners/admins via the detail's role
 * check before navigation.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ClubAdminScreen(
    clubId: String,
    onBack: () -> Unit,
    onOpenProfile: (String) -> Unit,
    viewModel: ClubAdminViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val ui by viewModel.ui.collectAsStateWithLifecycle()

    LaunchedEffect(clubId) { viewModel.load(clubId) }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Manage club", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink)
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        when {
            ui.isLoading && ui.members.isEmpty() -> Box(
                Modifier.fillMaxSize(),
                Alignment.Center,
            ) { CircularProgressIndicator(color = colors.blue) }

            ui.pending.isEmpty() && ui.active.isEmpty() -> EmptyStateView(
                icon = Icons.Outlined.PersonSearch,
                title = "No members yet",
            )

            else -> LazyColumn(Modifier.fillMaxSize()) {
                if (ui.pending.isNotEmpty()) {
                    item(key = "pending-header") {
                        SectionHeader("Pending requests (${ui.pending.size})")
                    }
                    items(ui.pending, key = { "pending-${it.id}" }) { member ->
                        PendingRow(
                            member = member,
                            isBusy = ui.pendingActionFor == member.user.id,
                            onApprove = { viewModel.approve(member) { toast.show(it) } },
                            onOpenProfile = { onOpenProfile(member.user.username) },
                        )
                        HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 16.dp))
                    }
                }
                if (ui.active.isNotEmpty()) {
                    item(key = "active-header") {
                        SectionHeader("Members (${ui.active.size})")
                    }
                    items(ui.active, key = { "active-${it.id}" }) { member ->
                        ActiveRow(
                            member = member,
                            isOwner = ui.isOwner,
                            isBusy = ui.pendingActionFor == member.user.id,
                            onPromote = { viewModel.promote(member) { toast.show(it) } },
                            onOpenProfile = { onOpenProfile(member.user.username) },
                        )
                        HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 16.dp))
                    }
                }
            }
        }
    }
}

@Composable
private fun SectionHeader(title: String) {
    val colors = LokipsTheme.colors
    Text(
        title.uppercase(),
        style = LokipsType.sans(12, FontWeight.SemiBold),
        color = colors.muted,
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 6.dp),
    )
}

@Composable
private fun PendingRow(
    member: ClubMember,
    isBusy: Boolean,
    onApprove: () -> Unit,
    onOpenProfile: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .clickable { onOpenProfile() }
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        UserAvatar(member.user.name, member.user.avatar, size = 36.dp)
        Column(Modifier.weight(1f)) {
            Text(member.user.name, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
            Text("@${member.user.username}", style = LokipsType.sans(12), color = colors.muted)
        }
        Box(
            Modifier
                .clip(RoundedCornerShape(50))
                .background(if (isBusy) colors.blueDisabled else colors.blue)
                .clickable(enabled = !isBusy, onClick = onApprove)
                .padding(horizontal = 14.dp, vertical = 7.dp),
            contentAlignment = Alignment.Center,
        ) {
            if (isBusy) {
                CircularProgressIndicator(color = colors.onBrand, strokeWidth = 2.dp, modifier = Modifier.size(14.dp))
            } else {
                Text("Approve", style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.onBrand)
            }
        }
    }
}

@Composable
private fun ActiveRow(
    member: ClubMember,
    isOwner: Boolean,
    isBusy: Boolean,
    onPromote: () -> Unit,
    onOpenProfile: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .clickable { onOpenProfile() }
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        UserAvatar(member.user.name, member.user.avatar, size = 36.dp)
        Column(Modifier.weight(1f)) {
            Text(member.user.name, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
            Text("@${member.user.username}", style = LokipsType.sans(12), color = colors.muted)
        }
        RoleBadge(member.role)
        if (isOwner && member.role == ClubRole.MEMBER) {
            Box(
                Modifier
                    .clip(RoundedCornerShape(50))
                    .border(1.dp, colors.border, RoundedCornerShape(50))
                    .clickable(enabled = !isBusy, onClick = onPromote)
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                contentAlignment = Alignment.Center,
            ) {
                if (isBusy) {
                    CircularProgressIndicator(color = colors.ink, strokeWidth = 2.dp, modifier = Modifier.size(13.dp))
                } else {
                    Text("Make admin", style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.ink)
                }
            }
        }
    }
}

@Composable
internal fun RoleBadge(role: ClubRole) {
    val colors = LokipsTheme.colors
    val bg = when (role) {
        ClubRole.OWNER -> Color(0xFFAF52DE).copy(alpha = 0.15f)
        ClubRole.ADMIN -> colors.blue.copy(alpha = 0.15f)
        ClubRole.MEMBER -> colors.hover
    }
    val fg = when (role) {
        ClubRole.OWNER -> Color(0xFFAF52DE)
        ClubRole.ADMIN -> colors.blue
        ClubRole.MEMBER -> colors.ink
    }
    Text(
        role.name.lowercase().replaceFirstChar { it.uppercase() },
        style = LokipsType.sans(11, FontWeight.SemiBold),
        color = fg,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(bg)
            .padding(horizontal = 8.dp, vertical = 3.dp),
    )
}

@HiltViewModel
class ClubAdminViewModel @Inject constructor(
    private val clubRepository: ClubRepository,
    sessionManager: SessionManager,
) : ViewModel() {

    private var clubId: String = ""
    private val currentUserId: String? = sessionManager.user?.id

    data class UiState(
        val club: Club? = null,
        val members: List<ClubMember> = emptyList(),
        val isLoading: Boolean = false,
        val pendingActionFor: String? = null,
        val currentUserId: String? = null,
    ) {
        val pending: List<ClubMember> get() = members.filter { it.status == ClubMemberStatus.PENDING }
        val active: List<ClubMember> get() =
            members.filter { it.status == ClubMemberStatus.ACTIVE && it.role != ClubRole.OWNER }
        val isOwner: Boolean get() = club != null && club.ownerId == currentUserId
    }

    private val _ui = MutableStateFlow(UiState(currentUserId = currentUserId))
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun load(clubId: String) {
        this.clubId = clubId
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true) }
            val club = runCatching { clubRepository.fetch(clubId) }.getOrNull()
            val members = runCatching { clubRepository.members(clubId) }.getOrDefault(emptyList())
            _ui.update { it.copy(club = club ?: it.club, members = members, isLoading = false) }
        }
    }

    fun approve(member: ClubMember, onToast: (String) -> Unit) {
        if (_ui.value.pendingActionFor != null) return
        _ui.update { it.copy(pendingActionFor = member.user.id) }
        viewModelScope.launch {
            val ok = runCatching { clubRepository.approveMember(clubId, member.user.id) }.isSuccess
            if (ok) {
                _ui.update { state ->
                    val updated = state.members.map {
                        if (it.id == member.id) it.copy(status = ClubMemberStatus.ACTIVE) else it
                    }
                    state.copy(members = updated, pendingActionFor = null)
                }
                onToast("Approved")
            } else {
                _ui.update { it.copy(pendingActionFor = null) }
                onToast("Couldn't approve")
            }
        }
    }

    fun promote(member: ClubMember, onToast: (String) -> Unit) {
        if (_ui.value.pendingActionFor != null) return
        _ui.update { it.copy(pendingActionFor = member.user.id) }
        viewModelScope.launch {
            val ok = runCatching { clubRepository.promoteToAdmin(clubId, member.user.id) }.isSuccess
            if (ok) {
                _ui.update { state ->
                    val updated = state.members.map {
                        if (it.id == member.id) it.copy(role = ClubRole.ADMIN) else it
                    }
                    state.copy(members = updated, pendingActionFor = null)
                }
                onToast("Promoted to admin")
            } else {
                _ui.update { it.copy(pendingActionFor = null) }
                onToast("Couldn't promote")
            }
        }
    }
}
