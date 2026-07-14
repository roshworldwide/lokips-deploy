import SwiftUI

/// Top-level auth gate. Mirrors the web app's RootView:
///   bootstrapping → SplashView
///   signedOut     → AuthLandingView
///   signedIn      → MainTabView (with phone-verify / onboarding overlays)
struct RootView: View {
    @Environment(\.authStore) private var authStore

    var body: some View {
        ZStack {
            switch authStore.phase {
            case .bootstrapping:
                SplashView()
                    .transition(.opacity)

            case .signedOut:
                AuthLandingView()
                    .transition(.opacity)

            case .signedIn(let user):
                signedInRoot(user: user)
                    .transition(.opacity)
            }
        }
        .animation(.easeInOut(duration: 0.18), value: authStore.phase)
    }

    @ViewBuilder
    private func signedInRoot(user: User) -> some View {
        // Gates in web order: verify email (at signup) → onboarding → phone → app.
        if !user.emailVerified {
            EmailVerificationView()
        } else if !user.isOnboarded {
            OnboardingView()
        } else if user.mustVerifyPhone {
            PhoneVerifyView()
        } else {
            MainTabView()
        }
    }
}

#Preview("Bootstrapping") {
    RootView()
        .environment(\.authStore, AuthStore())
}
