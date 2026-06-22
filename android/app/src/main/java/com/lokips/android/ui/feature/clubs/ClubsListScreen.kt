package com.lokips.android.ui.feature.clubs

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.People
import androidx.compose.material.icons.outlined.AddBox
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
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
import com.lokips.android.data.model.Club
import com.lokips.android.data.repository.ClubRepository
import com.lokips.android.ui.components.EmptyStateView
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
 * Browse + search clubs — port of iOS `ClubsListView`. Search capsule +
 * category chips at the top, a clubs list below. SECTION header (hamburger),
 * trailing "create club" action. Tap a row → ClubDetail.
 */
@Composable
fun ClubsListScreen(
    onOpenClub: (String) -> Unit,
    onCreateClub: () -> Unit,
    onOpenDrawer: () -> Unit,
    viewModel: ClubsListViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val ui by viewModel.ui.collectAsStateWithLifecycle()

    Column(Modifier.fillMaxSize().background(colors.background)) {
        ClubsTopBar(onOpenDrawer = onOpenDrawer, onCreateClub = onCreateClub)

        SearchField(
            query = ui.query,
            onQueryChange = viewModel::onQueryChange,
            onClear = { viewModel.onQueryChange("") },
        )
        CategoryChips(
            categories = viewModel.categories,
            category = ui.category,
            onSelect = viewModel::onCategorySelect,
        )
        HorizontalDivider(color = colors.border)

        when {
            ui.isLoading && ui.clubs.isEmpty() -> Box(
                Modifier.fillMaxWidth().padding(40.dp),
                Alignment.Center,
            ) { CircularProgressIndicator(color = colors.blue) }

            ui.clubs.isEmpty() -> EmptyStateView(
                icon = Icons.Outlined.Groups,
                title = "No clubs yet",
                message = "Be the first to start a club.",
                actionLabel = "Create a club",
                onAction = onCreateClub,
            )

            else -> LazyColumn(Modifier.fillMaxSize()) {
                items(ui.clubs, key = { it.id }) { club ->
                    ClubRow(club = club, onClick = { onOpenClub(club.id) })
                    HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 70.dp))
                }
            }
        }
    }
}

@Composable
private fun ClubsTopBar(onOpenDrawer: () -> Unit, onCreateClub: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(horizontal = 12.dp)) {
        Icon(
            Icons.Filled.Menu, "Open navigation", tint = colors.ink,
            modifier = Modifier.align(Alignment.CenterStart).size(26.dp).clickable { onOpenDrawer() },
        )
        Text(
            "Clubs",
            style = LokipsType.sans(17, FontWeight.SemiBold),
            color = colors.ink,
            modifier = Modifier.align(Alignment.Center),
        )
        Icon(
            Icons.Outlined.AddBox, "Create a club", tint = colors.blue,
            modifier = Modifier.align(Alignment.CenterEnd).size(24.dp).clickable { onCreateClub() },
        )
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
                    Text("Search clubs", style = LokipsType.sans(15), color = colors.muted)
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
                    .clickable { onSelect(if (c == "All") "" else c.lowercase()) }
                    .padding(horizontal = 14.dp, vertical = 8.dp),
            )
        }
    }
}

@Composable
private fun ClubRow(club: Club, onClick: () -> Unit) {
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
                if (club.isPrivate) {
                    Icon(Icons.Filled.Lock, "Private", tint = colors.muted, modifier = Modifier.size(11.dp))
                }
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
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                    Icon(Icons.Filled.People, null, tint = colors.muted, modifier = Modifier.size(13.dp))
                    Text("${club.memberCount}", style = LokipsType.sans(12), color = colors.muted)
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
            }
        }
    }
}

@HiltViewModel
class ClubsListViewModel @Inject constructor(
    private val clubRepository: ClubRepository,
) : ViewModel() {

    /**
     * Hardcoded categories — backend has no category catalog endpoint; these
     * mirror the web's create-club form (iOS parity).
     */
    val categories: List<String> = listOf(
        "All", "Technology", "Design", "Engineering", "Product",
        "Founders", "Marketing", "Finance", "Education", "Lifestyle",
    )

    data class UiState(
        val clubs: List<Club> = emptyList(),
        val query: String = "",
        val category: String = "",
        val isLoading: Boolean = false,
    )

    private val _ui = MutableStateFlow(UiState())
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
            _ui.update { it.copy(isLoading = it.clubs.isEmpty()) }
            val s = _ui.value
            val result = runCatching {
                clubRepository.list(
                    category = s.category.takeIf { it.isNotEmpty() },
                    query = s.query.takeIf { it.isNotEmpty() },
                )
            }.getOrNull()
            _ui.update { it.copy(clubs = result ?: it.clubs, isLoading = false) }
        }
    }
}
