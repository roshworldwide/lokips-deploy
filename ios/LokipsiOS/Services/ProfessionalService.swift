import Foundation

struct ProfessionalService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    func me() async throws -> MyProfessionalResponse {
        try await client.request(
            Endpoint(path: "/professional/me", method: .GET),
            as: MyProfessionalResponse.self
        )
    }

    @discardableResult
    func save(_ data: ProfessionalData) async throws -> ProfessionalData {
        try await client.request(
            Endpoint(path: "/professional/me", method: .PUT, body: data),
            as: SaveProfessionalResponse.self
        ).data
    }

    @discardableResult
    func setPublished(_ published: Bool) async throws -> Bool {
        try await client.request(
            Endpoint(path: "/professional/me/publish", method: .PUT,
                     body: PublishProfessionalBody(published: published)),
            as: PublishProfessionalResponse.self
        ).published
    }

    func uploadResume(fileData: Data, filename: String, mime: String) async throws -> ResumeUploadResponse {
        try await client.uploadMultipart(
            path: "professional/me/resume",
            fileData: fileData,
            filename: filename,
            mime: mime,
            as: ResumeUploadResponse.self
        )
    }

    func deleteResume() async throws {
        try await client.request(
            Endpoint(path: "/professional/me/resume", method: .DELETE)
        )
    }

    func byUsername(_ username: String) async throws -> PublicProfessionalResponse {
        try await client.request(
            Endpoint(path: "/professional/\(username)", method: .GET, requiresAuth: false),
            as: PublicProfessionalResponse.self
        )
    }
}
