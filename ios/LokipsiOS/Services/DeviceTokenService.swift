import Foundation

struct DeviceTokenService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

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
