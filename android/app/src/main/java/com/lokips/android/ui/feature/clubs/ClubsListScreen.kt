package com.lokips.android.ui.feature.clubs

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.People
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.WorkspacePremium
import androidx.compose.material.icons.outlined.AddBox
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.data.model.Club
import com.lokips.android.data.model.ClubMemberStatus
import com.lokips.android.data.repository.ClubRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.DrawerAvatar
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Browse + search clubs — mirrors the web `Clubs` page. Search capsule +
 * category chips at the top, a "Discover Clubs" heading, then the clubs list.
 * Each row has a per-club Join/Joined/Pending/Request-to-Join button; owners and
 * admins get a "Manage Club" dropdown in the top bar. Tap a row → ClubDetail.
 */
@Composable
fun ClubsListScreen(
    onOpenClub: (String) -> Unit,
    onCreateClub: () -> Unit,
    onManageClub: (String) -> Unit,
    onOpenDrawer: () -> Unit,
    viewModel: ClubsListViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsStateWithLifecycle()
    ClubsListContent(
        ui = ui,
        categories = viewModel.categories,
        onOpenClub = onOpenClub,
        onCreateClub = onCreateClub,
        onManageClub = onManageClub,
        onOpenDrawer = onOpenDrawer,
        onQueryChange = viewModel::onQueryChange,
        onCategorySelect = viewModel::onCategorySelect,
        onToggleJoin = viewModel::toggleJoin,
        onRetry = viewModel::load,
    )
}

/**
 * Stateless clubs-browse body. Takes the [ClubsListViewModel.UiState] plus event
 * lambdas — zero VM/repo access — so it can be Roborazzi-rendered with a mock list.
 */
@Composable
internal fun ClubsListContent(
    ui: ClubsListViewModel.UiState,
    categories: List<String>,
    onOpenClub: (String) -> Unit,
    onCreateClub: () -> Unit,
    onManageClub: (String) -> Unit,
    onOpenDrawer: () -> Unit,
    onQueryChange: (String) -> Unit,
    onCategorySelect: (String) -> Unit,
    onToggleJoin: (String) -> Unit,
    onRetry: () -> Unit,
) {
    val colors = LokipsTheme.colors

    Column(Modifier.fillMaxSize().background(colors.background)) {
        ClubsTopBar(
            ownedClubs = ui.ownedClubs,
            onOpenDrawer = onOpenDrawer,
            onCreateClub = onCreateClub,
            onManageClub = onManageClub,
        )

        SearchField(
            query = ui.query,
            onQueryChange = onQueryChange,
            onClear = { onQueryChange("") },
        )
        CategoryChips(
            categories = categories,
            category = ui.category,
            onSelect = onCategorySelect,
        )
        HorizontalDivider(color = colors.border)

        when {
            ui.isLoading && ui.clubs.isEmpty() -> Box(
                Modifier.fillMaxWidth().padding(40.dp),
                Alignment.Center,
            ) { CircularProgressIndicator(color = colors.blue) }

            ui.error != null && ui.clubs.isEmpty() -> ErrorState(
                message = ui.error!!,
                onRetry = onRetry,
            )

            ui.clubs.isEmpty() -> Column(Modifier.fillMaxSize()) {
                DiscoverHeading()
                EmptyStateView(
                    icon = Icons.Outlined.Groups,
                    title = "No clubs found",
                    message = "Try adjusting your search or browse different categories",
                    actionLabel = "Create a Club",
                    onAction = onCreateClub,
                )
            }

            else -> LazyColumn(Modifier.fillMaxSize()) {
                item { DiscoverHeading() }
                items(ui.clubs, key = { it.id }) { club ->
                    ClubRow(
                        club = club,
                        onClick = { onOpenClub(club.id) },
                        onToggleJoin = { onToggleJoin(club.id) },
                    )
                    HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 70.dp))
                }
            }
        }
    }
}

@Composable
private fun DiscoverHeading() {
    val colors = LokipsTheme.colors
    Column(
        Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 8.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text("Discover Clubs", style = LokipsType.sans(19, FontWeight.SemiBold), color = colors.ink)
        Text(
            "Find and join clubs that match your interests",
            style = LokipsType.sans(13),
            color = colors.muted,
        )
    }
}

@Composable
private fun ErrorState(message: String, onRetry: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        Modifier.fillMaxWidth().padding(40.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(message, style = LokipsType.sans(14), color = colors.error)
        Box(
            Modifier
                .clip(RoundedCornerShape(50))
                .background(colors.hover)
                .clickable { onRetry() }
                .padding(horizontal = 20.dp, vertical = 10.dp),
        ) {
            Text("Retry", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
        }
    }
}

@Composable
private fun ClubsTopBar(
    ownedClubs: List<Club>,
    onOpenDrawer: () -> Unit,
    onCreateClub: () -> Unit,
    onManageClub: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    var showManage by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(horizontal = 12.dp)) {
        DrawerAvatar(
            size = 30.dp,
            modifier = Modifier.align(Alignment.CenterStart).clickable { onOpenDrawer() },
        )
        Text(
            "Clubs",
            style = LokipsType.sans(17, FontWeight.SemiBold),
            color = colors.ink,
            modifier = Modifier.align(Alignment.Center),
        )
        Row(
            modifier = Modifier.align(Alignment.CenterEnd),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (ownedClubs.isNotEmpty()) {
                Box {
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .clickable { showManage = true }
                            .padding(horizontal = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(Icons.Filled.Settings, null, tint = colors.ink, modifier = Modifier.size(18.dp))
                        Text("Manage Club", style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink)
                    }
                    DropdownMenu(
                        expanded = showManage,
                        onDismissRequest = { showManage = false },
                    ) {
                        Text(
                            "Your Clubs",
                            style = LokipsType.sans(13, FontWeight.SemiBold),
                            color = colors.muted,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                        )
                        ownedClubs.forEach { club ->
                            Row(
                                Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        showManage = false
                                        onManageClub(club.id)
                                    }
                                    .padding(horizontal = 16.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                UserAvatar(club.name, club.avatar, size = 36.dp)
                                Column {
                                    Text(
                                        club.name,
                                        style = LokipsType.sans(14, FontWeight.SemiBold),
                                        color = colors.ink,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Text(
                                        "${club.memberCount} Members · ${club.category ?: "General"}",
                                        style = LokipsType.sans(12),
                                        color = colors.muted,
                                    )
                                }
                            }
                        }
                    }
                }
            }
            Icon(
                Icons.Outlined.AddBox, "Create a club", tint = colors.blue,
                modifier = Modifier.size(24.dp).clickable { onCreateClub() },
            )
        }
    }
}

@Composable
private fun SearchField(query: String, onQueryChange: (String) -> Unit, onClear: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .padding(horizontal = 16.dp, vertical = 8.dp)
            .fillMaxWidth()
            .clip(RoundedCornerShape(50))
            .background(colors.hover)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(Icons.Outlined.Search, null, tint = colors.muted, modifier = Modifier.size(18.dp))
        BasicTextField(
            value = query,
            onValueChange = onQueryChange,
            modifier = Modifier.weight(1f),
            singleLine = true,
            textStyle = LokipsType.sans(15).copy(color = colors.ink),
            cursorBrush = androidx.compose.ui.graphics.SolidColor(colors.blue),
            decorationBox = { inner ->
                if (query.isEmpty()) {
                    Text("Search clubs by name or tag...", style = LokipsType.sans(15), color = colors.muted)
                }
                inner()
            },
        )
        if (query.isNotEmpty()) {
            Icon(
                Icons.Filled.Cancel, "Clear", tint = colors.muted,
                modifier = Modifier.size(18.dp).clickable { onClear() },
            )
        }
    }
}

@Composable
private fun CategoryChips(categories: List<String>, category: String, onSelect: (String) -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .padding(start = 16.dp, end = 16.dp, bottom = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        categories.forEach { c ->
            val selected = (c == "All" && category.isEmpty()) || c.equals(category, ignoreCase = true)
            Text(
                text = c,
                style = LokipsType.sans(13, FontWeight.SemiBold),
                color = if (selected) Color.White else colors.ink,
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(if (selected) colors.blue else colors.hover)
                    .clickable { onSelect(if (c == "All") "" else c) }
                    .padding(horizontal = 14.dp, vertical = 8.dp),
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ClubRow(club: Club, onClick: () -> Unit, onToggleJoin: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .clickable { onClick() }
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        UserAvatar(club.name, club.avatar, size = 48.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    club.name,
                    style = LokipsType.sans(15, FontWeight.SemiBold),
                    color = colors.ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (club.isVerified) {
                    Icon(Icons.Filled.WorkspacePremium, "Verified", tint = colors.blue, modifier = Modifier.size(13.dp))
                }
                if (club.isPrivate) {
                    Icon(Icons.Filled.Lock, "Private", tint = colors.muted, modifier = Modifier.size(11.dp))
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                    Icon(Icons.Filled.People, null, tint = colors.muted, modifier = Modifier.size(13.dp))
                    Text(
                        "${CompactNumber.format(club.memberCount)} Members",
                        style = LokipsType.sans(12),
                        color = colors.muted,
                    )
                }
                val category = club.category
                if (!category.isNullOrEmpty()) {
                    Text(
                        category.replaceFirstChar { it.uppercase() },
                        style = LokipsType.sans(11, FontWeight.SemiBold),
                        color = colors.ink,
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .background(colors.hover)
                            .padding(horizontal = 8.dp, vertical = 3.dp),
                    )
                }
                Box(
                    Modifier
                        .size(8.dp)
                        .clip(CircleShape)
                        .background(activityColor(club.activityLevel, colors.muted)),
                )
            }
            if (club.description.isNotEmpty()) {
                Text(
                    club.description,
                    style = LokipsType.sans(13),
                    color = colors.muted,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (club.tags.isNotEmpty()) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    club.tags.forEach { tag ->
                        Text(
                            "#$tag",
                            style = LokipsType.sans(11, FontWeight.Medium),
                            color = colors.muted,
                            modifier = Modifier
                                .clip(RoundedCornerShape(50))
                                .background(colors.hover)
                                .padding(horizontal = 8.dp, vertical = 3.dp),
                        )
                    }
                }
            }
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.End,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (club.requiresApproval) {
                    Icon(Icons.Filled.Lock, null, tint = colors.muted, modifier = Modifier.size(11.dp))
                    Spacer(Modifier.width(6.dp))
                }
                JoinButton(club = club, onToggleJoin = onToggleJoin)
            }
        }
    }
}

@Composable
private fun JoinButton(club: Club, onToggleJoin: () -> Unit) {
    val colors = LokipsTheme.colors
    val isPending = club.memberStatus == ClubMemberStatus.PENDING
    val isJoined = club.isMember == true && !isPending
    // memberStatus is checked FIRST: a pending request must read "Requested /
    // Pending" (never "Joined"/"Request to Join") and persists across navigation
    // because it comes from the fetched club data. A DECLINED status renders the
    // plain "Request to Join" here — the decline note is detail-page only.
    val label = when {
        isPending -> "Requested"
        isJoined -> "Joined"
        club.requiresApproval -> "Request to Join"
        else -> "Join"
    }
    // Filled for the "Join" affordance, outline once joined (matches web variant toggle).
    val outline = isJoined
    val shape = RoundedCornerShape(50)
    val base = Modifier
        .height(32.dp)
        .clip(shape)
    val styled = if (outline) {
        base.background(colors.background).border(1.dp, colors.border, shape)
    } else {
        base.background(if (isPending) colors.blueDisabled else colors.blue)
    }
    Box(
        styled
            .clickable(enabled = !isPending) { onToggleJoin() }
            .padding(horizontal = 16.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            style = LokipsType.sans(13, FontWeight.SemiBold),
            color = if (outline) colors.ink else colors.onBrand,
        )
    }
}

private fun activityColor(level: String?, low: Color): Color = when (level) {
    "high" -> Color(0xFF22C55E)
    "medium" -> Color(0xFFEAB308)
    else -> low
}

@HiltViewModel
class ClubsListViewModel @Inject constructor(
    private val clubRepository: ClubRepository,
    sessionManager: SessionManager,
) : ViewModel() {

    private val currentUserId: String? = sessionManager.user?.id

    /**
     * Category filter list — mirrors the web `Clubs` page category pills.
     */
    val categories: List<String> = listOf(
        "All", "Technology", "Business", "Art", "Gaming",
        "Sports", "Finance", "Entertainment", "Education", "Science",
    )

    data class UiState(
        val clubs: List<Club> = emptyList(),
        val query: String = "",
        val category: String = "",
        val isLoading: Boolean = false,
        val error: String? = null,
        val currentUserId: String? = null,
    ) {
        /** Clubs the current user owns or administers — powers the Manage Club menu. */
        val ownedClubs: List<Club> = currentUserId?.let { uid ->
            clubs.filter { it.ownerId == uid || it.adminIds.contains(uid) }
        } ?: emptyList()
    }

    private val _ui = MutableStateFlow(UiState(currentUserId = currentUserId))
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var searchJob: Job? = null

    init { load() }

    fun onQueryChange(value: String) {
        _ui.update { it.copy(query = value) }
        searchJob?.cancel()
        searchJob = viewModelScope.launch {
            delay(300)
            load()
        }
    }

    fun onCategorySelect(category: String) {
        _ui.update { it.copy(category = category) }
        load()
    }

    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = it.clubs.isEmpty(), error = null) }
            val s = _ui.value
            val result = runCatching {
                clubRepository.list(
                    category = s.category.takeIf { it.isNotEmpty() },
                    query = s.query.takeIf { it.isNotEmpty() },
                )
            }
            result
                .onSuccess { clubs -> _ui.update { it.copy(clubs = clubs, isLoading = false, error = null) } }
                .onFailure { e ->
                    _ui.update {
                        it.copy(
                            isLoading = false,
                            error = if (it.clubs.isEmpty()) (e.message ?: "Couldn't load clubs.") else null,
                        )
                    }
                }
        }
    }

    /** Optimistically join/leave a club, then reconcile against the server. */
    fun toggleJoin(clubId: String) {
        val club = _ui.value.clubs.firstOrNull { it.id == clubId } ?: return
        val wasJoined = club.isMember == true
        // Optimistic update.
        _ui.update { state ->
            state.copy(
                clubs = state.clubs.map {
                    if (it.id != clubId) it
                    else if (wasJoined) it.copy(
                        isMember = false,
                        memberStatus = null,
                        memberCount = (it.memberCount - 1).coerceAtLeast(0),
                    ) else it.copy(
                        isMember = !it.requiresApproval,
                        memberStatus = if (it.requiresApproval) ClubMemberStatus.PENDING else ClubMemberStatus.ACTIVE,
                        memberCount = if (it.requiresApproval) it.memberCount else it.memberCount + 1,
                    )
                },
            )
        }
        viewModelScope.launch {
            if (wasJoined) {
                val ok = runCatching { clubRepository.leave(clubId) }.isSuccess
                if (!ok) revert(clubId, club)
            } else {
                val status = runCatching { clubRepository.join(clubId) }.getOrNull()
                if (status == null) revert(clubId, club)
                else _ui.update { state ->
                    state.copy(
                        clubs = state.clubs.map {
                            if (it.id != clubId) it
                            else it.copy(isMember = status == ClubMemberStatus.ACTIVE, memberStatus = status)
                        },
                    )
                }
            }
        }
    }

    private fun revert(clubId: String, original: Club) {
        _ui.update { state ->
            state.copy(clubs = state.clubs.map { if (it.id == clubId) original else it })
        }
    }
}
