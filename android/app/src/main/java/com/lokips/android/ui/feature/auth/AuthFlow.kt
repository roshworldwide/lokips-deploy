package com.lokips.android.ui.feature.auth

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.Modifier
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.lokips.android.ui.feature.companies.CreateCompanyScreen
import kotlinx.serialization.Serializable

@Serializable private data object LandingRoute
@Serializable private data object LoginRoute
@Serializable private data object SignupRoute
@Serializable private data object ForgotPasswordRoute
@Serializable private data object CreateCompanyRoute

@Composable
fun AuthFlow(
    onCompanyWizardActive: (Boolean) -> Unit = {},
) {
    val navController = rememberNavController()

    NavHost(
        navController = navController,
        startDestination = LandingRoute,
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
