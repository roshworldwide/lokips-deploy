#if DEBUG
import Foundation

/// A way to open the app on a signed-in screen **in a debug build only**,
/// so the settings UI tour can walk every row without a real account.
///
/// Wrapped in `#if DEBUG` in its entirety, so none of it is compiled into
/// a Release build and none of it can reach TestFlight or the App Store.
/// It does nothing at all unless the launch argument is present, which only
/// the UI test target passes.
///
/// **There are no credentials here.** The session is a stub `User` the test
/// hands over in the launch environment, with an obviously fake id and
/// handle; no password, no token, and nothing is written to the keychain.
/// The fixtures live in the UI test target and arrive as JSON on
/// `launchEnvironment`, so the app ships no sample people or settings.
enum UITestStubs {
    static let launchArgument = "-LokipsUITestSettings"
    static let userKey = "LOKIPS_UITEST_USER_JSON"
    static let settingsKey = "LOKIPS_UITEST_SETTINGS_JSON"

    static var isRunning: Bool {
        ProcessInfo.processInfo.arguments.contains(launchArgument)
    }

    /// Answers the settings calls from the fixture and refuses everything
    /// else, so the tour never depends on a network or a server.
    static func installIfAsked() {
        guard isRunning else { return }
        StubURLProtocol.settingsJSON = ProcessInfo.processInfo.environment[settingsKey]
        URLProtocol.registerClass(StubURLProtocol.self)
        UserDefaults.standard.set(true, forKey: SettingsFeatureFlags.key)
    }

    /// The stub session, if the test gave one.
    static var stubUser: User? {
        guard isRunning,
              let raw = ProcessInfo.processInfo.environment[userKey],
              let data = raw.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(User.self, from: data)
    }
}

/// Serves the settings endpoints from the fixture and fails the rest fast,
/// so no screen sits on a spinner waiting for a server that isn't there.
final class StubURLProtocol: URLProtocol {
    nonisolated(unsafe) static var settingsJSON: String?

    override class func canInit(with request: URLRequest) -> Bool {
        // A request a tour has its own fixture for (`UITestRoutes`) is
        // theirs, whichever protocol was registered last.
        UITestStubs.isRunning && RouteURLProtocol.route(for: request) == nil
    }

    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        let path = request.url?.path ?? ""
        let answer: (Int, Data)
        if path.hasSuffix("/me/settings"), let json = Self.settingsJSON {
            answer = (200, Data(json.utf8))
        } else if path.hasSuffix("/me/settings") {
            answer = (404, Data())
        } else {
            // Everything else: an empty, well-formed refusal. The tour is
            // about settings, and a screen with no data still has to open.
            answer = (404, Data(#"{"error":"stubbed"}"#.utf8))
        }
        let response = HTTPURLResponse(url: request.url ?? URL(string: "https://stub.invalid")!,
                                       statusCode: answer.0, httpVersion: nil,
                                       headerFields: ["Content-Type": "application/json"])!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: answer.1)
        client?.urlProtocolDidFinishLoading(self)
    }
}
#endif
