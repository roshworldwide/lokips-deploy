import SwiftUI

/// Sign-in sheet — native rendering of the web "Sign in to Lokips" modal
/// (`src/pages/Auth.tsx`). Two steps: identifier → "Next", then password →
/// "Log in", with a back arrow on step 2.
struct LoginView: View {
    @Environment(\.authStore) private var authStore
    @Environment(\.dismiss) private var dismiss

    @State private var identifier: String = ""
    @State private var password: String = ""
    @State private var showPassword: Bool = false
    @State private var isLoading: Bool = false
    @State private var step: Int = 1
    @State private var localError: String?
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

                if step == 1 { step1 } else { step2 }
            }
            .padding(24)
        }
        .background(Color.lokipsBackground.ignoresSafeArea())
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button { back() } label: {
                    Image(systemName: step == 2 ? "arrow.left" : "xmark").foregroundStyle(.lokipsInk)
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

    // MARK: - Step 1: identifier

    private var step1: some View {
        VStack(alignment: .leading, spacing: 16) {
            socialButton("Sign in with Google") {
                Image("GoogleG").resizable().scaledToFit().frame(width: 20, height: 20)
            }
            socialButton("Sign in with Apple") {
                Image(systemName: "apple.logo").font(.system(size: 18)).foregroundStyle(.lokipsInk)
            }

            orDivider

            LokipsFloatingField(label: "Email, or username", text: $identifier, keyboard: .emailAddress)

            errorText

            Button { next() } label: { Text("Next") }
                .buttonStyle(LokipsPillButtonStyle(kind: .filled,
                            isEnabled: !identifier.trimmingCharacters(in: .whitespaces).isEmpty))
                .disabled(identifier.trimmingCharacters(in: .whitespaces).isEmpty)
                .padding(.top, 8)

            Button { showForgot = true } label: { Text("Forgot password?") }
                .buttonStyle(LokipsPillButtonStyle(kind: .outlineBrand))

            signupFooter
        }
    }

    // MARK: - Step 2: password

    private var step2: some View {
        VStack(alignment: .leading, spacing: 16) {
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

            errorText

            Button { Task { await login() } } label: {
                HStack(spacing: 8) {
                    if isLoading { ProgressView().tint(.white) }
                    Text("Log in")
                }
            }
            .buttonStyle(LokipsPillButtonStyle(kind: .filled, isEnabled: !password.isEmpty))
            .disabled(password.isEmpty || isLoading)
            .padding(.top, 8)

            signupFooter
        }
    }

    // MARK: - Shared pieces

    private var orDivider: some View {
        HStack(spacing: 8) {
            Rectangle().fill(Color.lokipsBorder).frame(height: 1)
            Text("or").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            Rectangle().fill(Color.lokipsBorder).frame(height: 1)
        }
    }

    @ViewBuilder private var errorText: some View {
        if let message = displayError {
            Text(message).font(LokipsFont.sans(13)).foregroundStyle(.lokipsError)
        }
    }

    private var displayError: String? {
        if let localError { return localError }
        if step == 2, let err = authStore.lastError { return err.errorDescription ?? "Sign-in failed" }
        return nil
    }

    private var signupFooter: some View {
        HStack(spacing: 4) {
            Text("Don't have an account?").font(LokipsFont.sans(15)).foregroundStyle(.lokipsMuted)
            Text("Sign up").font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsBlue)
                .onTapGesture { dismiss() }
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 8)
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
            .frame(maxWidth: .infinity).frame(height: 44)
            .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
        }
    }

    // MARK: - Actions

    private func back() {
        if step == 2 { step = 1; localError = nil } else { dismiss() }
    }

    private func next() {
        guard !identifier.trimmingCharacters(in: .whitespaces).isEmpty else {
            localError = "Enter email or username"; return
        }
        localError = nil
        step = 2
    }

    private func login() async {
        guard !password.isEmpty else { localError = "Please enter your password"; return }
        localError = nil
        isLoading = true
        await authStore.signIn(identifier: identifier, password: password)
        isLoading = false
        if authStore.isSignedIn { dismiss() }
    }
}

#Preview {
    NavigationStack { LoginView() }
}
