import SwiftUI

/// Reusable empty-state view. Used by Saved, Notifications, Inbox, Search,
/// etc. — anywhere a list is empty.
struct EmptyStateView: View {
    let systemImage: String
    let title: String
    let message: String?
    var action: (label: String, perform: () -> Void)?

    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: systemImage)
                .font(.system(size: 44))
                .foregroundStyle(.lokipsMuted)
                .padding(.bottom, 4)
            Text(title)
                .font(LokipsFont.sans(17, .semibold))
                .foregroundStyle(.lokipsInk)
                .multilineTextAlignment(.center)
            if let message {
                Text(message)
                    .font(LokipsFont.sans(15))
                    .foregroundStyle(.lokipsMuted)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 32)
            }
            if let action {
                // Brand-outlined pill, not a filled system button — matches
                // EmptyState.kt's `PillKind.OUTLINE_BRAND` + 48/4 insets.
                Button(action: action.perform) {
                    Text(action.label)
                }
                .buttonStyle(LokipsPillButtonStyle(kind: .outlineBrand))
                .padding(.horizontal, 48)
                .padding(.vertical, 4)
            }
        }
        .padding(.vertical, 60)
        .frame(maxWidth: .infinity)
    }
}

#Preview {
    EmptyStateView(
        systemImage: "bookmark",
        title: "No saved items yet",
        message: "Tap the bookmark on a post and it'll show up here.",
        action: ("Browse feed", {})
    )
}
