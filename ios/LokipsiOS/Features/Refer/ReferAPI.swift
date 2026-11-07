import Foundation

protocol ReferAPI: Sendable {
    func hub() async throws -> ReferHub
    func joining() async throws -> JoiningGift
    func diwali() async throws -> DiwaliGift
    func claim(_ campaign: ReferCampaign, idempotencyKey: UUID) async throws -> ReferClaim
    func invite(code: String) async throws -> ReferInviter
    func registerDevice(deviceCheckToken: String) async throws
}

/// The real API, over the app's `HTTPClient`: its session, base URL (`/api/v1`) and version headers.
///
/// Two things differ from the pack, because the live server does (`backend/src/routes/refer.routes.ts`):
/// - `POST /refer/device` is `.strict()` and has no `deviceCheckToken`, so sending one is a 400 every time.
///   It takes `platform` alone; see `docs/refer-backend-todo.md`.
/// - An unknown invite answers `404 { code: "NotFound" }`, not `invite_not_found`, so 404 is mapped here.
struct HTTPReferAPI: ReferAPI {
    var client: HTTPClient = .shared

    func hub() async throws -> ReferHub {
        try await mappingErrors { try await client.request(Endpoint(path: "/refer", method: .GET), as: ReferHub.self) }
    }

    func joining() async throws -> JoiningGift {
        try await mappingErrors { try await client.request(Endpoint(path: "/refer/joining", method: .GET), as: JoiningGift.self) }
    }

    func diwali() async throws -> DiwaliGift {
        try await mappingErrors { try await client.request(Endpoint(path: "/refer/diwali", method: .GET), as: DiwaliGift.self) }
    }

    func claim(_ campaign: ReferCampaign, idempotencyKey: UUID) async throws -> ReferClaim {
        try await mappingErrors {
            try await client.request(
                Endpoint(
                    path: "/refer/\(campaign.rawValue)/claim",
                    method: .POST,
                    body: EmptyBody(),
                    extraHeaders: ["Idempotency-Key": idempotencyKey.uuidString]
                ),
                as: ReferClaim.self
            )
        }
    }

    func invite(code: String) async throws -> ReferInviter {
        // Codes are only letters and digits (C3), so nothing needs encoding.
        guard code.range(of: "^[a-z0-9]{4,16}$", options: .regularExpression) != nil else {
            throw ReferAPIError(code: "invite_not_found", message: "This invite code isn't valid.")
        }
        do {
            return try await client.request(
                Endpoint(path: "/invites/\(code)", method: .GET, requiresAuth: false),
                as: ReferInviter.self
            )
        } catch APIError.notFound {
            throw ReferAPIError(code: "invite_not_found", message: "This invite code isn't valid.")
        } catch let error as APIError {
            throw Self.mapped(error)
        }
    }

    func registerDevice(deviceCheckToken: String) async throws {
        _ = try await client.request(
            Endpoint(path: "/refer/device", method: .POST, body: ["platform": "ios"]),
            as: EmptyResponse.self
        )
    }

    private func mappingErrors<T>(_ call: () async throws -> T) async throws -> T {
        do {
            return try await call()
        } catch let error as APIError {
            throw Self.mapped(error)
        }
    }

    /// B3's rule, on the app's error type: only a 4xx is a refusal, with the server's words. A server or gateway
    /// failure (5xx, 408, 429), no connection or an unreadable answer is "try again", because the server may
    /// already have drawn the gift (A12 step 6). A 404 here means the route is missing, not a refusal.
    static func mapped(_ error: APIError) -> Error {
        switch error {
        case .forbidden(let message, let code):
            return ReferAPIError(code: code ?? "forbidden", message: message)
        case .conflict(let message):
            return ReferAPIError(code: "conflict", message: message)
        case .validation(let fields):
            return ReferAPIError(code: "invalid", message: fields.first?.message ?? "This gift can't be claimed.")
        case .server(let status, let message, _) where (400..<500).contains(status) && status != 408 && status != 429:
            return ReferAPIError(code: "\(status)", message: message)
        default:
            return URLError(.badServerResponse)
        }
    }
}
