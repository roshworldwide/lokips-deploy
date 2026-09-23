package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.BankingDetails
import com.lokips.android.data.model.Payout
import com.lokips.android.ui.feature.payouts.PayoutsContent
import com.lokips.android.ui.feature.payouts.PayoutsViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Headless render of the payout history + withdrawal screen for side-by-side
 * review against the web `RevenueAnalytics` payout surface. Renders the
 * populated state: verified banking, an available withdrawal, and a mix of
 * completed/processing/rejected payout rows.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class PayoutsScreenshotTest {

    private val now = 1_750_000_000_000L
    private val day = 24L * 60 * 60 * 1000

    private val ui = PayoutsViewModel.UiState(
        payouts = listOf(
            Payout(
                id = "p1",
                amount = 48_500,
                status = Payout.PayoutStatus.PROCESSING,
                requestedAt = now - 2 * day,
                bankName = "HDFC Bank",
                accountLast4 = "4821",
            ),
            Payout(
                id = "p2",
                amount = 62_300,
                status = Payout.PayoutStatus.COMPLETED,
                requestedAt = now - 34 * day,
                completedAt = now - 31 * day,
                bankName = "HDFC Bank",
                accountLast4 = "4821",
            ),
            Payout(
                id = "p3",
                amount = 15_000,
                status = Payout.PayoutStatus.REJECTED,
                requestedAt = now - 70 * day,
                bankName = "HDFC Bank",
                accountLast4 = "4821",
            ),
        ),
        banking = BankingDetails(
            holderName = "Ananya Sharma",
            accountNumber = "",
            accountLast4 = "4821",
            ifsc = "HDFC0001234",
            bankName = "HDFC Bank",
            pan = "ABCDE1234F",
            upiId = "ananya@upi",
            verified = true,
        ),
        estimated = 53_842.0,
        daysRemaining = 0,
        canWithdraw = true,
        isLoading = false,
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                PayoutsContent(
                    ui = ui,
                    onBack = {},
                    onOpenBanking = {},
                    onWithdrawConfirm = {},
                )
            }
        }
    }

    @Test
    fun payouts_light() = captureRoboImage("screenshots/phase7/payouts_light.png") { Frame(false) }

    @Test
    fun payouts_dark() = captureRoboImage("screenshots/phase7/payouts_dark.png") { Frame(true) }
}
