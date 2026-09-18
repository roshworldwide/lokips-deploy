import SwiftUI

struct SubscriberGate<Content: View>: View {
    @Binding var path: NavigationPath
    @ViewBuilder var content: () -> Content

    @Environment(\.authStore) private var authStore
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        if (authStore.user?.subscriptionTier ?? .free) != .free {
            content()
        } else {
            gate
        }
    }

    private var gate: some View {
        VStack(spacing: 0) {
            Text("Dashboard is a subscriber feature")
                .font(LokipsFont.sans(20, .bold))
                .foregroundStyle(.lokipsInk)
                .multilineTextAlignment(.center)
            Spacer().frame(height: 10)
            Text("Analytics and revenue dashboards are available on the Portfolio and Bureaucrat plans. Upgrade to see how your posts, tools, and audience are performing.")
                .font(LokipsFont.sans(14))
                .foregroundStyle(.lokipsMuted)
                .multilineTextAlignment(.center)
            Spacer().frame(height: 20)
            Button {
                path.append(MoreRoute.premium)
            } label: {
                Text("View subscription plans")
                    .font(LokipsFont.sans(15, .bold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 24)
                    .padding(.vertical, 12)
                    .background(Color.lokipsBlue)
                    .clipShape(Capsule())
            }
            Spacer().frame(height: 8)
            Button { dismiss() } label: {
                Text("Go back")
                    .font(LokipsFont.sans(14))
                    .foregroundStyle(.lokipsMuted)
            }
        }
        .padding(.horizontal, 32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.lokipsBackground)
    }
}
