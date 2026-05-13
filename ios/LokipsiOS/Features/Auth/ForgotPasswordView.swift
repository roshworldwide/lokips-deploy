import SwiftUI

/// Two-step password reset. Step 1 sends a code/token, step 2 uses it to
/// set a new password. In dev the backend returns the reset token directly
/// in the response so the user can paste it without an email.
struct ForgotPasswordView: View {
    @Environment(\.dismiss) private var dismiss

    private let service = AuthService()

    @State private var identifier: String = ""
    @State private var token: String = ""
    @State private var newPassword: String = ""
    @State private var step: Step = .request
    @State private var isLoading: Bool = false
    @State private var error: APIError?
    @State private var successMessage: String?

    enum Step { case request, confirm, done }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(stepTitle)
                .font(.title.bold())
                .padding(.bottom, 8)

            switch step {
            case .request:
                Text("Enter your email or username and we'll send a reset link.")
                    .foregroundStyle(.secondary)

                TextField("Email or username", text: $identifier)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .textFieldStyle(LokipsTextFieldStyle())

                if let error {
                    Text(error.errorDescription ?? "Failed")
                        .font(.footnote)
                        .foregroundStyle(.red)
                }

                Spacer()

                primaryButton("Send reset link") {
                    Task { await requestReset() }
                }

            case .confirm:
                Text("Enter the token from your email and choose a new password.")
                    .foregroundStyle(.secondary)

                TextField("Reset token", text: $token)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .textFieldStyle(LokipsTextFieldStyle())

                SecureField("New password (min 8 chars)", text: $newPassword)
                    .textContentType(.newPassword)
                    .textFieldStyle(LokipsTextFieldStyle())

                if let error {
                    Text(error.errorDescription ?? "Failed")
                        .font(.footnote)
                        .foregroundStyle(.red)
                }

                Spacer()

                primaryButton("Reset password") {
                    Task { await confirmReset() }
                }

            case .done:
                VStack(spacing: 12) {
                    Image(systemName: "checkmark.circle.fill")
                        .font(.system(size: 56))
                        .foregroundStyle(.green)
                    Text(successMessage ?? "Password updated.")
                        .font(.headline)
                }
                .frame(maxWidth: .infinity, alignment: .center)
                .padding(.top, 24)

                Spacer()

                primaryButton("Back to sign in") { dismiss() }
            }
        }
        .padding(24)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button("Cancel") { dismiss() }
            }
        }
    }

    private var stepTitle: String {
        switch step {
        case .request: return "Find your account"
        case .confirm: return "Set a new password"
        case .done: return "Done"
        }
    }

    @ViewBuilder
    private func primaryButton(_ label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack {
                if isLoading { ProgressView().tint(Color(.systemBackground)) }
                Text(label)
                    .font(.system(size: 16, weight: .bold))
            }
            .frame(maxWidth: .infinity)
            .frame(height: 52)
            .background(Color(.label))
            .foregroundStyle(Color(.systemBackground))
            .clipShape(Capsule())
        }
        .disabled(isLoading)
    }

    private func requestReset() async {
        error = nil
        isLoading = true
        defer { isLoading = false }
        do {
            try await service.requestPasswordReset(identifier: identifier)
            step = .confirm
        } catch let e as APIError {
            error = e
        } catch {
            // Always succeeds on backend; we only fail on network.
            self.error = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
        }
    }

    private func confirmReset() async {
        error = nil
        isLoading = true
        defer { isLoading = false }
        do {
            try await service.confirmPasswordReset(token: token, newPassword: newPassword)
            successMessage = "You can now sign in with your new password."
            step = .done
        } catch let e as APIError {
            error = e
        } catch {
            self.error = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
        }
    }
}

#Preview {
    NavigationStack { ForgotPasswordView() }
}
