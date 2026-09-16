import SwiftUI

/// Sign-in sheet — native rendering of the web "Sign in to Lokips" modal
/// (`src/pages/Auth.tsx`). Two steps: identifier → "Next", then password →
/// "Log in", with a back arrow on step 2.
struct LoginView: View {
    /// Host-supplied "open Signup" hook. Both references cross-link Login →
    /// Signup (web swaps the modals, Android navigates); when a host owns the
    /// Signup presentation it passes this so the two don't fight over the
    /// presentation layer. Standalone, the local sheet below is the fallback.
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
    /// Error from the identifier pre-check or the sign-in attempt itself —
    /// held locally so a previous account's stale error never leaks in.
    @State private var serverError: String?
    /// True while the step-1 identifier pre-check runs.
    @State private var isCheckingIdentifier = false
    @State private var showForgot: Bool = false
    @State private var showSignup: Bool = false
    @State private var showSocialMessage = false
    @State private var socialProvider = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Image("LokipsLogo").resizable().scaledToFill()
                    .frame(width: 56, height: 56).clipShape(Circle())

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
        .sheet(isPresented: $showSignup) {
            NavigationStack { SignupView() }
        }
        .socialComingSoonAlert(provider: socialProvider,
                               isPresented: $showSocialMessage,
                               onCreateAccount: openSignup)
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
            .onChange(of: password) { _, _ in
                // Editing clears the previous attempt's "password incorrect".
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

    // The identifier pre-check reports on step 1, so the server error renders
    // on both steps (previously only step 2 showed one).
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

    /// "Sign up" used to only `dismiss()`, dropping the user back on whatever
    /// presented Login with nothing opened — both references open the Signup
    /// screen from here.
    ///
    /// The host owns the sequencing when it supplied `onSignUp` (it may need to
    /// close its own presentation of Login first), so this never calls
    /// `dismiss()`: a full-screen add-account cover would tear itself down
    /// instead of swapping to Signup.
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

    // MARK: - Actions

    private func back() {
        if step == 2 { step = 1; localError = nil; serverError = nil } else { dismiss() }
    }

    /// Validate the identifier BEFORE asking for a password:
    ///   1. is it a registered account at all?
    ///   2. is that exact account already signed in on this device?
    /// Step 2 opens only when both checks pass. Multiple DIFFERENT accounts
    /// remain supported — only a duplicate of one already present is blocked.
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
            // "Already logged in" means a LIVE session, never merely a
            // remembered row: after the ~12–14 day token expiry the row
            // outlives the session, and blocking on it locked the owner out of
            // their own account with no way back but reinstalling the app.
            let activeToken = await TokenStore.shared.read()
            if let userId = response.userId {
                let liveElsewhere = MultiAccountStore.hasLiveSession(userId)
                let liveAsActive = userId == authStore.user?.id
                    && MultiAccountStore.isSessionLive(activeToken)
                if liveElsewhere || liveAsActive {
                    serverError = "This account is already logged in on this device. Please switch to it or log out first."
                    return
                }
            }
        } catch {
            // Never strand the user on a network hiccup — let them try the
            // password; login itself will report the real problem.
        }
        step = 2
    }

    private func login() async {
        guard !password.isEmpty else { localError = "Please enter your password"; return }
        localError = nil
        serverError = nil
        isLoading = true
        // Judge success by the ACTIVE account changing, not "is anyone signed
        // in": when adding an account while signed in as A, a failed sign-in
        // (e.g. APIError.invalidCredentials) leaves the phase at signedIn(A),
        // which an isSignedIn check would misread as success — and must never
        // sign A out.
        let priorId = authStore.user?.id
        await authStore.signIn(identifier: identifier, password: password)
        isLoading = false
        if let newUser = authStore.user, newUser.id != priorId {
            dismiss()
        } else {
            serverError = authStore.lastError?.errorDescription ?? "Sign-in failed"
        }
    }
}

#Preview {
    NavigationStack { LoginView() }
}
