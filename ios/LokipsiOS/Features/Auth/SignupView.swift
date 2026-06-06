import SwiftUI

/// Create-account sheet — native rendering of the web "Create your account"
/// modal (`src/pages/Auth.tsx`). Restyle only; the sign-up call is unchanged.
/// (The web collects these fields across multiple steps + a DOB/email-verify
/// flow; iOS keeps its single form, restyled to the web visual language.)
struct SignupView: View {
    @Environment(\.authStore) private var authStore
    @Environment(\.dismiss) private var dismiss

    @State private var name: String = ""
    @State private var username: String = ""
    @State private var email: String = ""
    @State private var password: String = ""
    @State private var confirmPassword: String = ""
    @State private var accountType: UserType = .individual
    @State private var showPassword: Bool = false
    @State private var isLoading: Bool = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Create your account")
                    .font(LokipsFont.sans(30, .bold))
                    .foregroundStyle(.lokipsInk)
                    .padding(.bottom, 8)

                LokipsFloatingField(
                    label: "Name",
                    text: $name,
                    autocapitalization: .words,
                    trailing: AnyView(
                        Text("\(name.count)/50").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                    )
                )
                LokipsFloatingField(label: "Username", text: $username)
                LokipsFloatingField(label: "Email", text: $email, keyboard: .emailAddress)
                LokipsFloatingField(
                    label: "Password",
                    text: $password,
                    isSecure: !showPassword,
                    trailing: AnyView(
                        Button { showPassword.toggle() } label: {
                            Image(systemName: showPassword ? "eye.slash" : "eye").foregroundStyle(.lokipsMuted)
                        }
                    )
                )
                LokipsFloatingField(label: "Confirm password", text: $confirmPassword, isSecure: !showPassword)

                Picker("Account type", selection: $accountType) {
                    Text("Individual").tag(UserType.individual)
                    Text("Company").tag(UserType.company)
                }
                .pickerStyle(.segmented)
                .padding(.vertical, 4)

                if let error = authStore.lastError {
                    Text(error.errorDescription ?? "Sign-up failed")
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsError)
                }
                if !passwordsMatch && !confirmPassword.isEmpty {
                    Text("Passwords don't match.")
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsError)
                }

                Spacer(minLength: 16)

                Button {
                    Task {
                        isLoading = true
                        await authStore.signUp(
                            name: name.trimmingCharacters(in: .whitespaces),
                            username: username.trimmingCharacters(in: .whitespaces).lowercased(),
                            email: email.trimmingCharacters(in: .whitespaces).lowercased(),
                            password: password,
                            type: accountType
                        )
                        isLoading = false
                        if authStore.isSignedIn { dismiss() }
                    }
                } label: {
                    HStack(spacing: 8) {
                        if isLoading { ProgressView().tint(.white) }
                        Text("Create account")
                    }
                }
                .buttonStyle(LokipsPillButtonStyle(kind: .filled, isEnabled: canSubmit))
                .disabled(!canSubmit || isLoading)
                .padding(.top, 8)
            }
            .padding(24)
        }
        .background(Color.lokipsBackground.ignoresSafeArea())
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button { dismiss() } label: {
                    Image(systemName: "xmark").foregroundStyle(.lokipsInk)
                }
            }
            ToolbarItem(placement: .principal) {
                Image("LokipsLogo").resizable().scaledToFill()
                    .frame(width: 32, height: 32).clipShape(Circle())
            }
        }
    }

    private var passwordsMatch: Bool { password == confirmPassword }

    private var canSubmit: Bool {
        !name.trimmingCharacters(in: .whitespaces).isEmpty
        && username.trimmingCharacters(in: .whitespaces).count >= 3
        && email.contains("@") && email.contains(".")
        && password.count >= 8
        && passwordsMatch
    }
}

#Preview {
    NavigationStack { SignupView() }
}
