package com.lokips.android.ui.app

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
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
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Generic Phase-0 placeholder. Every real feature screen replaces one of these
 * in its scheduled phase; until then the nav shell routes here so the whole app
 * compiles and the drawer is navigable.
 */
@Composable
fun StubScreen(title: String, phase: String, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    Column(
        modifier = modifier
            .fillMaxSize()
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text(title, style = LokipsType.sans(22, FontWeight.Bold), color = colors.ink, textAlign = TextAlign.Center)
        Text("Coming in $phase", style = LokipsType.sans(15), color = colors.muted, textAlign = TextAlign.Center)
    }
}

/** Bootstrapping splash — port of iOS `SplashView` (the in-app one shown while the session resolves). */
@Composable
fun SplashScreen(modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    Column(
        modifier = modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Image(
            painter = painterResource(R.drawable.lokips_logo),
            contentDescription = null,
            contentScale = ContentScale.Fit,
            modifier = Modifier.size(96.dp).clip(RoundedCornerShape(22.dp)),
        )
        Text("Lokips", style = LokipsType.sans(28, FontWeight.Bold), color = colors.ink, modifier = Modifier.padding(top = 20.dp))
        CircularProgressIndicator(color = colors.blue, modifier = Modifier.padding(top = 16.dp).size(28.dp))
    }
}

// Auth-gate placeholders (real screens land in Phase 1).
@Composable fun AuthLandingStub() = StubScreen("Welcome to Lokips", "Auth — Phase 1")
@Composable fun EmailVerificationStub() = StubScreen("Verify your email", "Auth — Phase 1")
@Composable fun OnboardingStub() = StubScreen("Pick your interests", "Auth — Phase 1")
@Composable fun PhoneVerifyStub() = StubScreen("Verify your phone", "Auth — Phase 1")
