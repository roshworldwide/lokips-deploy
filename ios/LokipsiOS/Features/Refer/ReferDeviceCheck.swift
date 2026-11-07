import CryptoKit
import DeviceCheck
import Foundation
import KeychainAccess

/// The phone, for "Extra accounts made on the same phone don't count" (C2).
///
/// The pack sends a DeviceCheck token, but the server has no Apple DeviceCheck key to verify one with, and refuses
/// the field. Until it does, this is an id kept in the keychain, which outlives deleting the app, sent as a hash.
/// That stops ordinary repeat sign-ups. It doesn't stop someone who alters the app, as DeviceCheck would.
enum ReferDeviceCheck {
    private static let salt = "lokips.refer.v1"

    /// Call after every sign-in, and on launch when signed in. It sends once per account.
    static func registerIfNeeded(userId: String, api: ReferAPI) async {
        let key = "refer.deviceRegistered.\(userId)"
        guard !UserDefaults.standard.bool(forKey: key) else { return }
        guard DCDevice.current.isSupported else { return }       // false on the Simulator
        do {
            try await api.registerDevice(deviceHash: deviceHash())
            UserDefaults.standard.set(true, forKey: key)
        } catch {
            // Try again on the next launch. Never show an error for this.
        }
    }

    static func deviceHash() -> String {
        let keychain = Keychain(service: "com.lokips.ios.refer-device")
            .accessibility(.afterFirstUnlockThisDeviceOnly)
        let id: String
        if let stored = try? keychain.get("id") {
            id = stored
        } else {
            id = UUID().uuidString
            try? keychain.set(id, key: "id")
        }
        return hash(id)
    }

    static func hash(_ id: String) -> String {
        SHA256.hash(data: Data((id + salt).utf8)).map { String(format: "%02x", $0) }.joined()
    }
}
