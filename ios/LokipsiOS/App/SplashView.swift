import SwiftUI

/// Shown during the brief `bootstrapping` phase while AuthStore decides
/// whether the cached JWT is still valid.
///
/// Client (2026-07-27): the full logo must sit INSIDE a circle, 40% smaller
/// than before. Same treatment as the web/Android splash: a 90pt white circle
/// with a hairline border, the mark fit at 60% of it (54pt) so nothing is
/// cropped by the circle. "Lokips" + a spinner below.
struct SplashView: View {
    var body: some View {
        VStack(spacing: 0) {
            ZStack {
                Circle()
                    .fill(Color.lokipsSurface)
                Circle()
                    .stroke(Color.lokipsBorder, lineWidth: 1)
                Image("LokipsLogo")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 54, height: 54)
            }
            .frame(width: 90, height: 90)
            .accessibilityHidden(true)

            Text("Lokips")
                .font(LokipsFont.sans(28, .bold))
                .foregroundStyle(.lokipsInk)
                .padding(.top, 20)

            ProgressView()
                .tint(.lokipsBlue)
                .padding(.top, 16)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.lokipsBackground.ignoresSafeArea())
    }
}

#Preview {
    SplashView()
}
