import SwiftUI

/// Shown whenever the backend reports maintenance mode (503 +
/// `error: "MaintenanceMode"`). `RootView` gates on this ahead of every auth
/// phase, so it covers the whole app — signed in or not.
///
/// No retry loop and no countdown on purpose: the flag is server-driven and
/// re-read on the next launch, so there is nothing for the app to poll.
struct MaintenanceView: View {
    var body: some View {
        VStack(spacing: 0) {
            ZStack {
                Circle()
                    .fill(Color.lokipsSurface)
                Circle()
                    .stroke(Color.lokipsBorder, lineWidth: 1)
                Image(systemName: "wrench.and.screwdriver")
                    .font(.system(size: 34))
                    .foregroundStyle(Color.lokipsBlue)
            }
            .frame(width: 90, height: 90)
            .accessibilityHidden(true)

            Text("We'll be right back")
                .font(LokipsFont.sans(24, .bold))
                .foregroundStyle(.lokipsInk)
                .padding(.top, 20)

            Text("Lokips is temporarily down for maintenance. Please check back shortly.")
                .font(LokipsFont.sans(15))
                .foregroundStyle(.lokipsMuted)
                .multilineTextAlignment(.center)
                .padding(.top, 8)
                .padding(.horizontal, 32)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.lokipsBackground.ignoresSafeArea())
    }
}

#Preview {
    MaintenanceView()
}
