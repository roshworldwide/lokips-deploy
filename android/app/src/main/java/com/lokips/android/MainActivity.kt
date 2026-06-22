package com.lokips.android

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.lokips.android.ui.app.LokipsApp
import com.lokips.android.ui.theme.LokipsTheme
import dagger.hilt.android.AndroidEntryPoint

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        // Android 12 SplashScreen API (+ compat). The in-app SplashScreen renders
        // during the Bootstrapping auth phase that follows.
        installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            LokipsTheme {
                LokipsApp()
            }
        }
    }
}
