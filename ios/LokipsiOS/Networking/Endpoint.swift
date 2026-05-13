import Foundation

enum HTTPMethod: String {
    case GET, POST, PATCH, PUT, DELETE
}

/// One endpoint = one logical API call. Endpoints are pure value types built
/// by static factory methods on `Endpoint`, e.g. `Endpoint.likePost(id)`. The
/// `HTTPClient` consumes them and doesn't care about path/body details.
struct Endpoint {
    let path: String
    let method: HTTPMethod
    var query: [URLQueryItem] = []
    var body: (any Encodable)? = nil
    /// If false, the auth header is omitted (used for `/auth/signup`,
    /// `/auth/login`, etc).
    var requiresAuth: Bool = true

    /// Headers beyond Authorization + Content-Type. Rarely populated.
    var extraHeaders: [String: String] = [:]
}

/// Empty body marker so endpoints with no body don't need a sentinel `Data?`.
struct EmptyBody: Encodable {}
