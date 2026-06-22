package com.lokips.android.ui.feature.tools

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.filled.Public
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import android.content.Context
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.BuildConfig
import com.lokips.android.core.common.ImageUpload
import com.lokips.android.data.model.CreateToolPayload
import com.lokips.android.data.repository.ToolRepository
import com.lokips.android.data.repository.UploadRepository
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import javax.inject.Inject

/**
 * Publish a Tool — port of iOS `PublishToolView`.
 *
 * NOTE (parity): publishing to the Web Network is a richer flow (cover-image
 * upload, code libraries, pricing, collaborators) that lives on the Lokips web
 * app. iOS keeps the entry point but directs creators to the web to upload — the
 * published tool then shows up in the marketplace automatically. We mirror that
 * exactly rather than inventing a create-form the backend/clients don't share.
 * See the BACKEND-GAP note in the agent report re: the requested form.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PublishToolScreen(
    onBack: () -> Unit,
    vm: PublishToolViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val context = LocalContext.current

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Publish a Tool", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        Column(
            modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Box(
                modifier = Modifier.size(96.dp).clip(CircleShape).background(colors.blue.copy(alpha = 0.12f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.Public, null, tint = colors.blue, modifier = Modifier.size(40.dp))
            }
            Spacer(Modifier.size(18.dp))
            Text("Publish on the web", style = LokipsType.sans(22, FontWeight.Bold), color = colors.ink)
            Spacer(Modifier.size(18.dp))
            Text(
                "To list a tool on the Web Network — with a cover image, code libraries, pricing and collaborators — publish it from the Lokips web app. It'll appear here automatically.",
                style = LokipsType.sans(15),
                color = colors.muted,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(horizontal = 32.dp),
            )
            Spacer(Modifier.size(22.dp))
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(colors.blue)
                    .clickable {
                        runCatching {
                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(vm.webBaseUrl())))
                        }
                    }
                    .padding(horizontal = 22.dp, vertical = 13.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(Icons.AutoMirrored.Outlined.OpenInNew, null, tint = Color.White, modifier = Modifier.size(18.dp))
                Text("Open Lokips on the web", style = LokipsType.sans(16, FontWeight.SemiBold), color = Color.White)
            }
        }
    }
}

@HiltViewModel
class PublishToolViewModel @Inject constructor(
    @ApplicationContext private val context: Context,
    private val toolRepository: ToolRepository,
    private val uploadRepository: UploadRepository,
) : ViewModel() {

    /**
     * Web app URL the "Open Lokips on the web" CTA opens — derived from the API
     * host exactly like iOS `BuildConfig.webBaseURL` (localhost API → local web,
     * otherwise the production site).
     */
    fun webBaseUrl(): String {
        val host = runCatching { Uri.parse(BuildConfig.API_BASE_URL).host }.getOrNull() ?: ""
        return if (host.contains("localhost") || host.contains("127.0.0.1") || host.contains("10.0.2.2")) {
            "http://10.0.2.2:8080"
        } else {
            "https://lokips.com"
        }
    }

    /**
     * Resize+upload a cover image, then create a tool. Not reachable from the
     * current iOS-parity CTA screen (publishing happens on the web), but provided
     * so the create + image-upload path exists at the VM layer using the shared
     * [ImageUpload] + [UploadRepository] + [ToolRepository.create] APIs.
     */
    fun create(
        name: String,
        tagline: String,
        description: String,
        category: String?,
        websiteUrl: String?,
        priceInr: Int,
        tags: List<String>,
        imageUri: Uri?,
        onDone: (Boolean) -> Unit,
    ) {
        viewModelScope.launch {
            val imageUrl = imageUri?.let { uri ->
                val bytes = withContext(Dispatchers.IO) { ImageUpload.resizeToJpegBytes(context, uri) } ?: return@let null
                runCatching { uploadRepository.upload(bytes, "tool-cover.jpg", "image/jpeg").url }.getOrNull()
            }
            val ok = runCatching {
                toolRepository.create(
                    CreateToolPayload(
                        name = name,
                        tagline = tagline,
                        description = description,
                        category = category,
                        image = imageUrl,
                        websiteUrl = websiteUrl,
                        priceInr = priceInr,
                        isPublished = true,
                        tags = tags,
                    ),
                )
            }.isSuccess
            onDone(ok)
        }
    }
}
