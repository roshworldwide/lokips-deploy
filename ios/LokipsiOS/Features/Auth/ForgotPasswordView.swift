import SwiftUI

/// Password reset — a native rendering of the web `ForgotPassword` flow
/// (src/components/ForgotPassword.tsx). Four centered steps: find → code →
/// new password → done, with emoji headers, six code boxes and the web's
/// black primary button.
struct ForgotPasswordView: View {
    @Environment(\.dismiss) private var dismiss

    private let service = AuthService()

    @State private var identifier: String = ""
    @State private var code: String = ""
    @State private var newPassword: String = ""
    @State private var confirmPassword: String = ""
    @State private var step: Step = .find
    @State private var isLoading: Bool = false
    @State private var error: String?

    enum Step { case find, code, newpass, done }

    var body: some View {
        VStack(spacing: 0) {
            Spacer().frame(height: 20)
            switch step {
            case .find:    findStep
            case .code:    codeStep
            case .newpass: newpassStep
            case .done:    doneStep
            }
            Spacer()
        }
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 24)
        .background(Color.lokipsBackground.ignoresSafeArea())
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem(placement: .topBarLeading) { Button("Cancel") { dismiss() } } }
    }

    // MARK: - Steps

    private var findStep: some View {
        VStack(spacing: 0) {
            EmojiCircle(emoji: "🔑").padding(.bottom, 16)
            heading("Find your account")
            subtitle("Enter your email or phone number")
            TextField("Email or phone number", text: $identifier)
                .textInputAutocapitalization(.never).autocorrectionDisabled()
                .textFieldStyle(LokipsTextFieldStyle())
                // Editing any field clears the previous error (web clears it on
                // every onChange; Android calls clearError from all four setters).
                .onChange(of: identifier) { _, _ in error = nil }
                .padding(.bottom, 8)
            errorText
            blackButton("Find Account", enabled: !identifier.trimmingCharacters(in: .whitespaces).isEmpty) {
                Task { await find() }
            }
            Button { dismiss() } label: {
                Text("← Back to login").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            }
            .padding(.top, 16)
        }
    }

    private var codeStep: some View {
        VStack(spacing: 0) {
            EmojiCircle(emoji: "📬").padding(.bottom, 16)
            heading("Enter reset code")
            subtitle("We sent a code to your email and phone number")
            OTPBoxesField(code: $code, hasError: error != nil)
                // Retyping the code drops the error line AND the red boxes.
                .onChange(of: code) { _, _ in error = nil }
                .padding(.bottom, 16)
            errorText
            blackButton("Verify Code", enabled: true) {
                guard code.count == 6 else { error = "Enter the 6-digit code."; return }
                error = nil; step = .newpass
            }
        }
    }

    private var newpassStep: some View {
        VStack(spacing: 0) {
            EmojiCircle(emoji: "🔒").padding(.bottom, 16)
            heading("Create new password")
            subtitle("Must be at least 6 characters")
            SecureField("New password", text: $newPassword)
                .textContentType(.newPassword).textFieldStyle(LokipsTextFieldStyle())
                .onChange(of: newPassword) { _, _ in error = nil }
                .padding(.bottom, 8)
            SecureField("Confirm new password", text: $confirmPassword)
                .textContentType(.newPassword).textFieldStyle(LokipsTextFieldStyle())
                .onChange(of: confirmPassword) { _, _ in error = nil }
                .padding(.bottom, 8)
            errorText
            blackButton("Reset Password", enabled: true) { Task { await reset() } }
        }
    }

    private var doneStep: some View {
        VStack(spacing: 0) {
            EmojiCircle(emoji: "✅").padding(.bottom, 16)
            heading("Password Reset!")
            subtitle("Redirecting to login...")
        }
        .task {
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            dismiss()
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
    @ViewBuilder private var errorText: some View {
        if let error { Text(error).font(LokipsFont.sans(13)).foregroundStyle(.lokipsError).padding(.bottom, 12) }
    }

    /// Web ForgotPassword uses a black primary button (#0F1419 enabled, #CFD9DE
    /// disabled); rendered adaptively so it stays legible in dark mode.
    private func blackButton(_ label: String, enabled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if isLoading { ProgressView().tint(Color.lokipsBackground) }
                Text(label).font(LokipsFont.sans(16, .bold))
            }
            .frame(maxWidth: .infinity).frame(height: 52)
            .background(enabled ? Color.lokipsInk : Color.lokipsBorder)
            .foregroundStyle(enabled ? Color.lokipsBackground : Color.lokipsMuted)
            .clipShape(Capsule())
        }
        .disabled(!enabled || isLoading)
    }

    // MARK: - Actions

    private func find() async {
        error = nil; isLoading = true
        defer { isLoading = false }
        do {
            try await service.requestPasswordReset(identifier: identifier)
            step = .code
            // The identifier may be an email or a phone; report which channel
            // the code went out on, never the identifier itself.
            await Analytics.shared.track(.passwordResetRequested, [
                "channel": .string(identifier.contains("@") ? "email" : "phone"),
            ])
            await Analytics.shared.track(.otpSent, [
                "channel": .string(identifier.contains("@") ? "email" : "phone"),
            ])
        }
        catch { self.error = "Something went wrong. Try again." }
    }

    private func reset() async {
        error = nil
        if let policyError = PasswordPolicy.validate(newPassword) { error = policyError; return }
        guard newPassword == confirmPassword else { error = "Passwords do not match"; return }
        isLoading = true
        defer { isLoading = false }
        do {
            try await service.confirmPasswordReset(identifier: identifier, code: code, newPassword: newPassword)
            await Analytics.shared.track(.passwordResetCompleted)
            step = .done
        } catch {
            self.error = "Invalid or expired code."
        }
    }
}

#Preview {
    NavigationStack { ForgotPasswordView() }
}
