import SwiftUI

/// Initial unauthenticated screen. Mirrors the web `/#/auth` "It Starts Here"
/// landing — logo + tagline + Sign In / Create Account buttons.
struct AuthLandingView: View {
    @State private var showLogin = false
    @State private var showSignup = false

    var body: some View {
        VStack(spacing: 0) {
            Spacer()

            // Logo + wordmark
            VStack(spacing: 12) {
                Image("Lokips-Logo")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 80, height: 80)
                    .clipShape(RoundedRectangle(cornerRadius: 20))
                Text("Lokips")
                    .font(.system(size: 22, weight: .semibold))
            }
            .padding(.bottom, 32)

            // Tagline
            VStack(spacing: 12) {
                Text("It Starts Here")
                    .font(.system(size: 40, weight: .heavy))
                    .multilineTextAlignment(.center)
                Text("Join Now.")
                    .font(.system(size: 22, weight: .bold))
                    .foregroundStyle(.secondary)
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 48)

            Spacer()

            // CTA buttons
            VStack(spacing: 12) {
                Button {
                    showSignup = true
                } label: {
                    Text("Create account")
                        .font(.system(size: 16, weight: .bold))
                        .frame(maxWidth: .infinity)
                        .frame(height: 52)
                        .background(Color(.label))
                        .foregroundStyle(Color(.systemBackground))
                        .clipShape(Capsule())
                }

                Button {
                    showLogin = true
                } label: {
                    Text("Sign in")
                        .font(.system(size: 16, weight: .bold))
                        .frame(maxWidth: .infinity)
                        .frame(height: 52)
                        .overlay(
                            Capsule().stroke(Color(.separator), lineWidth: 1)
                        )
                }
                .foregroundStyle(Color(.label))

                Text("By signing up, you agree to our Terms and Privacy Policy.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .padding(.top, 8)
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 24)
        }
        .background(Color(.systemBackground).ignoresSafeArea())
        .sheet(isPresented: $showLogin) {
            NavigationStack { LoginView() }
        }
        .sheet(isPresented: $showSignup) {
            NavigationStack { SignupView() }
        }
    }
}

#Preview {
    AuthLandingView()
}
