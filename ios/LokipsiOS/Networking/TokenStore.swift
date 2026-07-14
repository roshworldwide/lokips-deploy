import Foundation
#if canImport(KeychainAccess)
import KeychainAccess
#endif

/// Persists the Lokips JWT in the iOS Keychain (`.afterFirstUnlock`).
///
/// Keychain requires the app to carry an `application-identifier` entitlement,
/// which is present in any signed build (TestFlight / App Store / a dev build
/// with a team). Unsigned/ad-hoc simulator builds have **no** entitlements, so
/// Keychain returns `errSecMissingEntitlement (-34018)` and the token can't be
/// saved — which silently logged users out on the next authed request. To keep
/// dev sign-in working we fall back to `UserDefaults` whenever the Keychain is
/// unavailable; signed builds always use the Keychain and never touch the
/// fallback.
actor TokenStore {
    static let shared = TokenStore()

    private let service = "com.lokips.ios"
    private let key = "jwt"
    private let fallbackKey = "lokips.jwt.fallback"
    private let defaults = UserDefaults.standard

    #if canImport(KeychainAccess)
    private let keychain: Keychain

    init() {
        self.keychain = Keychain(service: service)
            .accessibility(.afterFirstUnlock)
            .synchronizable(false)
    }
    #else
    private var memoryToken: String?
    init() {}
    #endif

    func read() async -> String? {
        #if canImport(KeychainAccess)
        if let token = try? keychain.get(key), !token.isEmpty { return token }
        return defaults.string(forKey: fallbackKey)   // Keychain unavailable
        #else
        return memoryToken
        #endif
    }

    func write(_ token: String) async {
        #if canImport(KeychainAccess)
        do {
            try keychain.set(token, key: key)
            defaults.removeObject(forKey: fallbackKey)
        } catch {
            // Keychain denied (unsigned build) — persist so sign-in survives.
            defaults.set(token, forKey: fallbackKey)
        }
        #else
        memoryToken = token
        #endif
    }

    func delete() async {
        #if canImport(KeychainAccess)
        try? keychain.remove(key)
        defaults.removeObject(forKey: fallbackKey)
        #else
        memoryToken = nil
        #endif
    }
}
