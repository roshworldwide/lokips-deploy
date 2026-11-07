import Foundation

/// B8: the one `ReferStore` of a signed-in session, and how its screens reach the app.
///
/// Kept in `@State` on `MainTabView`, which `RootView` rebuilds for each account (`.id(user.id)`) and drops on
/// sign-out, so the store goes with the session. `navigate` is a separate step because a view's `@State` paths
/// can't be captured while the view is being initialised; `MainTabView` sets it when it appears.
@MainActor
final class ReferSession {
    enum Destination {
        case profile(String)
        case tool(String)
        case publishTool
    }

    var navigate: (Destination) -> Void = { _ in }

    private(set) lazy var store = makeStore()

    private func makeStore() -> ReferStore {
        ReferStore(
            api: HTTPReferAPI(),
            links: ReferLinks(
                openProfile: { [weak self] handle in self?.navigate(.profile(handle)) },
                openWebNetworkUpload: { [weak self] in self?.navigate(.publishTool) },
                openURL: { [weak self] url in
                    // The upload's link is `/tool/{slug}`, which the app opens itself.
                    if case .tool(let id)? = DeepLink.parse(url) {
                        self?.navigate(.tool(id))
                    } else {
                        InAppBrowser.present(url)
                    }
                },
                showToast: { message in ToastCenter.shared.show(message) },
                track: { event, properties in
                    guard let event = AnalyticsEvent(rawValue: event) else { return }
                    Task { await Analytics.shared.track(event, properties.mapValues { .string($0) }) }
                }
            )
        )
    }
}

extension ReferRoute {
    /// `lokips://refer`, `lokips://refer/joining` and `lokips://refer/diwali` (B8): the hub, then the page, so going
    /// back from the page shows the hub. Nil for anything else.
    static func routes(from url: URL) -> [ReferRoute]? {
        guard url.scheme == "lokips", url.host == "refer" else { return nil }
        switch url.pathComponents.filter({ $0 != "/" }).first {
        case "joining": return [.hub, .joining]
        case "diwali": return [.hub, .diwali]
        default: return [.hub]
        }
    }
}
