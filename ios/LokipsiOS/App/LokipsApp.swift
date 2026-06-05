import SwiftUI

/// Lokips iOS — a standalone native shell around the mobile-optimized Lokips
/// web app. The entire web build is bundled inside the app (`Lokips.app/Web`)
/// and served on-device via a custom URL scheme (see `BundledWebSchemeHandler`).
/// There is no dev server and no external URL for the app itself.
///
/// The only network the app makes is to the backend API. That endpoint is baked
/// into the bundled web build at build time via the `VITE_API_URL` env var:
///
///   VITE_API_URL=https://api.lokips.com/api/v1 npm run build
///   cp -R dist/. ios/LokipsiOS/Web/   (then `cd ios && xcodegen`)
///
/// Replace that URL with your real production backend before shipping, and make
/// sure its CORS policy allows the app's `lokips-app://` origin.
@main
struct LokipsApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}

enum AppConfig {
    /// Where the embedded WebView loads from.
    ///
    /// - **Debug** (TEMP, for internal-UI analysis): the live local dev server
    ///   at `http://localhost:8080`, which talks to the local backend on
    ///   `localhost:4000`. This makes the app fully backend-connected — you can
    ///   sign in and walk the whole authenticated UI — and gives live reload.
    ///   Requires `npm run dev` (and the backend) running on the host.
    /// - **Release**: the standalone web build bundled inside the app, served
    ///   on-device via the custom scheme. No dev server, no external app URL.
    static var startURL: URL {
        #if DEBUG
        return URL(string: "http://localhost:8080/")!
        #else
        return BundledWebSchemeHandler.startURL
        #endif
    }
}
