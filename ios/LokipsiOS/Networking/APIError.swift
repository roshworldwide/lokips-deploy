import Foundation

/// Strongly typed errors thrown by `HTTPClient`. The Fastify backend returns
/// errors as `{ error, message, statusCode, details?, requestId }`.
/// We surface the meaningful cases as distinct enum values so call sites can
/// pattern-match (e.g., show inline field errors for `.validation`, bounce to
/// /auth on `.unauthorized`).
enum APIError: Error, LocalizedError {
    case unauthorized
    case forbidden(message: String)
    case notFound(resource: String?)
    case conflict(message: String)
    case validation([FieldError])
    case rateLimited(retryAfter: TimeInterval?)
    case network(URLError)
    case server(statusCode: Int, message: String, requestId: String?)
    case decoding(DecodingError)
    case invalidResponse

    var errorDescription: String? {
        switch self {
        case .unauthorized:
            return "Your session has expired. Please sign in again."
        case .forbidden(let m), .conflict(let m):
            return m
        case .notFound(let r):
            return r.map { "\($0) not found." } ?? "Not found."
        case .validation(let fields):
            return fields.first?.message ?? "Validation failed."
        case .rateLimited:
            return "Too many requests. Please try again shortly."
        case .network(let urlErr):
            return urlErr.localizedDescription
        case .server(_, let m, _):
            return m
        case .decoding:
            return "Couldn't read the server response."
        case .invalidResponse:
            return "Unexpected server response."
        }
    }
}

/// Field-level validation error from a Zod schema rejection.
/// Backend shape: `{ path: "field.name", message: "…" }`.
struct FieldError: Decodable, Hashable {
    let path: String
    let message: String
}

/// Backend error envelope. Used internally by `HTTPClient` to map HTTP failure
/// responses to typed `APIError` cases.
struct APIErrorEnvelope: Decodable {
    let error: String?
    let message: String?
    let statusCode: Int?
    let details: [FieldError]?
    let requestId: String?
}
