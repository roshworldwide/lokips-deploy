import Foundation

enum APIError: Error, LocalizedError {
    case unauthorized
    case invalidCredentials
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
    static let offlineMessage = "You're offline. Check your connection and try again."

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

    static func friendlyNetworkMessage(_ error: URLError) -> String {
        if isOfflineCause(error) { return offlineMessage }
        if error.code == .timedOut { return "The connection timed out. Please try again." }
        return "Couldn't reach Lokips. Please check your connection and try again."
    }

    var isOffline: Bool {
        if case .network(let urlErr) = self { return APIError.isOfflineCause(urlErr) }
        return false
    }

    /// The server's own `message`, as sent — `errorDescription` decorates some
    /// cases (a 404 reads "<message> not found."), which is wrong for a server
    /// that already wrote a sentence ("This post is no longer available.").
    var serverMessage: String? {
        switch self {
        case .forbidden(let message, _): return message
        case .conflict(let message): return message
        case .notFound(let message): return message
        case .server(_, let message, _): return message
        case .validation(let fields): return fields.first?.message
        default: return nil
        }
    }
}

struct FieldError: Decodable, Hashable {
    let path: String
    let message: String
}

struct APIErrorEnvelope: Decodable {
    /// The HTTP status text on `/api/v1` (Fastify's default body
    /// `{ statusCode, code, error, message }`); the app's own code on the few
    /// routes outside it.
    let error: String?
    /// The app's error code (`Blocked`, `NotAcceptingMessages`, …) on `/api/v1`.
    let code: String?
    let message: String?
    let statusCode: Int?
    let details: [FieldError]?
    let requestId: String?

    private enum CodingKeys: String, CodingKey {
        case error, code, message, statusCode, details, requestId
    }

    /// Field by field, so one oddly typed field (a numeric `code` from some
    /// proxy) can't throw away the message the user needs to see.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        error = try? c.decodeIfPresent(String.self, forKey: .error)
        code = try? c.decodeIfPresent(String.self, forKey: .code)
        message = try? c.decodeIfPresent(String.self, forKey: .message)
        statusCode = try? c.decodeIfPresent(Int.self, forKey: .statusCode)
        details = try? c.decodeIfPresent([FieldError].self, forKey: .details)
        requestId = try? c.decodeIfPresent(String.self, forKey: .requestId)
    }
}
