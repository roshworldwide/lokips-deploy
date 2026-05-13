import Foundation
#if canImport(KeychainAccess)
import KeychainAccess
#endif

/// Persists the Lokips JWT in the iOS Keychain with `.afterFirstUnlock`
/// accessibility (available after first unlock, survives reboots, doesn't
/// require the device to be unlocked on every read).
///
/// Falls back to an in-memory store when KeychainAccess isn't available
/// (e.g., command-line tests).
actor TokenStore {
    static let shared = TokenStore()

    private let service = "com.lokips.ios"
    private let key = "jwt"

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
        return try? keychain.get(key)
        #else
        return memoryToken
        #endif
    }

    func write(_ token: String) async {
        #if canImport(KeychainAccess)
        try? keychain.set(token, key: key)
        #else
        memoryToken = token
        #endif
    }

    func delete() async {
        #if canImport(KeychainAccess)
        try? keychain.remove(key)
        #else
        memoryToken = nil
        #endif
    }
}
