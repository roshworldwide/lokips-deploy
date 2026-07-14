package com.lokips.android.ui.feature.auth

import androidx.compose.runtime.Composable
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
 * successful sign-in / sign-up / company sign-up the [SessionManager] phase flips
 * to `SignedIn` and the parent gate swaps this whole composable out — so there is
 * nothing to navigate to here on success. Company account signup goes through the
 * same [CreateCompanyScreen] wizard the app uses post-login (it calls
 * `signUp(type = COMPANY)`), so a new company can register straight from Auth.
 */
@Composable
fun AuthFlow() {
    val navController = rememberNavController()

    NavHost(navController = navController, startDestination = LandingRoute) {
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
            ForgotPasswordScreen(onClose = { navController.popBackStack() })
        }
        composable<CreateCompanyRoute> {
            // On success the wizard's signUp() flips the phase to SignedIn and the
            // root gate swaps AuthFlow out, so onCreated just needs to pop safely.
            CreateCompanyScreen(
                onBack = { navController.popBackStack() },
                onCreated = { navController.popBackStack() },
            )
        }
    }
}
