package com.lokips.android

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.lokips.android.core.push.DeepLinkBus
import com.lokips.android.core.push.NotificationPublisher
import com.lokips.android.ui.app.LokipsApp
import com.lokips.android.ui.theme.LokipsTheme
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject

@AndroidEntryPoint
class MainActivity : ComponentActivity() {

    @Inject lateinit var deepLinkBus: DeepLinkBus

    override fun onCreate(savedInstanceState: Bundle?) {
        // Android 12 SplashScreen API (+ compat). The in-app SplashScreen renders
        // during the Bootstrapping auth phase that follows.
        installSplashScreen()
        super.onCreate(savedInstanceState)
        routePushIntent(intent)
        enableEdgeToEdge()
        setContent {
            LokipsTheme {
                LokipsApp()
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        routePushIntent(intent)
    }

    /** A notification tap re-launches here with the payload as extras → [DeepLinkBus]
     *  (MainScaffold observes the bus and navigates). */
    private fun routePushIntent(intent: Intent?) {
        NotificationPublisher.payloadFromIntent(intent)?.let(deepLinkBus::submit)
    }
}
