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
import com.lokips.android.ui.feature.auth.AuthFlow
import com.lokips.android.ui.feature.auth.EmailVerificationScreen
import com.lokips.android.ui.feature.auth.OnboardingScreen
import com.lokips.android.ui.feature.auth.PhoneVerifyScreen
import com.lokips.android.ui.theme.LokipsTheme

/**
 * Root composable + auth gate — the Android parallel of iOS `RootView`.
 *   Bootstrapping → SplashScreen
 *   SignedOut     → AuthFlow (landing → login/signup/forgot)
 *   SignedIn      → emailVerified? → onboarded? → mustVerifyPhone? → MainScaffold
 *
 * When signed in, the feed's SSOT store + current user + block store are provided
 * as CompositionLocals (the Android parallel of iOS `@Environment`).
 */
@Composable
fun LokipsApp() {
    val rootViewModel: RootViewModel = hiltViewModel()
    val phase by rootViewModel.phase.collectAsStateWithLifecycle()

    CompositionLocalProvider(LocalToastController provides rootViewModel.toastController) {
        Box(Modifier.fillMaxSize().background(LokipsTheme.colors.background)) {
            when (val current = phase) {
                AuthPhase.Bootstrapping -> SplashScreen()
                AuthPhase.SignedOut -> AuthFlow()
                is AuthPhase.SignedIn -> CompositionLocalProvider(
                    LocalFeedStore provides rootViewModel.feedStore,
                    LocalCurrentUser provides current.user,
                    LocalAccountBlockStore provides rootViewModel.accountBlockStore,
                ) {
                    SignedInRoot(current.user, rootViewModel, onSignOut = rootViewModel::signOut)
                }
            }
            ToastHost(rootViewModel.toastController, Modifier.align(Alignment.TopCenter))
        }
    }
}

@Composable
private fun SignedInRoot(user: User, rootViewModel: RootViewModel, onSignOut: () -> Unit) {
    when {
        !user.emailVerified -> EmailVerificationScreen()
        !user.isOnboarded -> OnboardingScreen()
        user.mustVerifyPhone -> PhoneVerifyScreen()
        else -> {
            val unread by rootViewModel.unreadNotifications.collectAsStateWithLifecycle()
            MainScaffold(user = user, unreadNotifications = unread, onSignOut = onSignOut)
        }
    }
}
