import DeviceCheck
import Foundation

enum ReferDeviceCheck {
    /// Call after every sign-in, and on launch when signed in. It sends the token once per account.
    static func registerIfNeeded(userId: String, api: ReferAPI) async {
        let key = "refer.deviceRegistered.\(userId)"
        guard !UserDefaults.standard.bool(forKey: key) else { return }
        guard DCDevice.current.isSupported else { return }       // false on the Simulator
        do {
            let token = try await DCDevice.current.generateToken()
            try await api.registerDevice(deviceCheckToken: token.base64EncodedString())
            UserDefaults.standard.set(true, forKey: key)
        } catch {
            // Try again on the next launch. Never show an error for this.
        }
    }
}
