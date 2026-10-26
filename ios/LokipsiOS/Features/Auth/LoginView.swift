import SwiftUI

struct LoginView: View {
    var onSignUp: (() -> Void)? = nil

    @Environment(\.authStore) private var authStore
    @Environment(\.dismiss) private var dismiss

    private let authService = AuthService()

    @State private var identifier: String = ""
    @State private var password: String = ""
    @State private var showPassword: Bool = false
    @State private var isLoading: Bool = false
    @State private var step: Int = 1
    @State private var localError: String?
    @State private var serverError: String?
    @State private var isCheckingIdentifier = false
    @State private var showForgot: Bool = false
    @State private var showSignup: Bool = false
    @State private var showSocialMessage = false
    @State private var socialProvider = ""
    /// B9: the two-step code step, and the passkey button.
    @State private var twoStepCode = ""
    @State private var usingBackupCode = false
    @State private var passkeysOffered = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Image("LokipsLogo").resizable().scaledToFill()
                    .frame(width: 56, height: 56).clipShape(Circle())

                Text("Sign in to Lokips")
                    .font(LokipsFont.sans(30, .bold))
                    .foregroundStyle(.lokipsInk)
                    .padding(.bottom, 8)

                if authStore.twoStepChallengeId != nil {
                    twoStepStep
                } else if step == 1 {
                    step1
                } else {
                    step2
                }
            }
            .padding(24)
        }
        .task { await offerPasskeysIfSupported() }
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
        .sheet(isPresented: $showSignup) {
            NavigationStack { SignupView() }
        }
        .socialComingSoonAlert(provider: socialProvider,
                               isPresented: $showSocialMessage,
                               onCreateAccount: openSignup)
    }

    private var step1: some View {
        VStack(alignment: .leading, spacing: 16) {
            socialButton("Sign in with Google") {
                Image("GoogleG").resizable().scaledToFit().frame(width: 20, height: 20)
            }
            if passkeysOffered {
                Button { Task { await loginWithPasskey() } } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "faceid")
                        Text("Log in with a passkey")
                    }
                }
                .buttonStyle(LokipsPillButtonStyle(kind: .outlineBrand))
            }
            socialButton("Sign in with Apple") {
                Image(systemName: "apple.logo").font(.system(size: 18)).foregroundStyle(.lokipsInk)
            }

            orDivider

            LokipsFloatingField(label: "Email, or username", text: $identifier, keyboard: .emailAddress)

            errorText

            Button { Task { await next() } } label: {
                HStack(spacing: 8) {
                    if isCheckingIdentifier { ProgressView().tint(.white) }
                    Text("Next")
                }
            }
            .buttonStyle(LokipsPillButtonStyle(kind: .filled,
                        isEnabled: !identifier.trimmingCharacters(in: .whitespaces).isEmpty))
            .disabled(identifier.trimmingCharacters(in: .whitespaces).isEmpty || isCheckingIdentifier)
            .padding(.top, 8)

            Button { showForgot = true } label: { Text("Forgot password?") }
                .buttonStyle(LokipsPillButtonStyle(kind: .outlineBrand))

            signupFooter
        }
    }

    /// A6.5's code step. It replaces the password step while the server is
    /// holding this login for a code; nothing else about logging in changes.
    private var twoStepStep: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(usingBackupCode
                 ? "Enter one of your backup codes."
                 : "Enter the 6-digit code from your authenticator app.")
                .font(LokipsFont.sans(15))
                .foregroundStyle(.lokipsMuted)

            LokipsFloatingField(label: usingBackupCode ? "Backup code" : "Code", text: $twoStepCode)
                .textContentType(usingBackupCode ? .none : .oneTimeCode)
                .keyboardType(usingBackupCode ? .asciiCapable : .numberPad)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .onChange(of: twoStepCode) { _, _ in serverError = nil }

            errorText

            Button { Task { await submitTwoStep() } } label: {
                HStack(spacing: 8) {
                    if isLoading { ProgressView().tint(.white) }
                    Text("Log in")
                }
            }
            .buttonStyle(LokipsPillButtonStyle(kind: .filled, isEnabled: !twoStepCode.isEmpty))
            .disabled(twoStepCode.isEmpty || isLoading)
            .padding(.top, 8)

            Button(usingBackupCode ? "Use your authenticator app" : "Use a backup code") {
                usingBackupCode.toggle()
                twoStepCode = ""
                serverError = nil
            }
            .buttonStyle(LokipsPillButtonStyle(kind: .outlineBrand))
        }
    }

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
            .onChange(of: password) { _, _ in
                localError = nil
                serverError = nil
            }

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

    private var displayError: String? { localError ?? serverError }

    private var signupFooter: some View {
        HStack(spacing: 4) {
            Text("Don't have an account?").font(LokipsFont.sans(15)).foregroundStyle(.lokipsMuted)
            Text("Sign up").font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsBlue)
                .onTapGesture { openSignup() }
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 8)
    }

    private func openSignup() {
        if let onSignUp { onSignUp() } else { showSignup = true }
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

    private func back() {
        if step == 2 { step = 1; localError = nil; serverError = nil } else { dismiss() }
    }

    private func next() async {
        let ident = identifier.trimmingCharacters(in: .whitespaces)
        guard !ident.isEmpty else { localError = "Enter email or username"; return }
        localError = nil
        serverError = nil
        isCheckingIdentifier = true
        defer { isCheckingIdentifier = false }
        do {
            let stripped = ident.hasPrefix("@") ? String(ident.dropFirst()) : ident
            let response = try await authService.exists(identifier: stripped)
            if !response.exists {
                serverError = "This username/email is not registered. Please check and try again."
                return
            }
            let activeToken = await TokenStore.shared.read()
            if let userId = response.userId,
               MultiAccountStore.isAlreadyLoggedIn(userId, activeUserId: authStore.user?.id, activeToken: activeToken) {
                serverError = "This account is already logged in on this device. Please switch to it or log out first."
                return
            }
        } catch {
        }
        step = 2
    }

    /// A6.5's wording, from what the server answered.
    private func submitTwoStep() async {
        serverError = nil
        isLoading = true
        let priorId = authStore.user?.id
        await authStore.completeTwoStep(code: usingBackupCode ? nil : twoStepCode,
                                        backupCode: usingBackupCode ? twoStepCode : nil)
        isLoading = false
        if let newUser = authStore.user, newUser.id != priorId {
            dismiss()
            return
        }
        twoStepCode = ""
        switch authStore.lastError {
        case .rateLimited:
            serverError = "Too many wrong codes. Try again in an hour."
        case .invalidCredentials:
            serverError = "That code didn't work."
        case .notFound, .conflict:
            // The challenge is over: five wrong codes end it (C4.2).
            serverError = "Too many attempts. Log in again."
            authStore.cancelTwoStep()
        default:
            serverError = authStore.lastError?.errorDescription ?? "That code didn't work."
        }
    }

    /// C4.4. The row only appears when the server says passkeys are on, so
    /// a build ahead of the backend shows nothing.
    private func offerPasskeysIfSupported() async {
        passkeysOffered = (try? await authService.authConfig().passkeys) == true
    }

    private func loginWithPasskey() async {
        serverError = nil
        isLoading = true
        defer { isLoading = false }
        do {
            let options = try await authService.passkeyLoginOptions()
            guard let challenge = Data(base64URL: options.challenge),
                  let credential = try await PasskeyAuthority.shared.assert(challenge: challenge) else { return }
            let response = try await authService.passkeyLogin(PasskeyCredentialBody(json: credential))
            await authStore.adopt(response)
            dismiss()
        } catch {
            serverError = "Couldn't log in with a passkey."
        }
    }

    private func login() async {
        guard !password.isEmpty else { localError = "Please enter your password"; return }
        localError = nil
        serverError = nil
        isLoading = true
        let priorId = authStore.user?.id
        await authStore.signIn(identifier: identifier, password: password)
        isLoading = false
        if let newUser = authStore.user, newUser.id != priorId {
            dismiss()
        } else if authStore.twoStepChallengeId != nil {
            // Held for a code (B9): the code step takes over, and this is
            // not an error.
            twoStepCode = ""
            usingBackupCode = false
        } else {
            serverError = authStore.lastError?.errorDescription ?? "Sign-in failed"
        }
    }
}

#Preview {
    NavigationStack { LoginView() }
}
