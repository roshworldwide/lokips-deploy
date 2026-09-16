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

    /// PUT /professional/me/publish — the explicit Corporate View switch.
    ///
    /// This is the ONLY thing that makes the Corporate View control appear on
    /// a Lokips profile. The backend refuses (400) when nothing publishable is
    /// saved, so a draft can never go live by accident.
    @discardableResult
    func setPublished(_ published: Bool) async throws -> Bool {
        try await client.request(
            Endpoint(path: "/professional/me/publish", method: .PUT,
                     body: PublishProfessionalBody(published: published)),
            as: PublishProfessionalResponse.self
        ).published
    }

    /// POST /professional/me/resume — upload the resume file itself (≤ 10 MB,
    /// part name `file`), let the server extract and AI-parse it, and get the
    /// parsed data back FOR REVIEW (the server does not save it; an explicit
    /// `save` commits the edited form).
    ///
    /// PDF, DOCX, plain text and images are all accepted: a resume exported by
    /// an AI or design tool — and every scan or photo — has no text layer at
    /// all, and the server hands those straight to the model to read visually.
    /// That is the whole reason this endpoint exists instead of the clients
    /// posting text they extracted themselves.
    ///
    /// The uploaded file IS stored (the server keeps it so "Parse again" has
    /// something to re-read), alongside the filename label and a parsed-at
    /// timestamp. `deleteResume()` removes the stored file as well as the
    /// reference — it is a document full of personal data, so "Remove" has to
    /// mean removed.
    func uploadResume(fileData: Data, filename: String, mime: String) async throws -> ResumeUploadResponse {
        try await client.uploadMultipart(
            path: "professional/me/resume",
            fileData: fileData,
            filename: filename,
            mime: mime,
            as: ResumeUploadResponse.self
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
