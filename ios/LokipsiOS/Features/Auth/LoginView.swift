import SwiftUI

/// Sign-in sheet — native rendering of the web "Sign in to Lokips" modal
/// (`src/pages/Auth.tsx`). Restyle only; the sign-in call is unchanged.
struct LoginView: View {
    @Environment(\.authStore) private var authStore
    @Environment(\.dismiss) private var dismiss

    @State private var identifier: String = ""
    @State private var password: String = ""
    @State private var showPassword: Bool = false
    @State private var isLoading: Bool = false
    @State private var showForgot: Bool = false
    @State private var showSocialMessage = false
    @State private var socialProvider = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Sign in to Lokips")
                    .font(LokipsFont.sans(30, .bold))
                    .foregroundStyle(.lokipsInk)
                    .padding(.bottom, 8)

                socialButton("Sign in with Google") {
                    Image("GoogleG").resizable().scaledToFit().frame(width: 20, height: 20)
                }
                socialButton("Sign in with Apple") {
                    Image(systemName: "apple.logo").font(.system(size: 18)).foregroundStyle(.lokipsInk)
                }

                HStack(spacing: 8) {
                    Rectangle().fill(Color.lokipsBorder).frame(height: 1)
                    Text("or").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                    Rectangle().fill(Color.lokipsBorder).frame(height: 1)
                }

                LokipsFloatingField(label: "Email, or username", text: $identifier, keyboard: .emailAddress)

                LokipsFloatingField(
                    label: "Password",
                    text: $password,
                    isSecure: !showPassword,
                    trailing: AnyView(
                        Button { showPassword.toggle() } label: {
                            Image(systemName: showPassword ? "eye.slash" : "eye")
                                .foregroundStyle(.lokipsMuted)
                        }
                        .accessibilityIdentifier("revealPassword")
                    )
                )

                if let error = authStore.lastError {
                    Text(error.errorDescription ?? "Sign-in failed")
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsError)
                }

                Button {
                    Task {
                        isLoading = true
                        await authStore.signIn(identifier: identifier, password: password)
                        isLoading = false
                        if authStore.isSignedIn { dismiss() }
                    }
                } label: {
                    HStack(spacing: 8) {
                        if isLoading { ProgressView().tint(.white) }
                        Text("Sign in")
                    }
                }
                .buttonStyle(LokipsPillButtonStyle(kind: .filled, isEnabled: canSubmit))
                .disabled(!canSubmit || isLoading)
                .padding(.top, 8)

                Button { showForgot = true } label: { Text("Forgot password?") }
                    .buttonStyle(LokipsPillButtonStyle(kind: .outlineBrand))

                HStack(spacing: 4) {
                    Text("Don't have an account?")
                        .font(LokipsFont.sans(15))
                        .foregroundStyle(.lokipsMuted)
                    Text("Sign up")
                        .font(LokipsFont.sans(15, .semibold))
                        .foregroundStyle(.lokipsBlue)
                        .onTapGesture { dismiss() }
                }
                .frame(maxWidth: .infinity)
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
        .sheet(isPresented: $showForgot) {
            NavigationStack { ForgotPasswordView() }
        }
        .alert("\(socialProvider) Sign-In", isPresented: $showSocialMessage) {
            Button("OK", role: .cancel) {}
        } message: {
            Text("\(socialProvider) authentication will be available soon. For now, sign in with your email and password.")
        }
    }

    private var canSubmit: Bool {
        !identifier.trimmingCharacters(in: .whitespaces).isEmpty && password.count >= 1
    }

    private func socialButton(_ title: String, @ViewBuilder icon: () -> some View) -> some View {
        Button {
            socialProvider = title.contains("Google") ? "Google" : "Apple"
            showSocialMessage = true
        } label: {
            HStack(spacing: 8) {
                icon()
                Text(title).font(LokipsFont.sans(15, .medium)).foregroundStyle(.lokipsInk)
            }
            .frame(maxWidth: .infinity)
            .frame(height: 44)
            .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
        }
    }
}

#Preview {
    NavigationStack { LoginView() }
}
