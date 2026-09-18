import Foundation

struct CompanyService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    func create(_ payload: CreateCompanyPayload) async throws -> Company {
        let env = try await client.request(
            Endpoint(path: "/companies", method: .POST, body: payload),
            as: CompanyEnvelope.self
        )
        return env.company
    }

    func mine() async throws -> [Company] {
        struct R: Decodable { let companies: [Company] }
        let r = try await client.request(
            Endpoint(path: "/companies/mine", method: .GET),
            as: R.self
        )
        return r.companies
    }

    func fetch(_ id: String) async throws -> Company {
        let env = try await client.request(
            Endpoint(path: "/companies/\(id)", method: .GET, requiresAuth: false),
            as: CompanyEnvelope.self
        )
        return env.company
    }

    func update(_ id: String, _ payload: UpdateCompanyPayload) async throws -> Company {
        let env = try await client.request(
            Endpoint(path: "/companies/\(id)", method: .PATCH, body: payload),
            as: CompanyEnvelope.self
        )
        return env.company
    }
}
