import Foundation
#if canImport(KeychainAccess)
import KeychainAccess
#endif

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
        return defaults.string(forKey: fallbackKey)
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
            defaults.set(token, forKey: fallbackKey)
        }
        #else
        memoryToken = token
        #endif
    }

    /// Deletes the stored token only while it is still `token`: a request
    /// turned down after an account switch carried the account left's token,
    /// and the one stored now (the account switched to) must stay. True when
    /// it was the stored one.
    @discardableResult
    func deleteIfCurrent(_ token: String) async -> Bool {
        guard await read() == token else { return false }
        await delete()
        return true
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
