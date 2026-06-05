import Foundation

/// Talks to the new backend endpoints `POST /devices/register` and
/// `/devices/unregister`. Used by `PushTokenStore` when APNs hands us a
/// fresh device token (on first launch + on token rotation).
struct DeviceTokenService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    /// Tell the server "this user has this device on iOS". Idempotent —
    /// backend uses INSERT OR REPLACE keyed on (user_id, apns_token).
    func register(apnsToken: String) async throws {
        struct Body: Encodable {
            let apnsToken: String
            let platform: String
        }
        try await client.request(
            Endpoint(
                path: "/devices/register",
                method: .POST,
                body: Body(apnsToken: apnsToken, platform: "ios")
            )
        )
    }

    /// Called on sign-out so we don't keep sending pushes to a phone whose
    /// user has logged out.
    func unregister(apnsToken: String) async throws {
        struct Body: Encodable { let apnsToken: String }
        try await client.request(
            Endpoint(
                path: "/devices/unregister",
                method: .POST,
                body: Body(apnsToken: apnsToken)
            )
        )
    }
}
