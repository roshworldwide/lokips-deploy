package com.lokips.android.ui.feature.auth

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.lokips.android.ui.components.LokipsPillButton
import com.lokips.android.ui.components.PillKind
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.core.common.LegalLinks
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Unauthenticated welcome — port of iOS `AuthLandingView`. Company pill top-right,
 * brand logo + "It Starts Here / Join Now.", Google/Apple social buttons (which
 * surface a "coming soon" message), an "or" divider, Create account (filled),
 * terms text, "Already have an account?" and a grey-border / blue-text Sign in,
 * then a footer. Social/Company auth aren't built yet, so they show a message —
 * matching the iOS alert behaviour.
 */
@Composable
fun AuthLandingScreen(
    onCreateAccount: () -> Unit,
    onSignIn: () -> Unit,
    onCreateCompany: () -> Unit = {},
) {
    val colors = LokipsTheme.colors
    var socialProvider by remember { mutableStateOf<String?>(null) }

    AuthLandingContent(
        onCreateAccount = onCreateAccount,
        onSignIn = onSignIn,
        onCreateCompany = onCreateCompany,
        onSocial = { socialProvider = it },
    )

    socialProvider?.let { provider ->
        AlertDialog(
            onDismissRequest = { socialProvider = null },
            title = { Text("$provider Sign-In", style = LokipsType.sans(17, FontWeight.Bold), color = colors.ink) },
            text = {
                Text(
                    "$provider authentication will be available soon. For now, please create an account using email and password.",
                    style = LokipsType.sans(15),
                    color = colors.muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    socialProvider = null
                    onCreateAccount()
                }) { Text("Create account", color = colors.blue) }
            },
            dismissButton = {
                TextButton(onClick = { socialProvider = null }) { Text("Close", color = colors.muted) }
            },
            containerColor = colors.surface,
        )
    }
}

/**
 * Stateless body of [AuthLandingScreen] — the scrollable welcome content. Kept
 * separate so it can be rendered headlessly; [onSocial] is invoked with the
 * provider name ("Google"/"Apple") which the screen turns into a "coming soon"
 * dialog.
 */
@Composable
internal fun AuthLandingContent(
    onCreateAccount: () -> Unit,
    onSignIn: () -> Unit,
    onCreateCompany: () -> Unit,
    onSocial: (String) -> Unit,
) {
    val colors = LokipsTheme.colors

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState()),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            // Company — top-right outline pill (web mobile label: "Company")
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
                    .padding(top = 8.dp),
                horizontalArrangement = Arrangement.End,
            ) {
                Text(
                    text = "Company",
                    style = LokipsType.sans(15, FontWeight.Medium),
                    color = colors.ink,
                    modifier = Modifier
                        .clip(LokipsShapes.pill)
                        .border(1.dp, colors.border, LokipsShapes.pill)
                        .clickable { onCreateCompany() }
                        .padding(horizontal = 16.dp, vertical = 8.dp),
                )
            }

            Spacer(Modifier.height(24.dp))

            // Brand
            BrandLogo(size = 72.dp)
            Spacer(Modifier.height(8.dp))
            Text("Lokips", style = LokipsType.sans(20, FontWeight.SemiBold), color = colors.ink)
            Spacer(Modifier.height(32.dp))

            Text("It Starts Here", style = LokipsType.sans(36, FontWeight.Black), color = colors.ink)
            Spacer(Modifier.height(8.dp))
            Text("Join Now.", style = LokipsType.sans(24, FontWeight.Bold), color = colors.ink)
            Spacer(Modifier.height(32.dp))

            // Button stack — capped at 320dp like the iOS frame(maxWidth: 320)
            Column(
                modifier = Modifier
                    .widthIn(max = 320.dp)
                    .fillMaxWidth()
                    .padding(horizontal = 24.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                SocialButton(
                    title = "Sign up with Google",
                    icon = { GoogleGlyph() },
                ) { onSocial("Google") }
                SocialButton(
                    title = "Sign up with Apple",
                    icon = { AppleGlyph() },
                ) { onSocial("Apple") }

                OrDivider()

                LokipsPillButton(text = "Create account", onClick = onCreateAccount, kind = PillKind.FILLED)

                Text(
                    text = "By signing up, you agree to the Terms of Service and Privacy Policy, including Cookie Use.",
                    style = LokipsType.sans(11),
                    color = colors.muted,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth().padding(top = 2.dp),
                )

                Spacer(Modifier.height(12.dp))
                Text(
                    text = "Already have an account?",
                    style = LokipsType.sans(17, FontWeight.Bold),
                    color = colors.ink,
                    modifier = Modifier.fillMaxWidth(),
                    textAlign = TextAlign.Center,
                )

                // Sign in — grey border, blue text (matches web welcome)
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp)
                        .clip(LokipsShapes.pill)
                        .border(1.dp, colors.border, LokipsShapes.pill)
                        .clickable { onSignIn() },
                    contentAlignment = Alignment.Center,
                ) {
                    Text("Sign in", style = LokipsType.sans(15, FontWeight.Bold), color = colors.blue)
                }
            }

            Spacer(Modifier.height(40.dp))

            // Footer
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.padding(bottom = 24.dp),
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    FooterLink("About", LegalLinks.ABOUT)
                    FooterLink("Terms of Service", LegalLinks.TERMS)
                    FooterLink("Privacy Policy", LegalLinks.PRIVACY)
                }
                FooterLink("Community Guidelines", LegalLinks.GUIDELINES)
                Text("© 2026 Lokips", style = LokipsType.sans(13), color = colors.muted)
            }
        }
    }
}

@Composable
private fun FooterLink(text: String, url: String) {
    val colors = LokipsTheme.colors
    val uriHandler = LocalUriHandler.current
    Text(
        text = text,
        style = LokipsType.sans(13),
        color = colors.muted,
        modifier = Modifier.clickable { uriHandler.openUri(url) },
    )
}
