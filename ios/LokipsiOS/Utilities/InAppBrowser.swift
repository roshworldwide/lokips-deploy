import SafariServices
import UIKit

/// Opens a web page in-app (`SFSafariViewController`) over whatever is on
/// screen — the Razorpay checkout, a Search news article.
@MainActor
enum InAppBrowser {
    static func present(_ url: URL) {
        guard let scene = UIApplication.shared.connectedScenes
                .compactMap({ $0 as? UIWindowScene })
                .first(where: { $0.activationState == .foregroundActive }),
              let root = scene.keyWindow?.rootViewController else { return }
        var top = root
        while let presented = top.presentedViewController { top = presented }
        top.present(SFSafariViewController(url: url), animated: true)
    }
}
