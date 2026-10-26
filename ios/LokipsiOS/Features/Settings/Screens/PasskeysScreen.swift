import AuthenticationServices
import SwiftUI

/// C4.4's binary fields are base64url, which `JSONDecoder`'s own base64
/// decoding doesn't read.
extension Data {
    init?(base64URL s: String) {
        var b = s.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while b.count % 4 != 0 { b += "=" }
        self.init(base64Encoded: b)
    }

    var base64URL: String {
        base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}

/// A6.6. Face ID, Touch ID or the screen lock instead of a password.
///
/// The app needs `webcredentials:lokips.com` in its Associated Domains and
/// an `apple-app-site-association` on lokips.com before any of this works
/// on a device (C4.4) — neither is set up yet, which is why `passkeys` will
/// not be in the server's `supported` list and this row won't show.
struct PasskeysScreen: View {
    static let relyingParty = "lokips.com"

    @Environment(SettingsStore.self) private var store
    @State private var gate = ReauthGate()
    @State private var passkeys: [SettingsAPI.Passkey] = []
    @State private var loading = true
    @State private var busy = false
    @State private var removing: SettingsAPI.Passkey?

    var body: some View {
        SettingsScaffold(title: "Passkeys") {
            if loading && passkeys.isEmpty {
                ProgressView().padding(40)
            } else if passkeys.isEmpty {
                SettingsEmptyText(text: "Log in with Face ID, Touch ID or your screen lock instead of a password.")
            } else {
                SettingsGroupView(header: nil, footer: nil) {
                    ForEach(Array(passkeys.enumerated()), id: \.element.id) { index, passkey in
                        if index > 0 { SettingsDivider(inset: SettingsTheme.sideInset) }
                        SettingsStaticRow(title: passkey.name ?? "Passkey", subtitle: dates(passkey)) {
                            Button("Remove") { removing = passkey }
                                .font(.system(size: 15, weight: .semibold))
                                .foregroundStyle(SettingsTheme.danger)
                        }
                    }
                }
            }
            SettingsPrimaryButton(title: "Add a passkey", busy: busy) { Task { await add() } }
        }
        .task { await load() }
        .reauthSheet(gate)
        .alert("Remove this passkey?", isPresented: .constant(removing != nil)) {
            Button("Remove", role: .destructive) { Task { await remove() } }
            Button("Cancel", role: .cancel) { removing = nil }
        } message: {
            Text("You won't be able to log in with it any more.")
        }
    }

    private func dates(_ passkey: SettingsAPI.Passkey) -> String? {
        var parts: [String] = []
        if let created = SettingsFormat.day(passkey.createdAt) { parts.append("Added \(created)") }
        if let used = SettingsFormat.day(passkey.lastUsedAt) { parts.append("Last used \(used)") }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }

    private func load() async {
        loading = true
        defer { loading = false }
        passkeys = (try? await store.api.passkeys()) ?? []
    }

    private func add() async {
        busy = true
        defer { busy = false }
        await gate.run({
            // The gate is `POST /me/passkeys/options`, so the system sheet is
            // never shown for nothing (C4.1).
            let options = try await store.api.passkeyRegistrationOptions()
            guard let challenge = Data(base64URL: options.challenge),
                  let userID = Data(base64URL: options.user.id) else {
                throw SettingsError.server("bad_options")
            }
            guard let credential = try await PasskeyAuthority.shared.register(
                challenge: challenge, name: options.user.name, userID: userID
            ) else { return }   // a cancelled sheet does nothing
            _ = try await store.api.addPasskey(credential)
            await load()
            await store.refreshSummaries()
        }, onError: { _ in store.show(notice: "Couldn't save. Try again.") })
    }

    private func remove() async {
        guard let passkey = removing else { return }
        removing = nil
        await gate.run({
            try await store.api.removePasskey(id: passkey.id)
            await load()
            await store.refreshSummaries()
        }, onError: { _ in store.show(notice: "Couldn't save. Try again.") })
    }
}

/// Bridges `ASAuthorizationController`'s delegate to `async`, for both
/// registering a passkey (A6.6) and logging in with one (B9).
@MainActor
final class PasskeyAuthority: NSObject {
    static let shared = PasskeyAuthority()

    private var continuation: CheckedContinuation<ASAuthorization?, Error>?

    /// `RegistrationResponseJSON` for `POST /v1/me/passkeys`, or nil when
    /// the person dismissed the system sheet.
    func register(challenge: Data, name: String, userID: Data) async throws -> JSONValue? {
        let provider = ASAuthorizationPlatformPublicKeyCredentialProvider(
            relyingPartyIdentifier: PasskeysScreen.relyingParty)
        let request = provider.createCredentialRegistrationRequest(
            challenge: challenge, name: name, userID: userID)
        guard let authorization = try await perform([request]),
              let credential = authorization.credential
                as? ASAuthorizationPlatformPublicKeyCredentialRegistration else { return nil }
        return .object([
            "id": .string(credential.credentialID.base64URL),
            "rawId": .string(credential.credentialID.base64URL),
            "type": .string("public-key"),
            "authenticatorAttachment": .string("platform"),
            "clientExtensionResults": .object([:]),
            "response": .object([
                "clientDataJSON": .string(credential.rawClientDataJSON.base64URL),
                "attestationObject": .string((credential.rawAttestationObject ?? Data()).base64URL),
            ]),
        ])
    }

    /// `AuthenticationResponseJSON` for `POST /v1/auth/passkey` (B9).
    func assert(challenge: Data) async throws -> JSONValue? {
        let provider = ASAuthorizationPlatformPublicKeyCredentialProvider(
            relyingPartyIdentifier: PasskeysScreen.relyingParty)
        let request = provider.createCredentialAssertionRequest(challenge: challenge)
        guard let authorization = try await perform([request]),
              let credential = authorization.credential
                as? ASAuthorizationPlatformPublicKeyCredentialAssertion else { return nil }
        return .object([
            "id": .string(credential.credentialID.base64URL),
            "rawId": .string(credential.credentialID.base64URL),
            "type": .string("public-key"),
            "authenticatorAttachment": .string("platform"),
            "clientExtensionResults": .object([:]),
            "response": .object([
                "clientDataJSON": .string(credential.rawClientDataJSON.base64URL),
                "authenticatorData": .string(credential.rawAuthenticatorData.base64URL),
                "signature": .string(credential.signature.base64URL),
                "userHandle": .string((credential.userID ?? Data()).base64URL),
            ]),
        ])
    }

    private func perform(_ requests: [ASAuthorizationRequest]) async throws -> ASAuthorization? {
        let controller = ASAuthorizationController(authorizationRequests: requests)
        controller.delegate = self
        controller.presentationContextProvider = self
        return try await withCheckedThrowingContinuation { continuation in
            self.continuation = continuation
            controller.performRequests()
        }
    }

    private func finish(_ result: Result<ASAuthorization?, Error>) {
        let continuation = self.continuation
        self.continuation = nil
        continuation?.resume(with: result)
    }
}

extension PasskeyAuthority: ASAuthorizationControllerDelegate {
    nonisolated func authorizationController(controller: ASAuthorizationController,
                                             didCompleteWithAuthorization authorization: ASAuthorization) {
        Task { @MainActor in finish(.success(authorization)) }
    }

    nonisolated func authorizationController(controller: ASAuthorizationController,
                                             didCompleteWithError error: Error) {
        let cancelled = (error as? ASAuthorizationError)?.code == .canceled
        Task { @MainActor in finish(cancelled ? .success(nil) : .failure(error)) }
    }
}

extension PasskeyAuthority: ASAuthorizationControllerPresentationContextProviding {
    nonisolated func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        MainActor.assumeIsolated {
            UIApplication.shared.connectedScenes
                .compactMap { $0 as? UIWindowScene }
                .first { $0.activationState == .foregroundActive }?
                .keyWindow ?? ASPresentationAnchor()
        }
    }
}
