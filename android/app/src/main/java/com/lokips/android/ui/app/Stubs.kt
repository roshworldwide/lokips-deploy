package com.lokips.android.ui.app

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.lokips.android.R
import com.lokips.android.ui.components.DrawerAvatar
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Generic Phase-0/1 placeholder body. Real feature screens replace these in their
 * scheduled phase; until then the drawer/nav routes here so the app compiles.
 */
@Composable
fun StubScreen(title: String, phase: String, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    Column(
        modifier = modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text(title, style = LokipsType.sans(22, FontWeight.Bold), color = colors.ink, textAlign = TextAlign.Center)
        Text("Coming in $phase", style = LokipsType.sans(15), color = colors.muted, textAlign = TextAlign.Center)
    }
}

/** Drawer-reached stub: top bar with a hamburger. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SectionStub(title: String, phase: String, onOpenDrawer: () -> Unit) {
    StubScaffold(title, phase) {
        IconButton(onClick = onOpenDrawer) { DrawerAvatar(size = 26.dp) }
    }
}

/** Pushed stub: top bar with a back arrow. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PushedStub(title: String, phase: String, onBack: () -> Unit) {
    StubScaffold(title, phase) {
        IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = LokipsTheme.colors.ink) }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun StubScaffold(title: String, phase: String, navigationIcon: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxSize()) {
        TopAppBar(
            title = { Text(title, style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = navigationIcon,
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)
        StubScreen(title, phase)
    }
}

/** Bootstrapping splash — port of iOS `SplashView`. */
@Composable
fun SplashScreen(modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    Column(
        modifier = modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        // Client (2026-07-27): the full logo must sit INSIDE a circle, 40%
        // smaller than before. Same treatment as the web SplashScreen: a 90.dp
        // white circle with a hairline border, the mark Fit at 60% of it
        // (54.dp = old 90.dp − 40%) so nothing is cropped by the circle.
        Box(
            modifier = Modifier
                .size(90.dp)
                .clip(CircleShape)
                .background(colors.surface)
                .border(1.dp, colors.border, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Image(
                painter = painterResource(R.drawable.lokips_logo),
                contentDescription = null,
                contentScale = ContentScale.Fit,
                modifier = Modifier.size(54.dp),
            )
        }
        Text("Lokips", style = LokipsType.sans(28, FontWeight.Bold), color = colors.ink, modifier = Modifier.padding(top = 20.dp))
        CircularProgressIndicator(color = colors.blue, modifier = Modifier.padding(top = 16.dp).size(28.dp))
    }
}

/** Shown whenever the backend reports MAINTENANCE_MODE (see AuthEventBus.maintenance). */
@Composable
fun MaintenanceScreen(modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    Column(
        modifier = modifier.fillMaxSize().background(colors.background).padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text("We'll be right back", style = LokipsType.sans(22, FontWeight.SemiBold), color = colors.ink, textAlign = TextAlign.Center)
        Text(
            "Lokips is temporarily down for maintenance. Please check back shortly.",
            style = LokipsType.sans(15, FontWeight.Normal),
            color = colors.muted,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(top = 8.dp),
        )
    }
}
