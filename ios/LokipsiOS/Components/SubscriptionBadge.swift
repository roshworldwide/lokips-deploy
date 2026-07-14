import SwiftUI

/// Crown badge for paid subscription tiers (web `SubscriptionBadge`):
/// Portfolio → gold crown, Bureaucrat → red crown. Nothing for free.
struct SubscriptionBadge: View {
    let tier: SubscriptionTier
    var size: CGFloat = 14

    var body: some View {
        switch tier {
        case .portfolio:
            crown(Color(hex: 0xF5A623))
        case .bureaucrat:
            crown(Color(hex: 0xE53935))
        default:
            EmptyView()
        }
    }

    private func crown(_ color: Color) -> some View {
        Image(systemName: "crown.fill")
            .font(.system(size: size, weight: .semibold))
            .foregroundStyle(color)
    }
}
