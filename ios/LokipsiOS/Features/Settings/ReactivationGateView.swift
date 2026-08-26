import SwiftUI

/// Shown straight after login when the account is deactivated or inside its
/// deletion grace period (client spec 2026-08-24, Flow 3).
///
/// The user is genuinely signed in at this point — that is what lets them
/// restore — so this is a full-screen gate over the app rather than part of
/// the login form: nothing else is reachable until they choose.
struct ReactivationGateView: View {
    let status: AccountService.Status
    /// Restored successfully — the host drops the gate and continues.
    let onRestored: () -> Void
    /// "Log out and keep it deactivated."
    let onLogOut: () -> Void

    @State private var busy = false
    @State private var error: String?

    private let service = AccountService()
    private var isPendingDeletion: Bool { status.status == "pending_deletion" }

    var body: some View {
        ZStack {
            Color.black.opacity(0.85).ignoresSafeArea()
            VStack(spacing: 0) {
                Image(systemName: isPendingDeletion ? "clock.badge.exclamationmark.fill" : "hand.wave.fill")
                    .font(.system(size: 44))
                    .foregroundStyle(isPendingDeletion ? Color.lokipsError : Color.lokipsBlue)
                    .padding(.bottom, 12)

                Text("Welcome back!")
                    .font(LokipsFont.sans(22, .bold))
                    .foregroundStyle(.lokipsInk)
                    .padding(.bottom, 8)

                if isPendingDeletion {
                    Text("Your account is scheduled for permanent deletion on:")
                        .font(LokipsFont.sans(14))
                        .foregroundStyle(.lokipsMuted)
                        .multilineTextAlignment(.center)
                    Text(status.deletionScheduledAt.map { AccountDateFormat.long(fromUnixMs: $0) } ?? "—")
                        .font(LokipsFont.sans(18, .bold))
                        .foregroundStyle(Color.lokipsError)
                        .padding(.top, 8)
                    if let days = status.daysRemaining {
                        Text(days == 1 ? "1 day remaining" : "\(days) days remaining")
                            .font(LokipsFont.sans(13))
                            .foregroundStyle(.lokipsMuted)
                            .padding(.top, 4)
                    }
                } else {
                    Text(status.deactivatedAt.map {
                        "Your account was deactivated on \(AccountDateFormat.long(fromUnixMs: $0)). Would you like to restore it?"
                    } ?? "Your account is deactivated. Would you like to restore it?")
                        .font(LokipsFont.sans(14))
                        .foregroundStyle(.lokipsMuted)
                        .multilineTextAlignment(.center)
                }

                if let error {
                    Text(error)
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsError)
                        .padding(.top, 12)
                }

                Button {
                    Task { await restore() }
                } label: {
                    Group {
                        if busy { ProgressView().tint(.white) }
                        else {
                            Text(isPendingDeletion ? "Cancel Deletion & Restore Account" : "Reactivate My Account")
                                .font(LokipsFont.sans(15, .bold))
                        }
                    }
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity, minHeight: 48)
                    .background(isPendingDeletion ? Color.lokipsSuccess : Color.lokipsBlue)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                }
                .buttonStyle(.plain)
                .disabled(busy)
                .padding(.top, 20)

                Button(action: onLogOut) {
                    Text("Log Out (Keep account deactivated)")
                        .font(LokipsFont.sans(13, .semibold))
                        .foregroundStyle(.lokipsInk)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
                }
                .buttonStyle(.plain)
                .padding(.top, 10)
            }
            .padding(28)
            .frame(maxWidth: 440)
            .background(Color.lokipsSurface)
            .clipShape(RoundedRectangle(cornerRadius: 16))
            .padding(20)
        }
    }

    private func restore() async {
        busy = true
        defer { busy = false }
        error = nil
        do {
            // Both endpoints land on the same restore server-side; calling the
            // one that matches the state keeps the audit trail accurate.
            if isPendingDeletion {
                try await service.cancelDeletion()
            } else {
                try await service.reactivate()
            }
            ToastCenter.shared.show("Welcome back! Your account is fully restored.",
                                    systemImage: "checkmark.circle.fill", tint: .lokipsSuccess)
            onRestored()
        } catch let err as APIError {
            error = err.errorDescription ?? "Couldn't restore your account. Please try again."
        } catch {
            self.error = "Couldn't restore your account. Please try again."
        }
    }
}

/// Long-form dates for the lifecycle copy ("26 September 2026").
enum AccountDateFormat {
    static func long(fromUnixMs ms: Int64) -> String {
        let f = DateFormatter()
        f.dateFormat = "d MMMM yyyy"
        return f.string(from: Date(timeIntervalSince1970: Double(ms) / 1000))
    }
}
