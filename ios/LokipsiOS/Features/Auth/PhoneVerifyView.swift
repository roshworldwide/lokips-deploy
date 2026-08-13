import SwiftUI

/// Full-screen phone-verification gate — a native rendering of the web
/// `PhoneVerificationBlock` (src/components/PhoneVerification.tsx). Shown when
/// the signed-in user has `phoneVerified == false` and `hoursSinceSignup >= 24`.
/// Centered layout, three steps: phone (📱) → OTP (🔐) → done (✅), blue buttons.
///
/// Wired to POST /auth/phone-verify/{request,confirm}.
struct PhoneVerifyView: View {
    @Environment(\.authStore) private var authStore

    @State private var country: PhoneCountry = .india
    @State private var local: String = ""
    @State private var otp: String = ""
    @State private var step: Step = .phone
    @State private var error: String?
    @State private var isSubmitting: Bool = false

    enum Step { case phone, otp, done }

    private var e164: String { "\(country.dialCode)\(local)" }

    var body: some View {
        VStack(spacing: 0) {
            Spacer().frame(height: 20)
            switch step {
            case .phone: phoneStep
            case .otp:   otpStep
            case .done:  doneStep
            }
            Spacer()
        }
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 24)
        .background(Color.lokipsBackground.ignoresSafeArea())
    }

    private var phoneStep: some View {
        VStack(spacing: 0) {
            EmojiCircle(emoji: "📱").padding(.bottom, 16)
            heading("Verify your phone number")
            subtitle("Your 24-hour grace period has ended. Please verify your phone number to continue using Lokips.")
            HStack(spacing: 8) {
                CountryCodePickerButton(country: $country)
                TextField("\(country.digitsHint) (digits only)", text: $local)
                    .keyboardType(.numberPad)
                    .textFieldStyle(LokipsTextFieldStyle())
                    .onChange(of: local) { _, v in
                        local = String(v.filter(\.isNumber).prefix(country.length.upperBound))
                    }
            }
            .padding(.bottom, 8)
            leftError
            blueButton(isSubmitting ? "Sending…" : "Send Verification Code") { Task { await sendCode() } }
        }
    }

    private var otpStep: some View {
        VStack(spacing: 0) {
            EmojiCircle(emoji: "🔐").padding(.bottom, 16)
            heading("Enter OTP")
            subtitle("Code sent to \(e164)")
            OTPBoxesField(code: $otp, hasError: error != nil).padding(.bottom, 16)
            leftError
            blueButton(isSubmitting ? "Verifying…" : "Verify") { Task { await verifyOTP() } }
            // Wipe the code on the way back — otherwise the boxes stay
            // pre-filled with the old number's OTP and `verifyOTP()`'s
            // `otp.count == 6` guard passes against a stale code.
            Button { step = .phone; error = nil; otp = "" } label: {
                Text("← Change number").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            }
            .padding(.top, 16)
        }
    }

    private var doneStep: some View {
        VStack(spacing: 0) {
            Text("✅").font(.system(size: 64)).padding(.bottom, 16)
            heading("Phone Verified!")
            Text("Redirecting you to Lokips…").font(LokipsFont.sans(14)).foregroundStyle(.lokipsBlue)
        }
    }

    // MARK: - Pieces

    private func heading(_ t: String) -> some View {
        Text(t).font(LokipsFont.sans(22, .heavy)).foregroundStyle(.lokipsInk).padding(.bottom, 4)
    }
    private func subtitle(_ t: String) -> some View {
        Text(t).font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            .multilineTextAlignment(.center).padding(.bottom, 24)
    }
    @ViewBuilder private var leftError: some View {
        if let error {
            Text(error).font(LokipsFont.sans(13)).foregroundStyle(.lokipsError)
                .frame(maxWidth: .infinity, alignment: .leading).padding(.bottom, 8)
        }
    }
    private func blueButton(_ label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label).font(LokipsFont.sans(15, .semibold)).foregroundStyle(.white)
                .frame(maxWidth: .infinity).frame(height: 48)
                .background(Color.lokipsBlue).clipShape(Capsule())
        }
        .disabled(isSubmitting)
    }

    // MARK: - Actions

    private func sendCode() async {
        guard country.isValidLength(local.count) else { error = country.lengthHint; return }
        error = nil; isSubmitting = true
        defer { isSubmitting = false }
        do { try await authStore.requestPhoneOTP(e164); step = .otp }
        catch let e as APIError { error = e.errorDescription }
        catch { self.error = error.localizedDescription }
    }

    private func verifyOTP() async {
        guard otp.count == 6 else { error = "Enter the 6-digit code."; return }
        error = nil; isSubmitting = true
        defer { isSubmitting = false }
        do {
            try await authStore.confirmPhoneOTP(e164, code: otp)
            step = .done   // RootView re-evaluates and routes to MainTabView.
        }
        catch let e as APIError { error = e.errorDescription }
        catch { self.error = error.localizedDescription }
    }
}

#Preview {
    PhoneVerifyView().environment(\.authStore, AuthStore())
}
