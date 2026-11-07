package com.lokips.android.ui.feature.messages

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.lokips.android.core.network.ApiError
import com.lokips.android.core.network.userMessage
import com.lokips.android.data.model.Gif
import com.lokips.android.data.model.GifPage
import com.lokips.android.ui.feature.search.cssText
import com.lokips.android.ui.theme.LokipsTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay

/**
 * The GIF picker (composer v2, A4): trending first, search as you type, tap one
 * to send it. [load] is `MessageRepository.gifs` — the backend proxies GIPHY, so
 * the app never holds a key and only ever sees GIPHY's own media URLs.
 *
 * "Powered by GIPHY" is GIPHY's API attribution requirement, not decoration.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun GifPickerSheet(
    load: suspend (query: String, offset: Int) -> GifPage,
    onPick: (Gif) -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = LokipsTheme.colors
    var query by remember { mutableStateOf("") }
    var items by remember { mutableStateOf<List<Gif>>(emptyList()) }
    /** The offset of the next page; 0 until the first answer, null once there are no more. */
    var next by remember { mutableStateOf<Int?>(0) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var retry by remember { mutableStateOf(0) }

    suspend fun fetch(offset: Int) {
        loading = true
        try {
            val page = load(query, offset)
            items = (items + page.items).distinctBy { it.id }
            next = page.nextOffset
            error = null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            next = null
            error = if (e is ApiError.Server && e.statusCode == 503) "GIFs are not available." else e.userMessage("Couldn't load GIFs. Try again.")
        } finally {
            loading = false
        }
    }

    // A new query (or Try again) starts over; typing waits a beat so each key press is not a request.
    LaunchedEffect(query, retry) {
        items = emptyList()
        next = 0
        error = null
        if (query.isNotBlank()) delay(300)
        fetch(0)
    }

    val more = next
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = colors.surface,
    ) {
        Column(Modifier.fillMaxWidth().fillMaxHeight(0.85f).imePadding().padding(horizontal = 16.dp)) {
            SearchBox(query, onChange = { query = it })
            Spacer(Modifier.size(12.dp))
            Box(Modifier.weight(1f).fillMaxWidth()) {
                when {
                    items.isEmpty() && error != null -> Column(
                        Modifier.fillMaxSize(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                    ) {
                        Text(error.orEmpty(), style = cssText(15, 20f), color = colors.muted, textAlign = TextAlign.Center)
                        if (error != "GIFs are not available.") {
                            TextButton(onClick = { retry++ }) {
                                Text("Try again", style = cssText(15, 20f, FontWeight.SemiBold), color = colors.blue)
                            }
                        }
                    }
                    items.isEmpty() && (loading || more != null) -> CircularProgressIndicator(
                        Modifier.align(Alignment.Center).size(28.dp),
                        color = colors.blue,
                        strokeWidth = 3.dp,
                    )
                    items.isEmpty() -> Text(
                        "No GIFs found.",
                        modifier = Modifier.align(Alignment.Center),
                        style = cssText(15, 20f),
                        color = colors.muted,
                    )
                    else -> LazyVerticalGrid(
                        columns = GridCells.Fixed(2),
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(bottom = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        items(items, key = { it.id }) { gif ->
                            AsyncImage(
                                model = gif.previewUrl,
                                contentDescription = gif.title.ifBlank { "GIF" },
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .aspectRatio(1.25f)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(colors.hover)
                                    .clickable(role = Role.Button) { onPick(gif) },
                            )
                        }
                        // Reaching the end of what is loaded asks for the next page.
                        if (more != null) {
                            item(span = { GridItemSpan(maxLineSpan) }) {
                                LaunchedEffect(more) { fetch(more) }
                                Box(Modifier.fillMaxWidth().padding(12.dp), contentAlignment = Alignment.Center) {
                                    CircularProgressIndicator(Modifier.size(22.dp), color = colors.blue, strokeWidth = 2.dp)
                                }
                            }
                        }
                    }
                }
            }
            Text(
                "Powered by GIPHY",
                modifier = Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 8.dp),
                style = cssText(12, 16f),
                color = colors.muted,
                textAlign = TextAlign.Center,
            )
        }
    }
}

@Composable
private fun SearchBox(query: String, onChange: (String) -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .height(44.dp)
            .clip(RoundedCornerShape(22.dp))
            .background(colors.hover)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Filled.Search, null, tint = colors.muted, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(8.dp))
        Box(Modifier.weight(1f)) {
            if (query.isEmpty()) Text("Search GIPHY", style = cssText(15, 20f), color = colors.muted)
            BasicTextField(
                value = query,
                onValueChange = onChange,
                singleLine = true,
                textStyle = cssText(15, 20f).copy(color = colors.ink),
                cursorBrush = SolidColor(colors.blue),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                modifier = Modifier.fillMaxWidth(),
            )
        }
        if (query.isNotEmpty()) {
            Icon(
                Icons.Filled.Close,
                "Clear search",
                tint = colors.muted,
                modifier = Modifier.size(18.dp).clickable(role = Role.Button) { onChange("") },
            )
        }
    }
}
