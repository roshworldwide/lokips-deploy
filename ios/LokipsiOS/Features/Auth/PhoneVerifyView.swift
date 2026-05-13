import SwiftUI

/// Full-screen phone-verification gate. Shown when the signed-in user has
/// `phoneVerified == false` and `hoursSinceSignup >= 24`. Mirrors the web
/// `PhoneVerificationBlock`. Two steps: collect phone → enter OTP.
///
/// Dev mode quirk: the backend doesn't actually send SMS. The frontend
/// accepts the hardcoded OTP `123123` and flips phoneVerified via
/// PATCH /users/me. Real Twilio/MSG91 wiring is a backend deferred item.
struct PhoneVerifyView: View {
    @Environment(\.authStore) private var authStore

    @State private var country: PhoneCountry = .india
    @State private var local: String = ""
    @State private var otp: String = ""
    @State private var step: Step = .phone
    @State private var error: String?
    @State private var isSubmitting: Bool = false

    enum Step { case phone, otp }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 4) {
                Text("Verify your phone number")
                    .font(.title2.bold())
                Text("Your 24-hour grace period has ended. Please verify your phone number to continue using Lokips.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            .padding(.top, 24)

            switch step {
            case .phone: phoneInput
            case .otp: otpInput
            }

            if let error {
                Text(error)
                    .font(.footnote)
                    .foregroundStyle(.red)
            }

            Spacer()

            Button {
                Task { await primaryAction() }
            } label: {
                HStack {
                    if isSubmitting { ProgressView().tint(Color(.systemBackground)) }
                    Text(step == .phone ? "Send verification code" : "Verify")
                        .font(.system(size: 16, weight: .bold))
                }
                .frame(maxWidth: .infinity)
                .frame(height: 52)
                .background(canSubmit ? Color(.label) : Color(.secondaryLabel))
                .foregroundStyle(Color(.systemBackground))
                .clipShape(Capsule())
            }
            .disabled(!canSubmit || isSubmitting)
        }
        .padding(24)
        .background(Color(.systemBackground).ignoresSafeArea())
    }

    // MARK: - Phone step

    private var phoneInput: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Phone number")
                .font(.footnote)
                .foregroundStyle(.secondary)

            HStack(spacing: 8) {
                CountryCodePickerButton(country: $country)

                TextField("0000000000", text: $local)
                    .keyboardType(.numberPad)
                    .textFieldStyle(LokipsTextFieldStyle())
                    .onChange(of: local) { _, newValue in
                        // Strip non-digits.
                        let filtered = newValue.filter(\.isNumber)
                        if filtered != newValue { local = filtered }
                    }
            }

            if !local.isEmpty {
                Text("Format: \(country.dialCode) \(local)")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .padding(.top, 4)
            }
        }
    }

    // MARK: - OTP step

    private var otpInput: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Enter the 6-digit code sent to \(country.dialCode) \(local)")
                .font(.footnote)
                .foregroundStyle(.secondary)

            TextField("123456", text: $otp)
                .keyboardType(.numberPad)
                .textFieldStyle(LokipsTextFieldStyle())
                .onChange(of: otp) { _, newValue in
                    let filtered = newValue.filter(\.isNumber)
                    if filtered != newValue { otp = filtered }
                    if otp.count > 6 { otp = String(otp.prefix(6)) }
                }

            HStack(spacing: 4) {
                Text("(Dev mode: use **123123**)")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                Spacer()
                Button("Change number") { step = .phone; error = nil }
                    .font(.caption)
            }
        }
    }

    // MARK: - Actions

    private var canSubmit: Bool {
        switch step {
        case .phone:
            return country.isValidLength(local.count)
        case .otp:
            return otp.count == 6
        }
    }

    private func primaryAction() async {
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }

        switch step {
        case .phone:
            // Validate length client-side and move to OTP. The backend
            // doesn't actually send an SMS in dev; we just accept 123123.
            guard country.isValidLength(local.count) else {
                error = country.lengthHint
                return
            }
            step = .otp

        case .otp:
            guard otp == "123123" else {
                error = "Invalid OTP. (Hint: use 123123)"
                return
            }
            let e164 = "\(country.dialCode)\(local)"
            do {
                try await authStore.markPhoneVerified(e164)
                // RootView re-evaluates `mustVerifyPhone` automatically and
                // routes to MainTabView. No manual navigation needed.
            } catch let apiErr as APIError {
                error = apiErr.errorDescription
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

#Preview {
    PhoneVerifyView()
        .environment(\.authStore, AuthStore())
}
