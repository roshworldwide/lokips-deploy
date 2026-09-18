import Foundation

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

    static func of(_ error: Error) -> String {
        (error as? APIError).map(of) ?? "unknown"
    }
}
