import Foundation

struct ServicesService {
    let client: HTTPClient
    init(client: HTTPClient = .shared) { self.client = client }

    func book(serviceId: String, form: [String: String]) async throws {
        struct Body: Encodable { let serviceId: String; let form: [String: String] }
        struct Ack: Decodable {}
        _ = try await client.request(
            Endpoint(path: "/services/bookings", method: .POST, body: Body(serviceId: serviceId, form: form)),
            as: Ack.self
        )
    }
}
