import SwiftUI

struct ChangePasswordView: View {
    @Environment(\.dismiss) private var dismiss

    private let service = AuthService()

    @State private var currentPassword = ""
    @State private var newPassword = ""
    @State private var confirmPassword = ""
    @State private var showCurrent = false
    @State private var showNew = false
    @State private var showConfirm = false
    @State private var isLoading = false
    @State private var serverError: String?
    @State private var showForgot = false

    private var policyError: String? {
        newPassword.isEmpty ? nil : PasswordPolicy.validate(newPassword)
    }
    private var newTooShort: Bool { policyError != nil }
    private var mismatch: Bool { !confirmPassword.isEmpty && confirmPassword != newPassword }
    private var canSubmit: Bool {
        !currentPassword.isEmpty && PasswordPolicy.isAcceptable(newPassword) && confirmPassword == newPassword
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Enter your current password, then choose a new one.")
                    .font(LokipsFont.sans(15)).foregroundStyle(.lokipsMuted)

                passwordField("Current password", text: $currentPassword, reveal: $showCurrent)

                VStack(alignment: .leading, spacing: 4) {
                    passwordField("New password", text: $newPassword, reveal: $showNew,
                                  error: policyError)
                    if policyError == nil {
                        Text(PasswordPolicy.hint)
                            .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                    }
                }

                passwordField("Re-enter new password", text: $confirmPassword, reveal: $showConfirm,
                              error: mismatch ? "Passwords do not match." : nil)

                if let serverError {
                    Text(serverError).font(LokipsFont.sans(13)).foregroundStyle(.lokipsError)
                }

                Button { Task { await submit() } } label: {
                    HStack(spacing: 8) {
                        if isLoading { ProgressView().tint(.white) }
                        Text("Change Password")
                    }
                }
                .buttonStyle(LokipsPillButtonStyle(kind: .filled, isEnabled: canSubmit && !isLoading))
                .disabled(!canSubmit || isLoading)
                .padding(.top, 8)

                Button { showForgot = true } label: {
                    Text("Forgot your current password?")
                        .font(LokipsFont.sans(14)).foregroundStyle(.lokipsBlue)
                }
                .buttonStyle(.plain)
                .frame(maxWidth: .infinity)
                .padding(.top, 4)
            }
            .padding(24)
        }
        .background(Color.lokipsBackground.ignoresSafeArea())
        .navigationTitle("Change Password")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem(placement: .topBarLeading) { Button("Cancel") { dismiss() } } }
        .sheet(isPresented: $showForgot) { NavigationStack { ForgotPasswordView() } }
        .onChange(of: currentPassword) { _, _ in serverError = nil }
        .onChange(of: newPassword) { _, _ in serverError = nil }
        .onChange(of: confirmPassword) { _, _ in serverError = nil }
    }

    private func passwordField(_ label: String, text: Binding<String>, reveal: Binding<Bool>, error: String? = nil) -> some View {
        LokipsFloatingField(
            label: label, text: text, isSecure: !reveal.wrappedValue, error: error,
            trailing: AnyView(
                Button { reveal.wrappedValue.toggle() } label: {
                    Image(systemName: reveal.wrappedValue ? "eye.slash" : "eye").foregroundStyle(.lokipsMuted)
                })
        )
    }

    private func submit() async {
        serverError = nil
        isLoading = true
        defer { isLoading = false }
        do {
            try await service.changePassword(current: currentPassword, new: newPassword)
            ToastCenter.shared.show("Password changed.", systemImage: "checkmark.circle.fill", tint: .green)
            dismiss()
        } catch let err as APIError {
            serverError = err.errorDescription ?? "Something went wrong. Try again."
        } catch {
            serverError = "Something went wrong. Try again."
        }
    }
}

#Preview {
    NavigationStack { ChangePasswordView() }
}
