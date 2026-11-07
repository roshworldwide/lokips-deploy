import SwiftUI

struct RootView: View {
    @Environment(\.authStore) private var authStore
    private let updateGate = AppUpdateGate.shared

    private enum CompanySetup: Equatable {
        case unknown
        case needed
        case satisfied
        case skipped(String)
    }

    @State private var companySetup: CompanySetup = .unknown

    private let companyService = CompanyService()

    var body: some View {
        ZStack {
            // An out-of-date app outranks everything, maintenance included:
            // every update is mandatory (`AppUpdateGate`).
            if updateGate.isRequired {
                UpdateRequiredView(storeURL: updateGate.storeURL)
                    .transition(.opacity)
            // Maintenance outranks every phase — signed in, signed out, mid
            // bootstrap, mid auth flow. The backend said it is down, so there
            // is nothing behind this worth showing.
            } else if authStore.isMaintenance {
                MaintenanceView()
                    .transition(.opacity)
            } else {
                switch authStore.phase {
                case .bootstrapping:
                    SplashView()
                        .transition(.opacity)

                case .signedOut:
                    AuthLandingView()
                        .transition(.opacity)

                case .pendingEmailVerification:
                    EmailVerificationView()
                        .transition(.opacity)

                case .signedIn(let user):
                    signedInRoot(user: user)
                        .transition(.opacity)
                }
            }
        }
        .overlay(alignment: .top) { ToastHost() }
        .onOpenURL { url in openLink(url) }
        .animation(.easeInOut(duration: 0.18), value: authStore.phase)
        .animation(.easeInOut(duration: 0.18), value: authStore.isMaintenance)
        .animation(.easeInOut(duration: 0.18), value: updateGate.isRequired)
        .task(id: companyGateKey) { await resolveCompanySetup() }
    }

    /// The app's `.onOpenURL`, up here because this view is always on screen, even under
    /// the splash when a link launches the app. The link waits in `DeepLink.pending` until
    /// the landing page or `MainTabView` takes it.
    private func openLink(_ url: URL) {
        switch authStore.phase {
        case .bootstrapping, .signedIn:
            DeepLink.pending = url
            NotificationCenter.default.post(name: .lokipsOpenLink, object: nil)
        case .signedOut, .pendingEmailVerification:
            // Only an invite means anything signed out (A14).
            if ReferFeatureFlags.isOn, let code = ReferInviteLink.code(from: url) {
                ReferInviteLink.pendingCode = code
            }
        }
    }

    private var companyGateKey: String {
        guard let user = authStore.user else { return "none" }
        return "\(user.id)|\(user.type.rawValue)|\(user.emailVerified)|\(authStore.isAuthFlowHeld)"
    }

    @ViewBuilder
    private func signedInRoot(user: User) -> some View {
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
            companyGate(user: user)
        } else if !user.isOnboarded {
            OnboardingView()
        } else {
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
                    isCompletingRegistration: true,
                    onExit: { companySetup = .skipped(user.id) },
                    onCreated: { _ in companySetup = .satisfied }
                )
            }
        default:
            SplashView()
        }
    }

    private func resolveCompanySetup() async {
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
