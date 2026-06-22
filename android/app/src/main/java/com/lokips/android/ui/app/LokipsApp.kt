package com.lokips.android.ui.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.data.model.User
import com.lokips.android.store.AuthPhase
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.ToastHost
import com.lokips.android.ui.theme.LokipsTheme

/**
 * Root composable + auth gate — the Android parallel of iOS `RootView`.
 *   Bootstrapping → SplashScreen
 *   SignedOut     → AuthLanding (stub in Phase 0)
 *   SignedIn      → emailVerified? → onboarded? → mustVerifyPhone? → MainScaffold
 */
@Composable
fun LokipsApp() {
    val rootViewModel: RootViewModel = hiltViewModel()
    val phase by rootViewModel.phase.collectAsStateWithLifecycle()

    CompositionLocalProvider(LocalToastController provides rootViewModel.toastController) {
        Box(Modifier.fillMaxSize().background(LokipsTheme.colors.background)) {
            when (val current = phase) {
                AuthPhase.Bootstrapping -> SplashScreen()
                AuthPhase.SignedOut -> AuthLandingStub()
                is AuthPhase.SignedIn -> SignedInRoot(current.user, onSignOut = rootViewModel::signOut)
            }
            ToastHost(rootViewModel.toastController, Modifier.align(Alignment.TopCenter))
        }
    }
}

@Composable
private fun SignedInRoot(user: User, onSignOut: () -> Unit) {
    when {
        !user.emailVerified -> EmailVerificationStub()
        !user.isOnboarded -> OnboardingStub()
        user.mustVerifyPhone -> PhoneVerifyStub()
        else -> MainScaffold(
            userName = user.name,
            userHandle = user.username,
            userAvatar = user.avatar,
            onSignOut = onSignOut,
        )
    }
}
