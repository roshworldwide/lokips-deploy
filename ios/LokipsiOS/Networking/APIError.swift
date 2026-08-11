import Foundation

/// Strongly typed errors thrown by `HTTPClient`. The Fastify backend returns
/// errors as `{ error, message, statusCode, details?, requestId }`.
/// We surface the meaningful cases as distinct enum values so call sites can
/// pattern-match (e.g., show inline field errors for `.validation`, bounce to
/// /auth on `.unauthorized`).
enum APIError: Error, LocalizedError {
    case unauthorized
    /// 401 from a credential endpoint (login/signup/OTP) — the submitted
    /// credentials were wrong; the viewer's session is untouched. Critically,
    /// this must NOT trigger the global sign-out (a wrong password while
    /// adding a second account must not sign the first account out).
    case invalidCredentials
    /// 403. `code` carries the backend's machine-readable `error` field
    /// (e.g. "Blocked", "MessagesFollowingOnly", "MessagesFollowersOnly")
    /// so views can pick the right copy; `message` is the human reason.
    case forbidden(message: String, code: String?)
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
        case .invalidCredentials:
            return "Your password is incorrect. Please try again."
        case .forbidden(let m, _):
            return m
        case .conflict(let m):
            return m
        case .notFound(let r):
            return r.map { "\($0) not found." } ?? "Not found."
        case .validation(let fields):
            return fields.first?.message ?? "Validation failed."
        case .rateLimited:
            return "Too many requests. Please try again shortly."
        case .network(let urlErr):
            // Deliberately NOT `urlErr.localizedDescription`: the platform text
            // ("A server with the specified hostname could not be found.") is
            // raw transport copy; users get friendly wording instead.
            return APIError.friendlyNetworkMessage(urlErr)
        case .server(_, let m, _):
            return m
        case .decoding:
            return "Couldn't read the server response."
        case .invalidResponse:
            return "Unexpected server response."
        }
    }
}

extension APIError {
    /// Friendly copy for "you're offline" — reused by any surface that wants
    /// the phrase (mirrors Android `OFFLINE_MESSAGE`).
    static let offlineMessage = "You're offline. Check your connection and try again."

    /// True when the URLError means the device has no usable connection —
    /// DNS lookup failed, connection refused, no route — as opposed to a timeout.
    static func isOfflineCause(_ error: URLError) -> Bool {
        switch error.code {
        case .notConnectedToInternet,
             .cannotFindHost,
             .dnsLookupFailed,
             .cannotConnectToHost,
             .networkConnectionLost,
             .internationalRoamingOff,
             .dataNotAllowed:
            return true
        default:
            return false
        }
    }

    /// Human copy for a transport failure. Never returns the platform message.
    static func friendlyNetworkMessage(_ error: URLError) -> String {
        if isOfflineCause(error) { return offlineMessage }
        if error.code == .timedOut { return "The connection timed out. Please try again." }
        return "Couldn't reach Lokips. Please check your connection and try again."
    }

    /// True when this error means "the device is offline".
    var isOffline: Bool {
        if case .network(let urlErr) = self { return APIError.isOfflineCause(urlErr) }
        return false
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
