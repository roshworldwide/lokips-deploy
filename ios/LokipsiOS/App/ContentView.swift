import SwiftUI

/// Hosts the embedded web app full-screen, with a first-load spinner and a
/// friendly retry screen if the web app can't be reached (e.g. the dev server
/// isn't running).
struct ContentView: View {
    @State private var isLoading = true
    @State private var didFail = false
    @State private var reloadToken = 0
    /// Tracks whether we've ever successfully shown content, so a transient
    /// reload failure doesn't flash the spinner over good content.
    @State private var hasLoadedOnce = false

    var body: some View {
        ZStack {
            Color(.systemBackground).ignoresSafeArea()

            WebView(isLoading: $isLoading,
                    didFail: $didFail,
                    reloadToken: reloadToken)

            if didFail {
                errorView
            } else if isLoading && !hasLoadedOnce {
                ProgressView()
                    .controlSize(.large)
                    .tint(.accentColor)
            }
        }
        .onChange(of: isLoading) { _, loading in
            if !loading && !didFail { hasLoadedOnce = true }
        }
        // Let the web layout manage its own safe-area insets (viewport-fit=cover).
        .statusBarHidden(false)
    }

    private var errorView: some View {
        VStack(spacing: 16) {
            Image(systemName: "wifi.exclamationmark")
                .font(.system(size: 44, weight: .regular))
                .foregroundStyle(.secondary)
            Text("Something went wrong")
                .font(.title3.weight(.semibold))
            Text("The app couldn't load. Please try again.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
            Button {
                didFail = false
                isLoading = true
                reloadToken += 1
            } label: {
                Text("Retry")
                    .font(.headline)
                    .foregroundStyle(.white)
                    .padding(.horizontal, 28)
                    .padding(.vertical, 12)
                    .background(Color.accentColor, in: Capsule())
            }
        }
        .padding(32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.systemBackground))
    }
}

#Preview {
    ContentView()
}
