import SwiftUI

/// Top-level auth gate. Mirrors the web app's RootView:
///   bootstrapping → SplashView
///   signedOut     → AuthLandingView
///   signedIn      → MainTabView (with phone-verify / onboarding overlays)
struct RootView: View {
    @Environment(\.authStore) private var authStore

    /// Whether a `company`-type account still owes us its company profile —
    /// resolved per signed-in account via `GET /companies/mine`.
    private enum CompanySetup: Equatable {
        case unknown
        case needed
        case satisfied
        /// The user stepped out of the wizard for this launch (the draft
        /// survives, so the gate returns next launch). Carries the account it
        /// applies to, so switching accounts doesn't inherit the skip.
        case skipped(String)
    }

    @State private var companySetup: CompanySetup = .unknown

    private let companyService = CompanyService()

    var body: some View {
        ZStack {
            switch authStore.phase {
            case .bootstrapping:
                SplashView()
                    .transition(.opacity)

            case .signedOut:
                AuthLandingView()
                    .transition(.opacity)

            // Signup accepted, awaiting the emailed code — the account doesn't
            // exist yet, so this renders OUTSIDE the signed-in gates.
            case .pendingEmailVerification:
                EmailVerificationView()
                    .transition(.opacity)

            case .signedIn(let user):
                signedInRoot(user: user)
                    .transition(.opacity)
            }
        }
        // Toasts live at the ROOT, not inside the signed-in tab shell: splash,
        // the auth landing, email verification, onboarding and the
        // company-registration wizard all fire them, and mounting the host in
        // MainTabView silently dropped every one of those (Android puts
        // `ToastHost` in the outermost Box — `LokipsApp.kt:53-75`).
        .overlay(alignment: .top) { ToastHost() }
        .animation(.easeInOut(duration: 0.18), value: authStore.phase)
        // Keyed on the ACCOUNT, and attached to the stable container rather than
        // to the gate it feeds: hanging it off the conditional branch would let
        // the verdict re-trigger its own lookup.
        .task(id: companyGateKey) { await resolveCompanySetup() }
    }

    /// Changes when the account changes, and when a wizard releases its hold on
    /// the auth flow (which is when the answer can have changed).
    private var companyGateKey: String {
        guard let user = authStore.user else { return "none" }
        return "\(user.id)|\(user.type.rawValue)|\(user.emailVerified)|\(authStore.isAuthFlowHeld)"
    }

    @ViewBuilder
    private func signedInRoot(user: User) -> some View {
        // Gates in web order: reactivation → verify email (at signup) → finish
        // the company registration → onboarding → app.
        //
        // Reactivation comes FIRST: a deactivated or pending-deletion account
        // signs in successfully (that is what lets them restore it), so without
        // this gate they would land in an app where their own content is
        // hidden from everyone (client spec 2026-08-24, Flow 3).
        if user.status != "active" {
            ReactivationGateView(
                status: AccountService.Status(
                    status: user.status,
                    deactivatedAt: user.deactivatedAt,
                    deletionScheduledAt: user.deletionScheduledAt
                ),
                onRestored: { Task { await authStore.refreshMe() } },
                onLogOut: { Task { await authStore.signOut() } }
            )
        } else if !user.emailVerified {
            EmailVerificationView()
        } else if user.type == .company, companySetupBlocks {
            // Email verification is what REGISTERS the account, so a company
            // account owning no company is a half-finished registration: it has
            // to land back on the remaining wizard steps instead of in the app
            // with no company (client 2026-08-11) — including after the app was
            // killed mid-registration.
            companyGate(user: user)
        } else if !user.isOnboarded {
            OnboardingView()
        } else {
            // Phone verification temporarily disabled — users go straight to the
            // app (matches Android `LokipsApp`). Still available voluntarily from
            // Settings → Account → Verify. Re-enable by restoring:
            //   } else if user.mustVerifyPhone {
            //       PhoneVerifyView()
            //
            // `.id(user.id)`: a DIFFERENT account gets a completely fresh view
            // tree. Without it, MainTabView keeps its identity across an
            // account switch, so every screen's local "already loaded" guard,
            // scroll position and tab selection survive — and User B keeps
            // rendering User A's feed even after the stores are reset
            // (client 2026-08-18, issue 1). Remounting also re-runs every
            // `.task`, so each screen re-fetches for the new account against
            // the freshly-reset stores.
            MainTabView()
                .id(user.id)
        }
    }

    private var companySetupBlocks: Bool {
        switch companySetup {
        case .unknown, .needed: return true
        case .satisfied, .skipped: return false
        }
    }

    @ViewBuilder
    private func companyGate(user: User) -> some View {
        switch companySetup {
        case .needed:
            NavigationStack {
                CreateCompanyView(
                    resumeDraft: CompanyWizardDraftStore.resumable(for: user.id),
                    // Android's `CompanyWizardMode.COMPLETE_REGISTRATION`: the
                    // account is already registered and verified, so only the
                    // profile half of the wizard is left. Passed explicitly
                    // rather than inferred from the draft — the draft is nil
                    // when verification finished on another device.
                    isCompletingRegistration: true,
                    // Escape hatch: the wizard's ✕ has nothing to dismiss here,
                    // so let it through to the app for this launch rather than
                    // trapping the account behind an unfinishable form.
                    onExit: { companySetup = .skipped(user.id) },
                    onCreated: { _ in companySetup = .satisfied }
                )
            }
        default:
            // One `/companies/mine` round trip. The splash beats flashing the
            // app for a moment before bouncing into the wizard.
            SplashView()
        }
    }

    /// A company account with at least one company is done. Anything else —
    /// including a failed lookup — leaves the app reachable: a flaky network
    /// must never trap a signed-in user behind the wizard.
    private func resolveCompanySetup() async {
        // A held auth flow means a create-company wizard is mid-registration
        // (it defers the phase flips it causes); it owns the outcome until it
        // releases, and the key change on release re-runs this.
        guard !authStore.isAuthFlowHeld else { return }
        guard let user = authStore.user, user.type == .company, user.emailVerified else {
            companySetup = .satisfied
            return
        }
        if case .skipped(let skippedFor) = companySetup, skippedFor == user.id { return }
        companySetup = .unknown
        do {
            let mine = try await companyService.mine()
            companySetup = mine.isEmpty ? .needed : .satisfied
        } catch {
            companySetup = .satisfied
        }
    }
}

#Preview("Bootstrapping") {
    RootView()
        .environment(\.authStore, AuthStore())
}
