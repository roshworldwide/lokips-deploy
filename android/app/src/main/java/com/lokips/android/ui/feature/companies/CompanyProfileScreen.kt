package com.lokips.android.ui.feature.companies

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Business
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.Language
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.outlined.Business
import androidx.compose.material.icons.outlined.Place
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.lokips.android.data.model.Company
import com.lokips.android.data.repository.CompanyRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.EmptyStateView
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
 * Public company profile — port of iOS `CompanyProfileView`. Owner-aware: shows
 * an "Edit" action when the viewer owns the company, else read-only data.
 *
 * VM-bound shell collects state and delegates to the stateless
 * [CompanyProfileContent] so it can be Roborazzi-rendered with a mock [Company].
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CompanyProfileScreen(
    companyId: String,
    onBack: () -> Unit,
    onEdit: (String) -> Unit,
    vm: CompanyProfileViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val ui by vm.ui.collectAsStateWithLifecycle()

    LaunchedEffect(companyId) { vm.load(companyId) }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = {
                Text(
                    ui.company?.name ?: "Company",
                    style = LokipsType.sans(17, FontWeight.SemiBold),
                    color = colors.ink,
                    maxLines = 1,
                )
            },
            navigationIcon = {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink)
                }
            },
            actions = {
                val company = ui.company
                if (company != null && company.ownerId == ui.currentUserId) {
                    Box(
                        Modifier
                            .padding(end = 16.dp)
                            .clickable { onEdit(company.id) },
                    ) {
                        Text("Edit", style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.blue)
                    }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        val company = ui.company
        when {
            company != null -> CompanyProfileContent(
                company = company,
                isOwner = company.ownerId == ui.currentUserId,
                onEdit = { onEdit(company.id) },
            )

            ui.isLoading -> Box(Modifier.fillMaxSize(), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }

            else -> EmptyStateView(
                icon = Icons.Outlined.Business,
                title = "Couldn't load company",
                message = ui.error,
            )
        }
    }
}

/**
 * Stateless company profile body. Takes all data + event lambdas as params —
 * zero VM/repo access — so the screenshot test can render it with a mock
 * [Company]. The [isOwner] / [onEdit] params are exposed for parity with the
 * owner-aware bar but the body itself is read-only.
 */
@Composable
internal fun CompanyProfileContent(
    company: Company,
    isOwner: Boolean,
    onEdit: () -> Unit,
) {
    val colors = LokipsTheme.colors

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        // Banner.
        Box(Modifier.fillMaxWidth().height(140.dp)) {
            val banner = company.banner
            if (!banner.isNullOrBlank()) {
                AsyncImage(banner, null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            } else {
                Box(
                    Modifier.fillMaxSize().background(
                        Brush.linearGradient(
                            listOf(
                                Color(0xFF7856FF).copy(alpha = 0.2f),
                                Color(0xFF1D9BF0).copy(alpha = 0.2f),
                            ),
                        ),
                    ),
                )
            }
        }

        // Overlapping avatar — overlaps the banner by 36dp.
        Box(
            Modifier
                .padding(start = 16.dp)
                .offset(y = (-36).dp)
                .clip(CircleShape)
                .border(4.dp, colors.background, CircleShape),
        ) {
            UserAvatar(company.name, company.avatar, size = 72.dp)
        }

        Column(
            modifier = Modifier
                .padding(horizontal = 16.dp)
                // Pull the content up to fill the avatar's negative offset (iOS .padding(.bottom, -36)).
                .offset(y = (-28).dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(company.name, style = LokipsType.sans(22, FontWeight.Bold), color = colors.ink)

            company.tagline?.takeIf { it.isNotEmpty() }?.let { tagline ->
                Text(tagline, style = LokipsType.sans(15), color = colors.muted)
            }

            MetadataRow(company)

            if (company.description.isNotEmpty()) {
                HorizontalDivider(color = colors.border, modifier = Modifier.padding(vertical = 8.dp))
                Text("About", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.muted)
                Text(company.description, style = LokipsType.sans(15), color = colors.ink)
            }

            DetailsList(company)
        }

        Spacer(Modifier.height(24.dp))
    }
}

@Composable
private fun MetadataRow(c: Company) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.padding(top = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        c.industry?.takeIf { it.isNotEmpty() }?.let {
            MetaLabel(Icons.Filled.Business, it, colors.muted)
        }
        c.size?.takeIf { it.isNotEmpty() }?.let {
            MetaLabel(Icons.Filled.Groups, it, colors.muted)
        }
        c.city?.takeIf { it.isNotEmpty() }?.let {
            MetaLabel(Icons.Outlined.Place, it, colors.muted)
        }
    }
}

@Composable
private fun DetailsList(c: Company) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.padding(top = 12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        c.website?.takeIf { it.isNotEmpty() }?.let {
            DetailLabel(Icons.Filled.Language, it, colors.blue)
        }
        c.address?.takeIf { it.isNotEmpty() }?.let {
            DetailLabel(Icons.Filled.Place, it, colors.muted)
        }
    }
}

/** Icon + 13sp caption, the metadata-row style (iOS `Label(...).font(13)`). */
@Composable
private fun MetaLabel(icon: ImageVector, text: String, tint: Color) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(13.dp))
        Text(text, style = LokipsType.sans(13), color = tint)
    }
}

/** Icon + 14sp caption, the details-list style (iOS `Label(...).font(14)`). */
@Composable
private fun DetailLabel(icon: ImageVector, text: String, tint: Color) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(14.dp))
        Text(text, style = LokipsType.sans(14), color = tint)
    }
}

@HiltViewModel
class CompanyProfileViewModel @Inject constructor(
    private val companyRepository: CompanyRepository,
    sessionManager: SessionManager,
) : ViewModel() {

    val currentUserId: String? = sessionManager.user?.id

    data class UiState(
        val company: Company? = null,
        val isLoading: Boolean = false,
        val error: String? = null,
        val currentUserId: String? = null,
    )

    private val _ui = MutableStateFlow(UiState(currentUserId = currentUserId))
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun load(companyId: String) {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true, error = null) }
            val result = runCatching { companyRepository.fetch(companyId) }
            result
                .onSuccess { company -> _ui.update { it.copy(company = company, isLoading = false) } }
                .onFailure { e ->
                    _ui.update {
                        it.copy(
                            isLoading = false,
                            error = if (it.company == null) (e.message ?: "Couldn't load company") else null,
                        )
                    }
                }
        }
    }
}
