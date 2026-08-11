import Foundation

/// `/professional/*` — structured professional details behind each user's
/// Corporate View page and the "Professional Details" section of Edit Profile.
/// Mirrors `backend/src/routes/professional.routes.ts`.
struct ProfessionalService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    /// GET /professional/me — the viewer's own details (always readable).
    func me() async throws -> MyProfessionalResponse {
        try await client.request(
            Endpoint(path: "/professional/me", method: .GET),
            as: MyProfessionalResponse.self
        )
    }

    /// PUT /professional/me — replace the whole structured document.
    @discardableResult
    func save(_ data: ProfessionalData) async throws -> ProfessionalData {
        try await client.request(
            Endpoint(path: "/professional/me", method: .PUT, body: data),
            as: SaveProfessionalResponse.self
        ).data
    }

    /// POST /professional/me/resume — upload a PDF resume (≤ 10 MB, part name
    /// `file`), AI-parse it, and get the parsed data back FOR REVIEW (the
    /// server does not save it; an explicit `save` commits the edited form).
    func uploadResume(pdfData: Data, filename: String) async throws -> ResumeUploadResponse {
        try await client.uploadMultipart(
            path: "professional/me/resume",
            fileData: pdfData,
            filename: filename,
            mime: "application/pdf",
            as: ResumeUploadResponse.self
        )
    }

    /// POST /professional/me/resume/reparse — re-run parsing on the already-
    /// uploaded resume ("Parse Resume Again").
    func reparseResume() async throws -> ResumeReparseResponse {
        try await client.request(
            Endpoint(path: "/professional/me/resume/reparse", method: .POST),
            as: ResumeReparseResponse.self
        )
    }

    /// DELETE /professional/me/resume — drop the stored resume reference.
    func deleteResume() async throws {
        try await client.request(
            Endpoint(path: "/professional/me/resume", method: .DELETE)
        )
    }

    /// GET /professional/:username — public read for Corporate View.
    /// Respects blocks (404 when the owner blocked the viewer).
    func byUsername(_ username: String) async throws -> PublicProfessionalResponse {
        try await client.request(
            Endpoint(path: "/professional/\(username)", method: .GET, requiresAuth: false),
            as: PublicProfessionalResponse.self
        )
    }
}
