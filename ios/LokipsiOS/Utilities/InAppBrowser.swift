import SafariServices
import UIKit

/// Opens a web page in-app (`SFSafariViewController`) over whatever is on
/// screen — the Razorpay checkout, a Search news article.
@MainActor
enum InAppBrowser {
    /// `tint` and `closeButton` dress the sheet; `openExternallyIfUnavailable`
    /// hands the URL to Safari when there is no window to present over.
    /// All three default to what this did before, so the checkout and the
    /// news articles behave exactly as they always have.
    static func present(
        _ url: URL,
        tint: UIColor? = nil,
        closeButton: Bool = false,
        openExternallyIfUnavailable: Bool = false
    ) {
        guard let scene = UIApplication.shared.connectedScenes
                .compactMap({ $0 as? UIWindowScene })
                .first(where: { $0.activationState == .foregroundActive }),
              let root = scene.keyWindow?.rootViewController else {
            // Nothing to present over — better Safari than nothing at all,
            // for the callers that ask for it.
            if openExternallyIfUnavailable { UIApplication.shared.open(url) }
            return
        }
        var top = root
        while let presented = top.presentedViewController { top = presented }
        let safari = SFSafariViewController(url: url)
        if let tint { safari.preferredControlTintColor = tint }
        if closeButton { safari.dismissButtonStyle = .close }
        safari.modalPresentationStyle = .fullScreen
        top.present(safari, animated: true)
    }
}
