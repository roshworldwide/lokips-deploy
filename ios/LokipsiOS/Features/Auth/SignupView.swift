import SwiftUI

struct SignupView: View {
    @Environment(\.authStore) private var authStore
    @Environment(\.dismiss) private var dismiss

    @State private var name: String = ""
    @State private var username: String = ""
    @State private var email: String = ""
    @State private var password: String = ""
    @State private var confirmPassword: String = ""
    @State private var accountType: UserType = .individual
    @State private var isLoading: Bool = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Create your account")
                    .font(.title.bold())

                Text("Join the AI revolution today.")
                    .foregroundStyle(.secondary)
                    .padding(.bottom, 8)

                TextField("Full name", text: $name)
                    .textContentType(.name)
                    .textFieldStyle(LokipsTextFieldStyle())

                TextField("Username", text: $username)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .textFieldStyle(LokipsTextFieldStyle())

                TextField("Email", text: $email)
                    .textContentType(.emailAddress)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .textFieldStyle(LokipsTextFieldStyle())

                SecureField("Password (min 8 characters)", text: $password)
                    .textContentType(.newPassword)
                    .textFieldStyle(LokipsTextFieldStyle())

                SecureField("Confirm password", text: $confirmPassword)
                    .textContentType(.newPassword)
                    .textFieldStyle(LokipsTextFieldStyle())

                Picker("Account type", selection: $accountType) {
                    Text("Individual").tag(UserType.individual)
                    Text("Company").tag(UserType.company)
                }
                .pickerStyle(.segmented)
                .padding(.vertical, 4)

                if let error = authStore.lastError {
                    Text(error.errorDescription ?? "Sign-up failed")
                        .font(.footnote)
                        .foregroundStyle(.red)
                }

                if !passwordsMatch && !confirmPassword.isEmpty {
                    Text("Passwords don't match.")
                        .font(.footnote)
                        .foregroundStyle(.red)
                }

                Spacer(minLength: 24)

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
                    HStack {
                        if isLoading {
                            ProgressView().tint(Color(.systemBackground))
                        }
                        Text("Create account")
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
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button("Cancel") { dismiss() }
            }
        }
    }

    private var passwordsMatch: Bool {
        password == confirmPassword
    }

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
