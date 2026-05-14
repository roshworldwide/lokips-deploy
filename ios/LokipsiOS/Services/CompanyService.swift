import Foundation

struct CompanyService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    /// POST /companies. Backend enforces unique name (returns 409 Conflict).
    func create(_ payload: CreateCompanyPayload) async throws -> Company {
        let env = try await client.request(
            Endpoint(path: "/companies", method: .POST, body: payload),
            as: CompanyEnvelope.self
        )
        return env.company
    }

    /// GET /companies/:id — public.
    func fetch(_ id: String) async throws -> Company {
        let env = try await client.request(
            Endpoint(path: "/companies/\(id)", method: .GET, requiresAuth: false),
            as: CompanyEnvelope.self
        )
        return env.company
    }

    /// PATCH /companies/:id — owner only.
    func update(_ id: String, _ payload: UpdateCompanyPayload) async throws -> Company {
        let env = try await client.request(
            Endpoint(path: "/companies/\(id)", method: .PATCH, body: payload),
            as: CompanyEnvelope.self
        )
        return env.company
    }
}
