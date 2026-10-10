package com.lokips.android

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.LaunchedEffect
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.lokips.android.core.navigation.LokipsDeepLinks
import com.lokips.android.core.payments.RazorpayCheckout
import com.lokips.android.core.push.DeepLinkBus
import com.lokips.android.core.push.NotificationPublisher
import com.lokips.android.ui.app.LokipsApp
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.ThemeMode
import com.razorpay.Checkout
import com.razorpay.PaymentData
import com.razorpay.PaymentResultWithDataListener
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject

/**
 * The single Activity. It is also the Razorpay checkout host: the SDK delivers
 * its result to the Activity that implements [PaymentResultWithDataListener],
 * so the callbacks are forwarded to [RazorpayCheckout], which is what the
 * suspend payment path actually awaits.
 */
@AndroidEntryPoint
class MainActivity : ComponentActivity(), PaymentResultWithDataListener {

    @Inject lateinit var deepLinkBus: DeepLinkBus
    @Inject lateinit var razorpayCheckout: RazorpayCheckout

    override fun onCreate(savedInstanceState: Bundle?) {
        // Android 12 SplashScreen API (+ compat). The in-app SplashScreen renders
        // during the Bootstrapping auth phase that follows.
        installSplashScreen()
        super.onCreate(savedInstanceState)
        routeIntent(intent)
        razorpayCheckout.attach(this)
        // Warms the SDK's assets so the first sheet doesn't open on a spinner.
        // Harmless (and a no-op network-wise) when no purchase is ever made.
        runCatching { Checkout.preload(applicationContext) }
        ThemeMode.load(this)
        enableEdgeToEdge()
        setContent {
            // The drawer's light/dark toggle wins; never toggled = follow the system.
            val dark = ThemeMode.dark ?: isSystemInDarkTheme()
            // Status-bar icons follow the app's theme, not only the system's —
            // otherwise a light app on a dark phone gets white icons on white.
            LaunchedEffect(dark) {
                enableEdgeToEdge(
                    statusBarStyle = if (dark) SystemBarStyle.dark(Color.TRANSPARENT)
                    else SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
                )
            }
            LokipsTheme(darkTheme = dark) {
                LokipsApp()
            }
        }
    }

    /** Re-claim the host after a configuration change recreates the Activity. */
    override fun onResume() {
        super.onResume()
        razorpayCheckout.attach(this)
    }

    override fun onDestroy() {
        razorpayCheckout.detach(this)
        super.onDestroy()
    }

    // MARK: - Razorpay result callbacks

    override fun onPaymentSuccess(razorpayPaymentId: String?, paymentData: PaymentData?) {
        razorpayCheckout.onPaymentSuccess(razorpayPaymentId, paymentData)
    }

    override fun onPaymentError(code: Int, description: String?, paymentData: PaymentData?) {
        razorpayCheckout.onPaymentError(code, description, paymentData)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        routeIntent(intent)
    }

    /**
     * Two ways in, one bus. A notification tap re-launches here with the payload
     * as extras; an App Link (a tapped lokips.com URL) arrives as ACTION_VIEW
     * data. Both hand off to [DeepLinkBus], which MainScaffold observes once the
     * nav graph exists — navigating straight from here would race the NavHost.
     *
     * Both are read on every intent: `launchMode="singleTop"` means a link tapped
     * while the app is already open lands in onNewIntent, not a fresh onCreate.
     */
    private fun routeIntent(intent: Intent?) {
        NotificationPublisher.payloadFromIntent(intent)?.let(deepLinkBus::submit)
        if (intent?.action == Intent.ACTION_VIEW) {
            LokipsDeepLinks.parse(intent.data)?.let(deepLinkBus::submit)
        }
    }
}
