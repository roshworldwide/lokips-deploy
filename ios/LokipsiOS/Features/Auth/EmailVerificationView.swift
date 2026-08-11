import SwiftUI

/// Post-signup email-verification gate — a native rendering of the web
/// `EmailVerification` step (src/components/EmailVerification.tsx). Centered
/// layout: 📧 circle, masked email, six auto-advancing code boxes that
/// auto-submit on the sixth digit, a 30s resend timer, and "← Go back".
struct EmailVerificationView: View {
    @Environment(\.authStore) private var authStore

    @State private var code: String = ""
    @State private var error: String?
    @State private var isSubmitting = false
    @State private var didRequest = false
    @State private var resendCooldown = 30

    /// Pending signup first (no account yet), else the signed-in re-verify path.
    private var email: String { authStore.pendingEmail ?? authStore.user?.email ?? "" }

    /// Web: `email.replace(/(.{2})(.*)(@.*)/, (a,b,c) => a + '*'×min(b,5) + c)`.
    private var maskedEmail: String {
        guard let at = email.firstIndex(of: "@") else { return email }
        let local = String(email[email.startIndex..<at])
        guard local.count > 2 else { return email }
        let domain = String(email[at...])
        let stars = String(repeating: "*", count: min(local.count - 2, 5))
        return String(local.prefix(2)) + stars + domain
    }

    var body: some View {
        VStack(spacing: 0) {
            Spacer().frame(height: 20)
            EmojiCircle(emoji: "📧").padding(.bottom, 16)

            Text("Verify your email")
                .font(LokipsFont.sans(22, .heavy)).foregroundStyle(.lokipsInk)
                .padding(.bottom, 4)

            (Text("We sent a 6-digit code to ").foregroundStyle(Color.lokipsMuted)
             + Text(maskedEmail).foregroundStyle(Color.lokipsInk).bold())
                .font(LokipsFont.sans(14))
                .multilineTextAlignment(.center)
                .padding(.bottom, 24)

            OTPBoxesField(code: $code, hasError: error != nil) {
                Task { await verify() }
            }
            .padding(.bottom, 16)

            if let error {
                Text(error).font(LokipsFont.sans(13)).foregroundStyle(.lokipsError)
                    .padding(.bottom, 12)
            }
            if isSubmitting {
                Text("Verifying...").font(LokipsFont.sans(14)).foregroundStyle(.lokipsBlue)
                    .padding(.bottom, 12)
            }

            HStack(spacing: 4) {
                Text("Didn't receive the code?").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                if resendCooldown > 0 {
                    Text("Resend in \(resendCooldown)s").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                } else {
                    Button { Task { await resend() } } label: {
                        Text("Resend code").font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsBlue)
                    }
                }
            }
            .padding(.bottom, 24)

            Button {
                Task {
                    // A pending signup has nothing to revoke — restore whoever
                    // was signed in before. A legacy signed-in-but-unverified
                    // account is dropped from the switcher WITHOUT revoking its
                    // session server-side; cancelPendingSignup handles both.
                    await authStore.cancelPendingSignup()
                }
            } label: {
                Text("← Go back").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            }

            Spacer()
        }
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 24)
        .background(Color.lokipsBackground.ignoresSafeArea())
        .task {
            guard !didRequest else { return }
            didRequest = true
            // Pending signup: the signup call itself already emailed THE code —
            // re-requesting here would send a second code that invalidates the
            // first. Just start the resend timer.
            if authStore.pendingEmail != nil {
                startCooldown()
                return
            }
            do { try await authStore.requestEmailOTP(); startCooldown() }
            catch { self.error = "Could not send a code. Tap “Resend code” to try again." }
        }
    }

    private func verify() async {
        guard !isSubmitting else { return }
        isSubmitting = true
        defer { isSubmitting = false }
        do {
            try await authStore.confirmEmailOTP(code: code)
        } catch {
            self.error = "Invalid code. Please try again."
            code = ""
        }
    }

    private func resend() async {
        do {
            try await authStore.requestEmailOTP()
            startCooldown()
        } catch {
            self.error = "Could not resend the code."
        }
    }

    private func startCooldown() {
        resendCooldown = 30
        Task {
            while resendCooldown > 0 {
                try? await Task.sleep(nanoseconds: 1_000_000_000)
                resendCooldown -= 1
            }
        }
    }
}
