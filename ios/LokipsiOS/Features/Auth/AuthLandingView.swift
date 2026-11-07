import SwiftUI

struct AuthLandingView: View {
    @State private var showLogin = false
    @State private var showSignup = false
    @State private var showCreateCompany = false
    @State private var showSocialMessage = false
    @State private var socialProvider = ""

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                HStack {
                    Spacer()
                    Button { showCreateCompany = true } label: {
                        Text("Company")
                            .font(LokipsFont.sans(15, .medium))
                            .foregroundStyle(.lokipsInk)
                            .padding(.horizontal, 16)
                            .padding(.vertical, 8)
                            .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
                    }
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)

                Spacer(minLength: 24)

                Image("LokipsLogo")
                    .resizable()
                    .scaledToFill()
                    .frame(width: 72, height: 72)
                    .clipShape(Circle())
                Text("Lokips")
                    .font(LokipsFont.sans(20, .semibold))
                    .foregroundStyle(.lokipsInk)
                    .padding(.top, 8)
                    .padding(.bottom, 32)

                Text("It Starts Here")
                    .font(LokipsFont.sans(36, .heavy))
                    .foregroundStyle(.lokipsInk)
                    .padding(.bottom, 8)
                Text("Join Now.")
                    .font(LokipsFont.sans(24, .bold))
                    .foregroundStyle(.lokipsInk)
                    .padding(.bottom, 32)

                VStack(spacing: 12) {
                    socialButton("Sign up with Google") {
                        Image("GoogleG").resizable().scaledToFit().frame(width: 20, height: 20)
                    }
                    socialButton("Sign up with Apple") {
                        Image(systemName: "apple.logo").font(.system(size: 18)).foregroundStyle(.lokipsInk)
                    }

                    HStack(spacing: 8) {
                        Rectangle().fill(Color.lokipsBorder).frame(height: 1)
                        Text("or").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                        Rectangle().fill(Color.lokipsBorder).frame(height: 1)
                    }
                    .padding(.vertical, 2)

                    Button { showSignup = true } label: { Text("Create account") }
                        .buttonStyle(LokipsPillButtonStyle(kind: .filled))

                    Text("By signing up, you agree to the Terms of Service and Privacy Policy, including Cookie Use.")
                        .font(LokipsFont.sans(11))
                        .foregroundStyle(.lokipsMuted)
                        .multilineTextAlignment(.center)
                        .padding(.top, 2)

                    Text("Already have an account?")
                        .font(LokipsFont.sans(17, .bold))
                        .foregroundStyle(.lokipsInk)
                        .padding(.top, 24)

                    Button { showLogin = true } label: {
                        Text("Sign in")
                            .font(LokipsFont.sans(15, .bold))
                            .foregroundStyle(.lokipsBlue)
                            .frame(maxWidth: .infinity)
                            .frame(height: 48)
                            .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
                    }
                }
                .frame(maxWidth: 320)
                .padding(.horizontal, 24)

                Spacer(minLength: 40)

                VStack(spacing: 8) {
                    HStack(spacing: 16) {
                        footerLink("About", url: LegalLinks.about)
                        footerLink("Terms of Service", url: LegalLinks.terms)
                        footerLink("Privacy Policy", url: LegalLinks.privacy)
                    }
                    footerLink("Community Guidelines", url: LegalLinks.guidelines)
                    Text("© 2026 Lokips")
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsMuted)
                }
                .padding(.bottom, 24)
            }
            .frame(maxWidth: .infinity)
        }
        .background(Color.lokipsBackground.ignoresSafeArea())
        .sheet(isPresented: $showLogin) {
            NavigationStack {
                LoginView(onSignUp: {
                    showLogin = false
                    Task { @MainActor in
                        try? await Task.sleep(nanoseconds: 350_000_000)
                        showSignup = true
                    }
                })
            }
        }
        .sheet(isPresented: $showSignup) {
            NavigationStack { SignupView() }
        }
        // An invite link, signed out: sign-up opens with the code filled in (A14).
        .onAppear {
            guard let url = DeepLink.pending else { return }
            DeepLink.pending = nil
            guard ReferFeatureFlags.isOn, let code = ReferInviteLink.code(from: url) else { return }
            ReferInviteLink.pendingCode = code
            openSignupForInvite()
        }
        .onReceive(NotificationCenter.default.publisher(for: ReferInviteLink.pendingCodeChanged)) { _ in
            guard ReferFeatureFlags.isOn, ReferInviteLink.pendingCode != nil else { return }
            openSignupForInvite()
        }
        .fullScreenCover(isPresented: $showCreateCompany) {
            NavigationStack { CreateCompanyView() }
        }
        .socialComingSoonAlert(provider: socialProvider,
                               isPresented: $showSocialMessage,
                               onCreateAccount: { showSignup = true })
    }

    /// Over the login sheet, which has to go first, as its own "Sign up" link does.
    private func openSignupForInvite() {
        guard showLogin else {
            showSignup = true
            return
        }
        showLogin = false
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 350_000_000)
            showSignup = true
        }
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
            .frame(height: 48)
            .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
        }
    }

    private func footerLink(_ text: String, url: String) -> some View {
        Link(text, destination: URL(string: url)!)
            .font(LokipsFont.sans(13))
            .foregroundStyle(.lokipsMuted)
    }
}

extension View {
    func socialComingSoonAlert(provider: String,
                               isPresented: Binding<Bool>,
                               onCreateAccount: @escaping () -> Void) -> some View {
        alert("\(provider) Sign-In", isPresented: isPresented) {
            Button("Create account") { onCreateAccount() }
            Button("Close", role: .cancel) {}
        } message: {
            Text("\(provider) authentication will be available soon. For now, please create an account using email and password.")
        }
    }
}

#Preview {
    AuthLandingView()
}
