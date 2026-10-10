package com.lokips.android.ui.feature.companies

import com.lokips.android.ui.components.iconClickable
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.outlined.AddBox
import androidx.compose.material.icons.outlined.Business
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.Company
import com.lokips.android.data.repository.CompanyRepository
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.DrawerAvatar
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
 * The signed-in user's owned companies — port of iOS `CompaniesListView`.
 * Backend has no global companies-browse endpoint; this scope is intentionally
 * "yours" only ([CompanyRepository.mine]). SECTION header (hamburger), trailing
 * "create company" action. Tap a row → CompanyProfile.
 */
@Composable
fun CompaniesListScreen(
    onOpenCompany: (String) -> Unit,
    onCreateCompany: () -> Unit,
    onOpenDrawer: () -> Unit,
    viewModel: CompaniesListViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsStateWithLifecycle()

    CompaniesListContent(
        companies = ui.companies,
        isLoading = ui.isLoading,
        onOpenCompany = onOpenCompany,
        onCreateCompany = onCreateCompany,
        onOpenDrawer = onOpenDrawer,
    )
}

/**
 * Stateless companies-list body. Takes the owned-companies list + event lambdas
 * as params — zero VM/repo access — so it can be Roborazzi-rendered with mock
 * [Company] rows.
 */
@Composable
internal fun CompaniesListContent(
    companies: List<Company>,
    isLoading: Boolean,
    onOpenCompany: (String) -> Unit,
    onCreateCompany: () -> Unit,
    onOpenDrawer: () -> Unit,
) {
    val colors = LokipsTheme.colors

    Column(Modifier.fillMaxSize().background(colors.background)) {
        CompaniesTopBar(onOpenDrawer = onOpenDrawer, onCreateCompany = onCreateCompany)
        HorizontalDivider(color = colors.border)

        when {
            isLoading && companies.isEmpty() -> Box(
                Modifier.fillMaxSize(),
                Alignment.Center,
            ) { CircularProgressIndicator(color = colors.blue) }

            companies.isEmpty() -> EmptyStateView(
                icon = Icons.Outlined.Business,
                title = "No companies yet",
                message = "Create your company profile to surface it to clients and collaborators.",
                actionLabel = "Create company",
                onAction = onCreateCompany,
            )

            else -> LazyColumn(Modifier.fillMaxSize()) {
                item {
                    Text(
                        "Your companies (${companies.size})".uppercase(),
                        style = LokipsType.sans(12, FontWeight.SemiBold),
                        color = colors.muted,
                        modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 6.dp),
                    )
                }
                items(companies, key = { it.id }) { company ->
                    CompanyRow(company = company, onClick = { onOpenCompany(company.id) })
                    HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 72.dp))
                }
            }
        }
    }
}

@Composable
private fun CompaniesTopBar(onOpenDrawer: () -> Unit, onCreateCompany: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(horizontal = 12.dp)) {
        DrawerAvatar(
            size = 30.dp,
            modifier = Modifier.align(Alignment.CenterStart).clickable { onOpenDrawer() },
        )
        Text(
            "Companies",
            style = LokipsType.sans(17, FontWeight.SemiBold),
            color = colors.ink,
            modifier = Modifier.align(Alignment.Center),
        )
        Icon(
            Icons.Outlined.AddBox, "Create company", tint = colors.blue,
            modifier = Modifier.align(Alignment.CenterEnd).size(24.dp).iconClickable { onCreateCompany() },
        )
    }
}

@Composable
private fun CompanyRow(company: Company, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .clickable { onClick() }
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        UserAvatar(company.name, company.avatar, size = 44.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(
                company.name,
                style = LokipsType.sans(15, FontWeight.SemiBold),
                color = colors.ink,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            company.tagline?.takeIf { it.isNotEmpty() }?.let { tagline ->
                Text(
                    tagline,
                    style = LokipsType.sans(13),
                    color = colors.muted,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                company.industry?.takeIf { it.isNotEmpty() }?.let { industry ->
                    Text(industry, style = LokipsType.sans(11), color = colors.muted)
                }
                company.city?.takeIf { it.isNotEmpty() }?.let { city ->
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Icon(Icons.Filled.Place, null, tint = colors.muted, modifier = Modifier.size(11.dp))
                        Text(city, style = LokipsType.sans(11), color = colors.muted)
                    }
                }
            }
        }
    }
}

@HiltViewModel
class CompaniesListViewModel @Inject constructor(
    private val companyRepository: CompanyRepository,
) : ViewModel() {

    data class UiState(
        val companies: List<Company> = emptyList(),
        val isLoading: Boolean = false,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    init { load() }

    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = it.companies.isEmpty()) }
            val result = runCatching { companyRepository.mine() }.getOrNull()
            _ui.update { it.copy(companies = result ?: it.companies, isLoading = false) }
        }
    }
}
