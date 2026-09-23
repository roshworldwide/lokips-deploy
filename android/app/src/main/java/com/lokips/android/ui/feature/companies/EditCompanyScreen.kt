package com.lokips.android.ui.feature.companies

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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.Company
import com.lokips.android.data.model.UpdateCompanyPayload
import com.lokips.android.data.repository.CompanyRepository
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsTextField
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
 * Edit an existing company — port of iOS `EditCompanyView`. PUSHED screen that
 * hydrates from [CompanyRepository.fetch], a back arrow + a "Save" action in the
 * bar. On success it toasts "Updated" and pops back.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EditCompanyScreen(
    companyId: String,
    onBack: () -> Unit,
    vm: EditCompanyViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val ui by vm.ui.collectAsStateWithLifecycle()

    LaunchedEffect(companyId) { vm.load(companyId) }
    LaunchedEffect(ui.saved) {
        if (ui.saved) { toast.show("Updated", Icons.Filled.Check, colors.success); onBack() }
    }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Edit company", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, "Cancel", tint = colors.ink)
                }
            },
            actions = {
                Box(
                    Modifier
                        .padding(end = 16.dp)
                        .clickable(enabled = !ui.isSubmitting && ui.hydrated) { vm.save() },
                ) {
                    if (ui.isSubmitting) {
                        CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                    } else {
                        Text(
                            "Save",
                            style = LokipsType.sans(16, FontWeight.Bold),
                            color = if (ui.hydrated) colors.blue else colors.muted,
                        )
                    }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        if (!ui.hydrated) {
            Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator(color = colors.blue) }
            return@Column
        }

        EditCompanyContent(
            ui = ui,
            onName = vm::setName,
            onTagline = vm::setTagline,
            onIndustry = vm::setIndustry,
            onSize = vm::setSize,
            onCountry = vm::setCountry,
            onCity = vm::setCity,
            onAddress = vm::setAddress,
            onDescription = vm::setDescription,
            onWebsite = vm::setWebsite,
        )
    }
}

/**
 * Stateless edit-company form body. Takes a hydrated [EditCompanyViewModel.UiState]
 * plus field-setter lambdas — zero VM/repo access — so it can be Roborazzi-rendered
 * with a mock, fully-populated state.
 */
@Composable
internal fun EditCompanyContent(
    ui: EditCompanyViewModel.UiState,
    onName: (String) -> Unit = {},
    onTagline: (String) -> Unit = {},
    onIndustry: (String) -> Unit = {},
    onSize: (String) -> Unit = {},
    onCountry: (String) -> Unit = {},
    onCity: (String) -> Unit = {},
    onAddress: (String) -> Unit = {},
    onDescription: (String) -> Unit = {},
    onWebsite: (String) -> Unit = {},
) {
    val colors = LokipsTheme.colors

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(24.dp),
    ) {
        Section("Identity") {
            Labeled("Company name") {
                LokipsTextField(ui.name, onName, placeholder = "Company name", imeAction = ImeAction.Next)
            }
            Labeled("Tagline") {
                LokipsTextField(ui.tagline, onTagline, placeholder = "Tagline", imeAction = ImeAction.Next)
            }
            Labeled("Industry") {
                LokipsTextField(ui.industry, onIndustry, placeholder = "Industry", imeAction = ImeAction.Next)
            }
            Labeled("Size") {
                LokipsTextField(ui.size, onSize, placeholder = "Size", imeAction = ImeAction.Next)
            }
        }

        Section("Location") {
            Labeled("Country") {
                LokipsTextField(ui.country, onCountry, placeholder = "Country", imeAction = ImeAction.Next)
            }
            Labeled("City") {
                LokipsTextField(ui.city, onCity, placeholder = "City", imeAction = ImeAction.Next)
            }
            Labeled("Address") {
                LokipsTextField(ui.address, onAddress, placeholder = "Address")
            }
        }

        Section("Details") {
            Labeled("Description") {
                LokipsTextField(ui.description, onDescription, placeholder = "Description", singleLine = false)
            }
            Labeled("Website") {
                LokipsTextField(
                    ui.website, onWebsite,
                    placeholder = "Website", keyboardType = KeyboardType.Uri,
                )
            }
        }

        ui.error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }
        Box(Modifier.size(12.dp))
    }
}

@Composable
private fun Section(title: String, content: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(title.uppercase(), style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(colors.surface)
                .border(1.dp, colors.border, RoundedCornerShape(12.dp))
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) { content() }
    }
}

@Composable
private fun Labeled(label: String, content: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink)
        content()
    }
}

@HiltViewModel
class EditCompanyViewModel @Inject constructor(
    private val companyRepository: CompanyRepository,
) : ViewModel() {

    data class UiState(
        val companyId: String = "",
        val hydrated: Boolean = false,
        val name: String = "",
        val industry: String = "",
        val size: String = "",
        val country: String = "",
        val city: String = "",
        val address: String = "",
        val tagline: String = "",
        val description: String = "",
        val website: String = "",
        val isSubmitting: Boolean = false,
        val error: String? = null,
        val saved: Boolean = false,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun load(companyId: String) {
        if (_ui.value.companyId == companyId && _ui.value.hydrated) return
        viewModelScope.launch {
            val company = runCatching { companyRepository.fetch(companyId) }.getOrNull()
            if (company != null) hydrate(company)
            else _ui.update { it.copy(companyId = companyId, error = "Couldn't load company") }
        }
    }

    private fun hydrate(c: Company) {
        _ui.value = UiState(
            companyId = c.id,
            hydrated = true,
            name = c.name,
            industry = c.industry.orEmpty(),
            size = c.size.orEmpty(),
            country = c.country.orEmpty(),
            city = c.city.orEmpty(),
            address = c.address.orEmpty(),
            tagline = c.tagline.orEmpty(),
            description = c.description,
            website = c.website.orEmpty(),
        )
    }

    fun setName(v: String) = _ui.update { it.copy(name = v) }
    fun setIndustry(v: String) = _ui.update { it.copy(industry = v) }
    fun setSize(v: String) = _ui.update { it.copy(size = v) }
    fun setCountry(v: String) = _ui.update { it.copy(country = v) }
    fun setCity(v: String) = _ui.update { it.copy(city = v) }
    fun setAddress(v: String) = _ui.update { it.copy(address = v) }
    fun setTagline(v: String) = _ui.update { it.copy(tagline = v) }
    fun setDescription(v: String) = _ui.update { it.copy(description = v) }
    fun setWebsite(v: String) = _ui.update { it.copy(website = v) }

    fun save() {
        val s = _ui.value
        if (s.isSubmitting || !s.hydrated) return
        viewModelScope.launch {
            _ui.update { it.copy(isSubmitting = true, error = null) }
            val payload = UpdateCompanyPayload(
                name = s.name,
                industry = s.industry.ifEmpty { null },
                size = s.size.ifEmpty { null },
                country = s.country.ifEmpty { null },
                city = s.city.ifEmpty { null },
                address = s.address.ifEmpty { null },
                tagline = s.tagline.ifEmpty { null },
                description = s.description,
                website = s.website.ifEmpty { null },
            )
            runCatching { companyRepository.update(s.companyId, payload) }
                .onSuccess { _ui.update { it.copy(isSubmitting = false, saved = true) } }
                .onFailure { e -> _ui.update { it.copy(isSubmitting = false, error = e.message ?: "Couldn't update company") } }
        }
    }
}
