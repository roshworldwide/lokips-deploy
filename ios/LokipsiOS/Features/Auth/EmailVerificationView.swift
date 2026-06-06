import SwiftUI

/// Post-signup email-verification gate — a native rendering of the web
/// `EmailVerification` step. Shown by RootView when the signed-in user's email
/// is not yet verified (the backend creates accounts unverified). Sends a code
/// to the account email and confirms it; on success RootView advances.
struct EmailVerificationView: View {
    @Environment(\.authStore) private var authStore

    @State private var code: String = ""
    @State private var error: String?
    @State private var isSubmitting = false
    @State private var didRequest = false
    @State private var resendCooldown = 0

    private var email: String { authStore.user?.email ?? "" }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 8) {
                Image("LokipsLogo").resizable().scaledToFill()
                    .frame(width: 56, height: 56).clipShape(Circle())
                    .padding(.bottom, 8)
                Text("Verify your email")
                    .font(LokipsFont.sans(28, .bold))
                    .foregroundStyle(.lokipsInk)
                (Text("We sent a 6-digit code to ").foregroundStyle(Color.lokipsMuted)
                 + Text(email).foregroundStyle(Color.lokipsInk))
                    .font(LokipsFont.sans(15))
            }
            .padding(.top, 24)

            LokipsFloatingField(label: "Verification code", text: $code, keyboard: .numberPad)
                .onChange(of: code) { _, v in
                    code = String(v.filter(\.isNumber).prefix(6))
                    error = nil
                }

            if let error {
                Text(error).font(LokipsFont.sans(13)).foregroundStyle(.lokipsError)
            }

            Button { Task { await resend() } } label: {
                Text(resendCooldown > 0 ? "Resend code (\(resendCooldown)s)" : "Resend code")
                    .font(LokipsFont.sans(15, .semibold))
                    .foregroundStyle(resendCooldown > 0 ? .lokipsMuted : .lokipsBlue)
            }
            .disabled(resendCooldown > 0)

            #if DEBUG
            Text("Dev: the code is 000000.").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            #endif

            Spacer()

            Button { Task { await verify() } } label: {
                HStack(spacing: 8) {
                    if isSubmitting { ProgressView().tint(.white) }
                    Text("Verify")
                }
            }
            .buttonStyle(LokipsPillButtonStyle(kind: .filled, isEnabled: code.count == 6))
            .disabled(code.count != 6 || isSubmitting)

            Button { Task { await authStore.signOut() } } label: {
                Text("Sign out")
                    .font(LokipsFont.sans(15, .semibold))
                    .foregroundStyle(.lokipsMuted)
                    .frame(maxWidth: .infinity)
            }
            .padding(.bottom, 8)
        }
        .padding(24)
        .background(Color.lokipsBackground.ignoresSafeArea())
        .task {
            guard !didRequest else { return }
            didRequest = true
            try? await authStore.requestEmailOTP()
            startCooldown()
        }
    }

    private func verify() async {
        isSubmitting = true
        defer { isSubmitting = false }
        do {
            try await authStore.confirmEmailOTP(code: code)
            // On success RootView re-evaluates (emailVerified == true) and advances.
        } catch {
            self.error = "That code didn't work. Check it and try again."
        }
    }

    private func resend() async {
        do {
            try await authStore.requestEmailOTP()
            startCooldown()
        } catch {
            self.error = "Couldn't resend the code. Try again in a moment."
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
