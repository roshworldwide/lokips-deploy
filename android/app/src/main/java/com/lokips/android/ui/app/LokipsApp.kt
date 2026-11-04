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
import com.lokips.android.core.update.AppUpdateEffect
import com.lokips.android.data.model.User
import com.lokips.android.data.model.UserType
import com.lokips.android.store.AuthPhase
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.ToastHost
import com.lokips.android.ui.feature.accountlifecycle.ReactivationGateScreen
import com.lokips.android.ui.feature.auth.AuthFlow
import com.lokips.android.ui.feature.auth.EmailVerificationScreen
import com.lokips.android.ui.feature.auth.OnboardingScreen
import com.lokips.android.ui.feature.auth.PhoneVerifyScreen
import com.lokips.android.ui.feature.companies.CompanyWizardMode
import com.lokips.android.ui.feature.companies.CreateCompanyScreen
import com.lokips.android.ui.theme.LokipsTheme

/**
 * Root composable + auth gate — the Android parallel of iOS `RootView`.
 *   Bootstrapping            → SplashScreen
 *   SignedOut                → AuthFlow (landing → login/signup/forgot)
 *   PendingEmailVerification → EmailVerificationScreen (no account exists yet)
 *   SignedIn                 → emailVerified? → onboarded? → mustVerifyPhone? → MainScaffold
 *
 * When signed in, the feed's SSOT store + current user + block store are provided
 * as CompositionLocals (the Android parallel of iOS `@Environment`).
 */
@Composable
fun LokipsApp() {
    val rootViewModel: RootViewModel = hiltViewModel()
    val phase by rootViewModel.phase.collectAsStateWithLifecycle()
    val isMaintenance by rootViewModel.isMaintenance.collectAsStateWithLifecycle()

    // True while AuthFlow's create-company wizard is on screen. The wizard owns
    // its own signup → OTP → company-create sequence, and the phase flips to
    // PendingEmailVerification and then SignedIn MID-wizard — without this hold
    // the gate below swapped AuthFlow out at each flip, tearing the wizard down:
    // the user got a second, standalone OTP screen and the company-profile
    // creation coroutine was cancelled (details lost). The wizard clears the
    // hold when it leaves AuthFlow's back stack (success or back).
    var companyWizardActive by remember { mutableStateOf(false) }

    CompositionLocalProvider(LocalToastController provides rootViewModel.toastController) {
        Box(Modifier.fillMaxSize().background(LokipsTheme.colors.background)) {
            val current = phase
            val holdAuthFlow = current is AuthPhase.SignedOut ||
                (companyWizardActive && current !is AuthPhase.Bootstrapping)
            when {
                isMaintenance -> MaintenanceScreen()
                current is AuthPhase.Bootstrapping -> SplashScreen()
                holdAuthFlow -> AuthFlow(onCompanyWizardActive = { companyWizardActive = it })
                // Signed up but not verified yet: the account doesn't exist server-
                // side, so there is no user to gate on — route on the pending email.
                // Keyed by that email so a second pending signup gets fresh VM state.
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
            // "Update Lokips" whenever the app is opened and Play has a newer
            // version. Here rather than in the gate above because it is a dialog
            // over whatever screen is up, and it must run whatever the auth phase.
            AppUpdateEffect()
        }
    }
}

@Composable
private fun SignedInRoot(user: User, rootViewModel: RootViewModel, onSignOut: () -> Unit) {
    when {
        // Key the post-signup VMs by account id so a second account (added while the
        // first is signed in) gets FRESH state. Without the key these resolve to the
        // Activity ViewModelStore and the same instance is reused across accounts —
        // leaking A's OTP into B's verify field (B5) and A's follow picks into B's
        // onboarding (B6).
        !user.emailVerified -> EmailVerificationScreen(viewModel = hiltViewModel(key = "email-verify-${user.id}"))
        // Signing back into a deactivated/pending_deletion account doesn't restore
        // it on its own — the user must explicitly choose to reactivate (or sign
        // back out and leave it as-is). Keyed by id so a second account signed
        // into mid-gate gets fresh VM state, same reasoning as the gates below.
        user.isDeactivatedOrPendingDeletion -> ReactivationGateScreen(
            user = user,
            onSignOut = onSignOut,
            vm = hiltViewModel(key = "reactivation-${user.id}"),
        )
        // Phone verification temporarily disabled — users go straight to the app.
        // (Still available voluntarily from Settings.) Re-enable by restoring:
        // user.mustVerifyPhone -> PhoneVerifyScreen()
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

/**
 * Third signed-in gate: a COMPANY account whose company profile was never saved
 * goes back into the wizard's remaining steps, pre-filled from the persisted draft.
 *
 * Why here (client 2026-08-11): the emailed code is what registers a company
 * account, and the company profile is created by a separate call straight after —
 * kill the app in between and the account exists with no company. Before this gate
 * that user landed in the normal app with no way back to the remaining steps.
 * It sits ahead of the onboarding gate because finishing the registration is the
 * more urgent of the two, and it is a pass-through for individual accounts.
 *
 * Independent of the `companyWizardActive` hold above: while the signup wizard is
 * on screen the root still shows [AuthFlow], so this gate isn't composed at all
 * until the wizard leaves the back stack.
 */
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
        // Back out = sign out: the account IS registered, so there is nothing to
        // discard and nowhere else to go until the company profile exists.
        CompanyGateState.NEEDS_COMPANY -> CreateCompanyScreen(
            onBack = onSignOut,
            onCreated = { vm.onCompanyCreated() },
            mode = CompanyWizardMode.COMPLETE_REGISTRATION,
            vm = hiltViewModel(key = "company-wizard-${user.id}"),
        )
        CompanyGateState.READY -> content()
    }
}
