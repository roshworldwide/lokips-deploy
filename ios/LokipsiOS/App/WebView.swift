import SwiftUI
import WebKit

/// A WKWebView that runs the bundled Lokips web app, served from the app bundle
/// via a custom URL scheme (see `BundledWebSchemeHandler`). Fully on-device —
/// no dev server, no external URL for the app itself.
struct WebView: UIViewRepresentable {
    @Binding var isLoading: Bool
    @Binding var didFail: Bool
    var reloadToken: Int

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.defaultWebpagePreferences.allowsContentJavaScript = true
        config.setURLSchemeHandler(BundledWebSchemeHandler(),
                                   forURLScheme: BundledWebSchemeHandler.scheme)

        #if DEBUG
        // Debug builds load the live dev server for UI analysis. Skip the splash
        // and the phone-verification interstitial so the actual screens are
        // immediately visible while iterating. (Not compiled into Release.)
        let devScript = WKUserScript(
            source: """
            try {
              sessionStorage.setItem('lokips_splash_shown', 'true');
              sessionStorage.setItem('phone_verify_dismissed', 'true');
              sessionStorage.setItem('push_banner_dismissed', '1');
            } catch (e) {}
            """,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        config.userContentController.addUserScript(devScript)
        #endif

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        // The web layout owns its own spacing/insets (viewport-fit=cover).
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.isOpaque = false
        webView.backgroundColor = .systemBackground
        webView.scrollView.backgroundColor = .systemBackground
        context.coordinator.webView = webView

        webView.load(URLRequest(url: AppConfig.startURL))
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        if context.coordinator.lastReloadToken != reloadToken {
            context.coordinator.lastReloadToken = reloadToken
            webView.load(URLRequest(url: AppConfig.startURL))
        }
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        let parent: WebView
        weak var webView: WKWebView?
        var lastReloadToken: Int

        init(_ parent: WebView) {
            self.parent = parent
            self.lastReloadToken = parent.reloadToken
        }

        func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
            parent.isLoading = true
            parent.didFail = false
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            parent.isLoading = false
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            parent.isLoading = false
            parent.didFail = true
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            parent.isLoading = false
            parent.didFail = true
        }

        // Open genuine external http(s) links in the system browser; keep the
        // app's own custom-scheme navigation inside the WebView.
        func webView(_ webView: WKWebView,
                     decidePolicyFor navigationAction: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            if let url = navigationAction.request.url,
               let scheme = url.scheme,
               scheme == "http" || scheme == "https" {
                // API/XHR requests are not navigations; only top-level link taps
                // reach here. Send them to Safari rather than navigating away.
                if navigationAction.navigationType == .linkActivated {
                    UIApplication.shared.open(url)
                    decisionHandler(.cancel)
                    return
                }
            }
            decisionHandler(.allow)
        }
    }
}
