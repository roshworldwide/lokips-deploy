package com.lokips.android.ui.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.data.model.User
import com.lokips.android.data.model.UserType
import com.lokips.android.store.AuthPhase
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.ToastHost
import com.lokips.android.ui.feature.auth.AuthFlow
import com.lokips.android.ui.feature.auth.EmailVerificationScreen
import com.lokips.android.ui.feature.auth.OnboardingScreen
import com.lokips.android.ui.feature.auth.PhoneVerifyScreen
import com.lokips.android.ui.feature.companies.CompanyWizardMode
import com.lokips.android.ui.feature.companies.CreateCompanyScreen
import com.lokips.android.ui.theme.LokipsTheme

@Composable
fun LokipsApp() {
    val rootViewModel: RootViewModel = hiltViewModel()
    val phase by rootViewModel.phase.collectAsStateWithLifecycle()

    var companyWizardActive by remember { mutableStateOf(false) }

    CompositionLocalProvider(LocalToastController provides rootViewModel.toastController) {
        Box(Modifier.fillMaxSize().background(LokipsTheme.colors.background)) {
            val current = phase
            val holdAuthFlow = current is AuthPhase.SignedOut ||
                (companyWizardActive && current !is AuthPhase.Bootstrapping)
            when {
                current is AuthPhase.Bootstrapping -> SplashScreen()
                holdAuthFlow -> AuthFlow(onCompanyWizardActive = { companyWizardActive = it })
                current is AuthPhase.PendingEmailVerification -> EmailVerificationScreen(
                    pendingEmail = current.email,
                    viewModel = hiltViewModel(key = "email-verify-pending-${current.email}"),
                )
                current is AuthPhase.SignedIn -> CompositionLocalProvider(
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
        !user.emailVerified -> EmailVerificationScreen(viewModel = hiltViewModel(key = "email-verify-${user.id}"))
        else -> CompanyRegistrationGate(user = user, onSignOut = onSignOut) {
            if (!user.isOnboarded) {
                OnboardingScreen(viewModel = hiltViewModel(key = "onboarding-${user.id}"))
            } else {
                val unread by rootViewModel.unreadNotifications.collectAsStateWithLifecycle()
                MainScaffold(user = user, unreadNotifications = unread, onSignOut = onSignOut)
            }
        }
    }
}

@Composable
private fun CompanyRegistrationGate(
    user: User,
    onSignOut: () -> Unit,
    content: @Composable () -> Unit,
) {
    if (user.type != UserType.COMPANY) {
        content()
        return
    }
    val vm: CompanyGateViewModel = hiltViewModel(key = "company-gate-${user.id}")
    val state by vm.state.collectAsStateWithLifecycle()
    when (state) {
        CompanyGateState.CHECKING -> SplashScreen()
        CompanyGateState.NEEDS_COMPANY -> CreateCompanyScreen(
            onBack = onSignOut,
            onCreated = { vm.onCompanyCreated() },
            mode = CompanyWizardMode.COMPLETE_REGISTRATION,
            vm = hiltViewModel(key = "company-wizard-${user.id}"),
        )
        CompanyGateState.READY -> content()
    }
}
