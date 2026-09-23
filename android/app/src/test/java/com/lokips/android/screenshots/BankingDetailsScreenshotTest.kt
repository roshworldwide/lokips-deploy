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
import com.lokips.android.ui.feature.payouts.BankingDetailsContent
import com.lokips.android.ui.feature.payouts.BankingDetailsViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Headless render of the banking-details form (verified state, filled fields)
 * for side-by-side review against the web `RevenueAnalytics` `BankingSection`.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class BankingDetailsScreenshotTest {

    private val ui = BankingDetailsViewModel.UiState(
        existing = BankingDetails(
            holderName = "Ananya Sharma",
            accountNumber = "",
            accountLast4 = "4821",
            ifsc = "HDFC0001234",
            bankName = "HDFC Bank",
            pan = "ABCDE1234F",
            upiId = "ananya@upi",
            verified = true,
        ),
        holderName = "Ananya Sharma",
        accountNumber = "",
        confirmAccountNumber = "",
        ifsc = "HDFC0001234",
        bankName = "HDFC Bank",
        branchName = "Koramangala Branch",
        pan = "ABCDE1234F",
        upiId = "ananya@upi",
        isLoading = false,
        isSaving = false,
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                BankingDetailsContent(
                    ui = ui,
                    onBack = {},
                    onSave = {},
                    onHolderName = {},
                    onAccountNumber = {},
                    onConfirmAccountNumber = {},
                    onIfsc = {},
                    onBankName = {},
                    onBranchName = {},
                    onPan = {},
                    onUpiId = {},
                )
            }
        }
    }

    @Test
    fun banking_details_light() = captureRoboImage("screenshots/phase7/banking_details_light.png") { Frame(false) }

    @Test
    fun banking_details_dark() = captureRoboImage("screenshots/phase7/banking_details_dark.png") { Frame(true) }
}
