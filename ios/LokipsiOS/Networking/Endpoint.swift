import Foundation

enum HTTPMethod: String {
    case GET, POST, PATCH, PUT, DELETE
}

struct Endpoint {
    let path: String
    let method: HTTPMethod
    var query: [URLQueryItem] = []
    var body: (any Encodable)? = nil
    var requiresAuth: Bool = true

    var extraHeaders: [String: String] = [:]

    var timeout: TimeInterval? = nil
}

struct EmptyBody: Encodable {}
