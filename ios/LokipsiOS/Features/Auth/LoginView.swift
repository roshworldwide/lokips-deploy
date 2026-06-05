import SwiftUI

struct LoginView: View {
    @Environment(\.authStore) private var authStore
    @Environment(\.dismiss) private var dismiss

    @State private var identifier: String = ""
    @State private var password: String = ""
    @State private var showPassword: Bool = false
    @State private var isLoading: Bool = false
    @State private var showForgot: Bool = false

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Sign in to Lokips")
                .font(.title.bold())
                .padding(.bottom, 8)

            TextField("Username or email", text: $identifier)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .keyboardType(.emailAddress)
                .textFieldStyle(LokipsTextFieldStyle())

            ZStack(alignment: .trailing) {
                Group {
                    if showPassword {
                        TextField("Password", text: $password)
                    } else {
                        SecureField("Password", text: $password)
                    }
                }
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .textFieldStyle(LokipsTextFieldStyle())

                Button {
                    showPassword.toggle()
                } label: {
                    Image(systemName: showPassword ? "eye.slash" : "eye")
                        .foregroundStyle(.secondary)
                }
                .padding(.trailing, 16)
            }

            HStack {
                Spacer()
                Button("Forgot password?") {
                    showForgot = true
                }
                .font(.footnote)
            }

            if let error = authStore.lastError {
                Text(error.errorDescription ?? "Sign-in failed")
                    .font(.footnote)
                    .foregroundStyle(.red)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }

            Spacer()

            Button {
                Task {
                    isLoading = true
                    await authStore.signIn(identifier: identifier, password: password)
                    isLoading = false
                    if authStore.isSignedIn { dismiss() }
                }
            } label: {
                HStack {
                    if isLoading {
                        ProgressView()
                            .progressViewStyle(.circular)
                            .tint(Color(.systemBackground))
                    }
                    Text("Sign in")
                        .font(.system(size: 16, weight: .bold))
                }
                .frame(maxWidth: .infinity)
                .frame(height: 52)
                .background(canSubmit ? Color(.label) : Color(.secondaryLabel))
                .foregroundStyle(Color(.systemBackground))
                .clipShape(Capsule())
            }
            .disabled(!canSubmit || isLoading)
        }
        .padding(24)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button("Cancel") { dismiss() }
            }
        }
        .sheet(isPresented: $showForgot) {
            NavigationStack { ForgotPasswordView() }
        }
    }

    private var canSubmit: Bool {
        !identifier.trimmingCharacters(in: .whitespaces).isEmpty &&
        password.count >= 1
    }
}

/// Shared text-field style for auth flows. Floating-label-ish; matches the
/// web's `FloatingInput` component spec without the animation.
struct LokipsTextFieldStyle: TextFieldStyle {
    func _body(configuration: TextField<Self._Label>) -> some View {
        configuration
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
            .background(Color(.systemGray6))
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(Color(.separator), lineWidth: 1)
            )
    }
}

#Preview {
    NavigationStack { LoginView() }
}
