import SwiftUI

/// Shown during the brief `bootstrapping` phase while AuthStore decides
/// whether the cached JWT is still valid.
struct SplashView: View {
    var body: some View {
        VStack(spacing: 20) {
            // Asset is added in Resources/Assets.xcassets later. Falls back
            // to a system glyph during the foundation phase.
            Image("Lokips-Logo")
                .resizable()
                .scaledToFit()
                .frame(width: 96, height: 96)
                .clipShape(RoundedRectangle(cornerRadius: 22))
                .accessibilityHidden(true)
            Text("Lokips")
                .font(.system(size: 28, weight: .bold))
            ProgressView()
                .padding(.top, 8)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.systemBackground).ignoresSafeArea())
    }
}

#Preview {
    SplashView()
}
