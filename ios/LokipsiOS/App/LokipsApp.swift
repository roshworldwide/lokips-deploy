import SwiftUI

/// App entry point. Owns the global `AuthStore` and threads it through the
/// environment. Push notifications + URL scheme handling live in
/// `AppDelegate.swift` (registered via `@UIApplicationDelegateAdaptor`).
@main
struct LokipsApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate

    @State private var authStore = AuthStore()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(\.authStore, authStore)
                .task {
                    // Single bootstrap on cold launch.
                    await authStore.bootstrap()
                }
                .preferredColorScheme(.light)  // v1 ships light only; dark mode in v1.1
        }
    }
}
