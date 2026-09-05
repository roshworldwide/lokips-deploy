import Foundation

/// Maps an `APIError` to a short, bounded label for the spec's `reason`
/// properties on `login_failed`, `otp_failed` and `resume_parse_failed`.
///
/// Never the server's message. Backend prose is free text that can quote what
/// the user typed, and the spec forbids sending anything of that kind; a fixed
/// vocabulary also keeps the property groupable in a dashboard, which a
/// sentence never is.
enum AnalyticsReason {
    static func of(_ error: APIError) -> String {
        switch error {
        case .unauthorized:       return "unauthorized"
        case .invalidCredentials: return "invalid_credentials"
        case .forbidden:          return "forbidden"
        case .notFound:           return "not_found"
        case .conflict:           return "conflict"
        case .validation:         return "validation"
        case .rateLimited:        return "rate_limited"
        case .network:            return "network"
        case .server:             return "server"
        case .decoding:           return "decoding"
        case .invalidResponse:    return "invalid_response"
        }
    }

    /// Anything that isn't an `APIError` still needs a bounded label.
    static func of(_ error: Error) -> String {
        (error as? APIError).map(of) ?? "unknown"
    }
}
