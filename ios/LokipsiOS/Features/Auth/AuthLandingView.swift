import SwiftUI

/// Unauthenticated welcome — a native rendering of the web `/#/auth` landing
/// (`src/pages/Auth.tsx`): real circular logo, "It Starts Here / Join Now.",
/// Google/Apple → or → Create account (blue) → Sign in (outline, blue text),
/// terms, footer. Buttons open the Sign-in / Create-account sheets.
struct AuthLandingView: View {
    @State private var showLogin = false
    @State private var showSignup = false
    @State private var showCreateCompany = false
    @State private var showSocialMessage = false
    @State private var socialProvider = ""

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                // Company Account — top-right outline pill (web mobile label: "Company")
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

                // Brand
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

                // Button stack
                VStack(spacing: 12) {
                    socialButton("Sign up with Google") {
                        Image("GoogleG").resizable().scaledToFit().frame(width: 20, height: 20)
                    }
                    socialButton("Sign up with Apple") {
                        Image(systemName: "apple.logo").font(.system(size: 18)).foregroundStyle(.lokipsInk)
                    }

                    // "or" divider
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

                    // Sign in — grey border, blue text (matches web welcome)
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

                // Footer — each label opens ITS document (LegalLinks SSOT),
                // not the marketing-site root (client 2026-08-10).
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
                // Login's "Sign up" (and its social "Create account") route
                // back here: the landing already owns the Signup sheet, so
                // close Login first and open Signup on the next turn — two
                // sheets can't hand over in the same frame.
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
        // Driven by local state; survives the mid-wizard auth-phase flips
        // (signedOut → pendingEmailVerification → signedIn) because the wizard
        // asks AuthStore to HOLD phase publication while it's on screen — so
        // RootView keeps this landing (the cover's host) mounted until the
        // wizard dismisses and releases the held phase.
        .fullScreenCover(isPresented: $showCreateCompany) {
            NavigationStack { CreateCompanyView() }
        }
        .socialComingSoonAlert(provider: socialProvider,
                               isPresented: $showSocialMessage,
                               onCreateAccount: { showSignup = true })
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

// MARK: - Shared "social sign-in coming soon" alert

extension View {
    /// The ONE Google/Apple placeholder dialog, shared by the landing and the
    /// sign-in sheet exactly as the references share theirs (web renders a
    /// single `socialAuthMessage` modal for both; Android reproduces it in
    /// `AuthLandingScreen` and `LoginScreen` verbatim). The two iOS copies had
    /// drifted on both the body copy and the action set.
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
