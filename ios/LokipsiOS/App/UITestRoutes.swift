#if DEBUG
import Foundation

/// **Debug builds only:** answers chosen API calls from fixtures the UI test
/// sends in its launch environment, so a tour can show what a server with a
/// new contract would return (the private-accounts tour) without one.
///
/// Wrapped in `#if DEBUG` entirely, so none of it reaches TestFlight or the
/// App Store, and it does nothing unless the launch argument is present. The
/// fixtures live in the UI test target; the app ships no sample people.
/// Calls it has no route for fall through to `UITestStubs`.
enum UITestRoutes {
    static let launchArgument = "-LokipsUITestRoutes"
    static let routesKey = "LOKIPS_UITEST_ROUTES_JSON"

    nonisolated(unsafe) private static var installed = false

    /// At app start, so even the first request is seen. `UITestStubs`
    /// declines whatever has a route here, so the order doesn't matter.
    static func installIfAsked() {
        guard !installed, ProcessInfo.processInfo.arguments.contains(launchArgument),
              let raw = ProcessInfo.processInfo.environment[routesKey],
              let list = try? JSONSerialization.jsonObject(with: Data(raw.utf8)) as? [[String: Any]]
        else { return }
        RouteURLProtocol.routes = list.compactMap { entry in
            guard let method = entry["method"] as? String,
                  let path = entry["path"] as? String,
                  let status = entry["status"] as? Int else { return nil }
            let body = entry["body"].flatMap { try? JSONSerialization.data(withJSONObject: $0) } ?? Data()
            return .init(method: method, path: path, status: status, body: body)
        }
        URLProtocol.registerClass(RouteURLProtocol.self)
        installed = true
    }
}

/// One fixture per method and path (the path's end, query ignored).
final class RouteURLProtocol: URLProtocol {
    struct Route {
        let method: String
        let path: String
        let status: Int
        let body: Data
    }

    nonisolated(unsafe) static var routes: [Route] = []

    static func route(for request: URLRequest) -> Route? {
        let method = request.httpMethod ?? "GET"
        let path = request.url?.path ?? ""
        return routes.first { $0.method == method && path.hasSuffix($0.path) }
    }

    override class func canInit(with request: URLRequest) -> Bool { route(for: request) != nil }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        guard let route = Self.route(for: request) else { return }
        let response = HTTPURLResponse(url: request.url ?? URL(string: "https://stub.invalid")!,
                                       statusCode: route.status, httpVersion: nil,
                                       headerFields: ["Content-Type": "application/json"])!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: route.body)
        client?.urlProtocolDidFinishLoading(self)
    }
}
#endif
