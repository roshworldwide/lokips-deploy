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
        // Phase-4 parity: onboarding gate, then phone-verify gate, then app.
        if !user.isOnboarded {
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
