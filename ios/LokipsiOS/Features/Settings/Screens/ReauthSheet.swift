import SwiftUI

/// A6.3 "Confirm it's you". Shown whenever the server answers
/// `401 reauth_required` (C4.1) before a sensitive action (A1.8).
///
/// Nothing typed here is logged, tracked or stored. The password lives in
/// `@State` for as long as the sheet is on screen and goes with the request.
struct ReauthSheet: View {
    /// Called once the server has confirmed. The caller retries its action.
    let onConfirmed: () -> Void

    @Environment(\.dismiss) private var dismiss
    @Environment(SettingsStore.self) private var store
    @Environment(\.authStore) private var authStore

    @State private var password = ""
    @State private var code = ""
    @State private var usingBackupCode = false
    @State private var step: Step = .password
    @State private var busy = false
    @State private var error: String?

    private enum Step { case password, twoStep }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: SettingsTheme.sectionSpacing) {
                    SettingsIntro(text: step == .password
                                  ? "Enter your password to continue."
                                  : (usingBackupCode
                                     ? "Enter one of your backup codes."
                                     : "Enter the 6-digit code from your authenticator app."))
                    SettingsGroupView(header: nil, footer: nil) {
                        if step == .password {
                            SettingsField(label: "Password", error: error) {
                                SecureField("", text: $password)
                                    .textContentType(.password)
                                    .submitLabel(.continue)
                                    .onSubmit { Task { await confirmPassword() } }
                            }
                        } else {
                            SettingsField(label: usingBackupCode ? "Backup code" : "Code", error: error) {
                                TextField("", text: $code)
                                    .textContentType(usingBackupCode ? .none : .oneTimeCode)
                                    .keyboardType(usingBackupCode ? .asciiCapable : .numberPad)
                                    .textInputAutocapitalization(.never)
                                    .autocorrectionDisabled()
                            }
                        }
                    }
                    SettingsPrimaryButton(title: "Continue", busy: busy, enabled: canContinue) {
                        Task { step == .password ? await confirmPassword() : await confirmCode() }
                    }
                    if step == .twoStep {
                        Button(usingBackupCode ? "Use your authenticator app" : "Use a backup code") {
                            usingBackupCode.toggle()
                            code = ""
                            error = nil
                        }
                        .font(.system(size: 15))
                        .foregroundStyle(SettingsTheme.accentText)
                    }
                }
                .padding(.vertical, 16)
            }
            .background(SettingsTheme.pageBackground)
            .navigationTitle("Confirm it's you")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button("Cancel") { dismiss() } }
            }
        }
    }

    private var canContinue: Bool {
        step == .password ? !password.isEmpty : !code.isEmpty
    }

    private func confirmPassword() async {
        busy = true
        error = nil
        defer { busy = false }
        do {
            let answer = try await store.api.reauth(password: password)
            password = ""
            if answer.challenge == "two_step" {
                step = .twoStep
            } else {
                finish()
            }
        } catch SettingsError.wrongSecret {
            error = "That password isn't right."
        } catch SettingsError.locked {
            error = "Too many attempts. Try again in 15 minutes."
        } catch {
            self.error = "Couldn't save. Try again."
        }
    }

    private func confirmCode() async {
        busy = true
        error = nil
        defer { busy = false }
        do {
            _ = try await store.api.reauth(totp: usingBackupCode ? nil : code,
                                           backupCode: usingBackupCode ? code : nil)
            code = ""
            finish()
        } catch SettingsError.wrongSecret {
            error = "That code didn't work."
        } catch SettingsError.locked {
            error = "Too many attempts. Try again in 15 minutes."
        } catch {
            self.error = "Couldn't save. Try again."
        }
    }

    private func finish() {
        dismiss()
        onConfirmed()
    }
}

/// Wraps a screen's work in A6.3: run it, and if the server asks for the
/// password, show the sheet and run it again afterwards.
@MainActor
@Observable
final class ReauthGate {
    private(set) var isShowing = false
    private var retry: (() async -> Void)?

    var sheetBinding: Bool {
        get { isShowing }
        set { isShowing = newValue }
    }

    /// Runs `work`. If it throws `reauthRequired`, puts the sheet up and
    /// keeps `work` to run again once the password is confirmed.
    func run(_ work: @escaping () async throws -> Void, onError: @escaping (Error) -> Void) async {
        do {
            try await work()
        } catch SettingsError.reauthRequired {
            retry = { [weak self] in
                guard let self else { return }
                await self.run(work, onError: onError)
            }
            isShowing = true
        } catch {
            onError(error)
        }
    }

    func confirmed() {
        isShowing = false
        let again = retry
        retry = nil
        Task { await again?() }
    }
}

extension View {
    /// The sheet every A6 screen attaches once.
    func reauthSheet(_ gate: ReauthGate) -> some View {
        modifier(ReauthSheetModifier(gate: gate))
    }
}

private struct ReauthSheetModifier: ViewModifier {
    @Bindable var gate: ReauthGate
    /// Read here and handed to the sheet: `ReauthSheet` reads the store
    /// itself, and a sheet is hosted outside the view that presented it.
    /// Without this, "Confirm it's you" crashed on the way up.
    @Environment(SettingsStore.self) private var store

    func body(content: Content) -> some View {
        content.sheet(isPresented: $gate.sheetBinding) {
            ReauthSheet { gate.confirmed() }
                .environment(store)
        }
    }
}
