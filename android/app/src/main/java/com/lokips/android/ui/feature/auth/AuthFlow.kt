package com.lokips.android.ui.feature.auth

import androidx.compose.runtime.Composable
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import kotlinx.serialization.Serializable

// Signed-out flow destinations — local, type-safe routes (kotlinx.serialization).
@Serializable private data object LandingRoute
@Serializable private data object LoginRoute
@Serializable private data object SignupRoute
@Serializable private data object ForgotPasswordRoute

/**
 * The signed-out auth flow — a self-contained nested NavHost the root gate shows
 * for `AuthPhase.SignedOut`, mirroring how iOS `AuthLandingView` presents Login /
 * Signup / ForgotPassword as sheets:
 *
 *   landing → login → forgot-password
 *           → signup
 *
 * Login and Signup "close" by popping back to the landing. On successful sign-in /
 * sign-up the [SessionManager] phase flips to `SignedIn` and the parent gate swaps
 * this whole composable out — so there is nothing to navigate to here on success.
 *
 * [onCreateCompany] is surfaced for the landing's "Company" pill (the company
 * wizard is wired by the parent; defaults to a no-op).
 */
@Composable
fun AuthFlow(
    onCreateCompany: () -> Unit = {},
) {
    val navController = rememberNavController()

    NavHost(navController = navController, startDestination = LandingRoute) {
        composable<LandingRoute> {
            AuthLandingScreen(
                onCreateAccount = { navController.navigate(SignupRoute) },
                onSignIn = { navController.navigate(LoginRoute) },
                onCreateCompany = onCreateCompany,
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
    }
}
