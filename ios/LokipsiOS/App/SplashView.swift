import SwiftUI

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
