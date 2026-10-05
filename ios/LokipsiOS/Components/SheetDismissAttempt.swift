import SwiftUI
import UIKit

extension View {
    /// Calls `action` when someone swipes this sheet down while
    /// `interactiveDismissDisabled` holds it open — UIKit's
    /// `presentationControllerDidAttemptToDismiss`, which SwiftUI has no hook
    /// for. Sign-up's email-code step uses it so the swipe means what its Back
    /// arrow means, one step back, instead of nothing (Blank 67 A2).
    ///
    /// Outside a sheet (a full-screen cover can't be swiped away) it does
    /// nothing.
    func onSheetDismissAttempt(_ action: @escaping @MainActor () -> Void) -> some View {
        background(SheetDismissAttemptProbe(action: action).frame(width: 0, height: 0))
    }
}

/// An invisible child controller that finds the presentation controller of the
/// sheet it sits in and sits in front of that controller's delegate.
///
/// SwiftUI is the delegate already — it hears the dismissal to clear the
/// sheet's binding — so `Proxy` forwards every call it doesn't handle to it,
/// and hands it this one too before running `action`.
private struct SheetDismissAttemptProbe: UIViewControllerRepresentable {
    let action: @MainActor () -> Void

    func makeUIViewController(context: Context) -> Probe { Probe() }

    func updateUIViewController(_ probe: Probe, context: Context) {
        probe.action = action
        probe.install()
    }

    final class Probe: UIViewController {
        var action: @MainActor () -> Void = {}
        private var proxy: Proxy?

        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            install()
        }

        func install() {
            var top: UIViewController = self
            while let parent = top.parent { top = parent }
            // Only a controller that really was presented: asking an
            // unpresented one for its presentation controller can make one.
            guard top !== self, top.presentingViewController != nil,
                  let presentation = top.presentationController else { return }
            if let proxy, presentation.delegate === proxy { return }
            let proxy = Proxy(original: presentation.delegate) { [weak self] in self?.action() }
            presentation.delegate = proxy
            self.proxy = proxy
        }
    }

    final class Proxy: NSObject, UIAdaptivePresentationControllerDelegate {
        // Read from `responds(to:)` / `forwardingTarget(for:)`, which the
        // Objective-C runtime calls on the main thread with every delegate
        // message; set once, before the proxy is installed.
        nonisolated(unsafe) private weak var original: (any UIAdaptivePresentationControllerDelegate)?
        private let action: @MainActor () -> Void

        init(original: (any UIAdaptivePresentationControllerDelegate)?, action: @escaping @MainActor () -> Void) {
            self.original = original
            self.action = action
        }

        func presentationControllerDidAttemptToDismiss(_ presentationController: UIPresentationController) {
            original?.presentationControllerDidAttemptToDismiss?(presentationController)
            action()
        }

        nonisolated override func responds(to aSelector: Selector!) -> Bool {
            super.responds(to: aSelector) || (original?.responds(to: aSelector) ?? false)
        }

        nonisolated override func forwardingTarget(for aSelector: Selector!) -> Any? {
            if let original, original.responds(to: aSelector) { return original }
            return super.forwardingTarget(for: aSelector)
        }
    }
}
