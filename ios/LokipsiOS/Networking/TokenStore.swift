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

    func delete() async {
        #if canImport(KeychainAccess)
        try? keychain.remove(key)
        defaults.removeObject(forKey: fallbackKey)
        #else
        memoryToken = nil
        #endif
    }
}
