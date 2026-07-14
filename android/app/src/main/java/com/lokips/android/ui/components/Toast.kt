package com.lokips.android.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import javax.inject.Inject
import javax.inject.Singleton

/**
 * App-wide transient toast — the Android parallel of iOS `ToastCenter.shared`.
 * Injected as a Hilt singleton and also exposed via [LocalToastController] so any
 * composable can `LocalToastController.current.show(...)`.
 */
@Singleton
class ToastController @Inject constructor() {

    data class Toast(
        val id: Long,
        val message: String,
        val icon: ImageVector? = null,
        val tint: Color? = null,
    )

    private val _current = MutableStateFlow<Toast?>(null)
    val current: StateFlow<Toast?> = _current.asStateFlow()
    private var counter = 0L

    fun show(message: String, icon: ImageVector? = null, tint: Color? = null) {
        counter += 1
        _current.value = Toast(counter, message, icon, tint)
    }

    fun dismiss(id: Long) {
        if (_current.value?.id == id) _current.value = null
    }
}

val LocalToastController = staticCompositionLocalOf<ToastController> {
    error("ToastController not provided via LocalToastController")
}

/** Renders the active toast at the top of the screen. Place once at the app root. */
@Composable
fun ToastHost(controller: ToastController, modifier: Modifier = Modifier) {
    val toast by controller.current.collectAsStateWithLifecycle()
    val colors = LokipsTheme.colors

    // Retain the last toast so it stays drawn through the exit animation.
    var last by remember { mutableStateOf<ToastController.Toast?>(null) }
    toast?.let { last = it }
    toast?.let { t -> LaunchedEffect(t.id) { delay(2000); controller.dismiss(t.id) } }

    Box(
        modifier = modifier.fillMaxWidth().padding(top = 8.dp),
        contentAlignment = Alignment.TopCenter,
    ) {
        AnimatedVisibility(
            visible = toast != null,
            enter = fadeIn() + slideInVertically { -it },
            exit = fadeOut() + slideOutVertically { -it },
        ) {
            last?.let { shown ->
                Row(
                    modifier = Modifier
                        .clip(LokipsShapes.pill)
                        .background(colors.surface)
                        .border(0.5.dp, colors.border, LokipsShapes.pill)
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    shown.icon?.let {
                        Icon(it, contentDescription = null, tint = shown.tint ?: colors.ink, modifier = Modifier.size(18.dp))
                    }
                    Text(shown.message, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
                }
            }
        }
    }
}
