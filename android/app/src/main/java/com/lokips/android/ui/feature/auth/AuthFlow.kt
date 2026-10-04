package com.lokips.android.ui.feature.auth

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.lokips.android.ui.feature.companies.CreateCompanyScreen
import kotlinx.serialization.Serializable

// Signed-out flow destinations — local, type-safe routes (kotlinx.serialization).
@Serializable private data object LandingRoute
@Serializable private data object LoginRoute
@Serializable private data object SignupRoute
@Serializable private data object ForgotPasswordRoute
@Serializable private data object CreateCompanyRoute

/**
 * The signed-out auth flow — a self-contained nested NavHost the root gate shows
 * for `AuthPhase.SignedOut`, mirroring how iOS `AuthLandingView` presents Login /
 * Signup / ForgotPassword as sheets:
 *
 *   landing → login → forgot-password
 *           → signup
 *           → create-company   (the landing's "Company" pill)
 *
 * Login/Signup/CreateCompany "close" by popping back to the landing. On a
 * successful sign-in the [SessionManager] phase flips to `SignedIn`, and on a
 * successful sign-up to `PendingEmailVerification` (the account is only created
 * once the emailed code is confirmed) — either way the parent gate swaps this
 * whole composable out, so there is nothing to navigate to here on success. Company account signup goes through the
 * same [CreateCompanyScreen] wizard the app uses post-login (it calls
 * `signUp(type = COMPANY)`), so a new company can register straight from Auth.
 */
@Composable
fun AuthFlow(
    onCompanyWizardActive: (Boolean) -> Unit = {},
) {
    val navController = rememberNavController()
    // Back from a pending signup's code screen lands here signed out: reopen
    // the wizard, which restores the draft one step back (SignupDraft).
    LaunchedEffect(Unit) { if (SignupDraft.resumeStep != null) navController.navigate(SignupRoute) }

    NavHost(
        navController = navController,
        startDestination = LandingRoute,
        // MainActivity calls enableEdgeToEdge(), so the manifest's adjustResize does
        // NOT inset Compose content — without this the landing's top-right "Company"
        // pill (and every other signed-out screen's first row) renders UNDER the
        // status-bar icons. Mirrors the same inset on MainScaffold's NavHost.
        modifier = Modifier.fillMaxSize().statusBarsPadding(),
    ) {
        composable<LandingRoute> {
            AuthLandingScreen(
                onCreateAccount = { navController.navigate(SignupRoute) },
                onSignIn = { navController.navigate(LoginRoute) },
                onCreateCompany = { navController.navigate(CreateCompanyRoute) },
            )
        }
        composable<LoginRoute> {
            LoginScreen(
                onClose = { navController.popBackStack() },
                onForgotPassword = { navController.navigate(ForgotPasswordRoute) },
                onSignUp = {
                    // iOS dismisses Login then opens Signup from the landing.
                    navController.popBackStack()
                    navController.navigate(SignupRoute)
                },
            )
        }
        composable<SignupRoute> {
            SignupScreen(onClose = { navController.popBackStack() })
        }
        composable<ForgotPasswordRoute> {
            // Signed out already, so finishing and backing out land in the same
            // place — Login, where the new password is about to be used.
            ForgotPasswordScreen(
                mode = ResetMode.FORGOT,
                onClose = { navController.popBackStack() },
            )
        }
        composable<CreateCompanyRoute> {
            // The wizard OWNS the whole signup → OTP → company-create sequence:
            // while it is on screen the root gate must NOT swap AuthFlow out when
            // the phase flips to PendingEmailVerification (signup sent) or
            // SignedIn (code confirmed) — doing so tore the wizard down mid-flow,
            // showed a SECOND standalone OTP screen and cancelled the company-
            // profile creation. Popping (success or back) releases the hold and
            // lets the gate route on the phase as usual.
            DisposableEffect(Unit) {
                onCompanyWizardActive(true)
                onDispose { onCompanyWizardActive(false) }
            }
            CreateCompanyScreen(
                onBack = { navController.popBackStack() },
                onCreated = { navController.popBackStack() },
            )
        }
    }
}
