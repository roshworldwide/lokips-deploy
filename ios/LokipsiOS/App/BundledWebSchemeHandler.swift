import Foundation
import WebKit
import UniformTypeIdentifiers

/// Serves the bundled web app (in `Lokips.app/Web`) over a custom URL scheme.
///
/// Loading a single-page app from a custom scheme (rather than `file://`) gives
/// the web content a stable web origin, so `localStorage` (where the app keeps
/// its auth token) persists, and absolute asset paths like `/assets/app.js` or
/// `/lokips-logo.jpg` resolve cleanly to files inside the bundle.
final class BundledWebSchemeHandler: NSObject, WKURLSchemeHandler {
    static let scheme = "lokips-app"
    static let startURL = URL(string: "\(scheme)://app/index.html")!

    /// Root of the bundled web build (`.../Lokips.app/Web`).
    private let webRoot: URL = Bundle.main.resourceURL!.appendingPathComponent("Web", isDirectory: true)

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else {
            task.didFailWithError(URLError(.badURL)); return
        }

        // Map the request path onto a file inside Web/. Empty path → index.html.
        var path = url.path
        if path.isEmpty || path == "/" { path = "/index.html" }
        let relative = String(path.drop(while: { $0 == "/" }))
        let fileURL = webRoot.appendingPathComponent(relative).standardizedFileURL

        // Guard against path traversal escaping the web root.
        guard fileURL.path.hasPrefix(webRoot.standardizedFileURL.path),
              let data = try? Data(contentsOf: fileURL) else {
            // SPA fallback: unknown non-asset paths serve index.html so deep
            // links still boot the app (HashRouter then takes over).
            if let index = try? Data(contentsOf: webRoot.appendingPathComponent("index.html")) {
                respond(task: task, url: url, data: index, mime: "text/html")
            } else {
                task.didFailWithError(URLError(.fileDoesNotExist))
            }
            return
        }

        respond(task: task, url: url, data: data, mime: mimeType(for: fileURL))
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    private func respond(task: WKURLSchemeTask, url: URL, data: Data, mime: String) {
        let headers = [
            "Content-Type": mime,
            "Content-Length": String(data.count),
            "Cache-Control": "no-cache",
        ]
        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    private func mimeType(for url: URL) -> String {
        switch url.pathExtension.lowercased() {
        case "html", "htm": return "text/html"
        case "js", "mjs":   return "text/javascript"
        case "css":         return "text/css"
        case "json", "map": return "application/json"
        case "svg":         return "image/svg+xml"
        case "png":         return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "gif":         return "image/gif"
        case "webp":        return "image/webp"
        case "ico":         return "image/x-icon"
        case "woff2":       return "font/woff2"
        case "woff":        return "font/woff"
        case "ttf":         return "font/ttf"
        case "txt":         return "text/plain"
        default:
            return UTType(filenameExtension: url.pathExtension)?.preferredMIMEType
                ?? "application/octet-stream"
        }
    }
}
