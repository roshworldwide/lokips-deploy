import SwiftUI

/// Two-step onboarding after signup:
///   Step 1: pick at least 3 interests from a fixed list
///   Step 2: follow at least 3 suggested users (skippable)
///
/// Completion POSTs to `/auth/onboarding` and the server flips
/// `users.is_onboarded = 1`. RootView then routes to MainTabView.
struct OnboardingView: View {
    @Environment(\.authStore) private var authStore

    @State private var selectedInterests: Set<String> = []
    @State private var followedUserIds: Set<String> = []
    @State private var step: Step = .interests
    @State private var isSubmitting: Bool = false

    enum Step { case interests, follow }

    // Mirrors the web's TOPICS list (src/pages/Auth.tsx line 425).
    private let topics: [String] = [
        "AI & ML", "Web Dev", "Mobile Dev", "Blockchain", "Data Science",
        "Design", "DevOps", "Security", "Open Source", "Startups",
        "Gaming", "Finance", "Science", "Education", "Photography",
        "Technology", "Business", "News", "Creative", "Lifestyle",
    ]

    var body: some View {
        VStack(spacing: 0) {
            stepHeader

            switch step {
            case .interests:
                interestsBody
            case .follow:
                followBody
            }

            footer
        }
        .background(Color(.systemBackground).ignoresSafeArea())
    }

    // MARK: - Step header

    private var stepHeader: some View {
        VStack(spacing: 4) {
            HStack(spacing: 6) {
                Capsule()
                    .fill(step == .interests || step == .follow ? Color(.label) : Color(.separator))
                    .frame(height: 4)
                Capsule()
                    .fill(step == .follow ? Color(.label) : Color(.separator))
                    .frame(height: 4)
            }
            .padding(.horizontal, 24)
            .padding(.top, 12)

            Text(step == .interests ? "What are you interested in?" : "Find people to follow")
                .font(.title2.bold())
                .padding(.top, 16)

            Text(step == .interests
                 ? "Pick at least 3 topics to personalize your feed."
                 : "Following a few accounts kick-starts your feed.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 24)
        }
    }

    // MARK: - Interests

    private var interestsBody: some View {
        ScrollView {
            FlowLayout(spacing: 8) {
                ForEach(topics, id: \.self) { topic in
                    let isSelected = selectedInterests.contains(topic)
                    Button {
                        if isSelected { selectedInterests.remove(topic) }
                        else { selectedInterests.insert(topic) }
                    } label: {
                        Text(topic)
                            .font(.system(size: 14, weight: .medium))
                            .padding(.horizontal, 14)
                            .padding(.vertical, 10)
                            .background(isSelected ? Color(.label) : Color(.systemGray6))
                            .foregroundStyle(isSelected ? Color(.systemBackground) : Color(.label))
                            .clipShape(Capsule())
                    }
                }
            }
            .padding(24)
        }
    }

    // MARK: - Follow

    private var followBody: some View {
        ScrollView {
            VStack(spacing: 12) {
                // P1 deferred: real suggested-users fetch lives in P3 (Search/Users service).
                // For now, the user can skip; onboarding completes with an empty follow list.
                Text("Suggested follows coming soon.")
                    .foregroundStyle(.secondary)
                    .padding(.top, 32)
            }
            .padding(24)
        }
    }

    // MARK: - Footer

    private var footer: some View {
        VStack(spacing: 8) {
            Button {
                handlePrimaryTap()
            } label: {
                HStack {
                    if isSubmitting { ProgressView().tint(Color(.systemBackground)) }
                    Text(primaryButtonTitle)
                        .font(.system(size: 16, weight: .bold))
                }
                .frame(maxWidth: .infinity)
                .frame(height: 52)
                .background(canAdvance ? Color(.label) : Color(.secondaryLabel))
                .foregroundStyle(Color(.systemBackground))
                .clipShape(Capsule())
            }
            .disabled(!canAdvance || isSubmitting)

            if step == .follow {
                Button("Skip for now") {
                    Task { await complete() }
                }
                .font(.footnote)
                .foregroundStyle(.secondary)
            }
        }
        .padding(.horizontal, 24)
        .padding(.bottom, 24)
    }

    private var primaryButtonTitle: String {
        step == .interests ? "Continue" : "Done"
    }

    private var canAdvance: Bool {
        switch step {
        case .interests: return selectedInterests.count >= 3
        case .follow: return true
        }
    }

    private func handlePrimaryTap() {
        switch step {
        case .interests:
            step = .follow
        case .follow:
            Task { await complete() }
        }
    }

    private func complete() async {
        isSubmitting = true
        await authStore.completeOnboarding(
            interests: Array(selectedInterests),
            follow: Array(followedUserIds)
        )
        isSubmitting = false
    }
}

/// Simple wrap-flow layout. Used by the interests grid. iOS 17+ has
/// `Layout` protocol; this is a minimal implementation.
struct FlowLayout: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? .infinity
        var rowWidth: CGFloat = 0
        var totalHeight: CGFloat = 0
        var rowMaxHeight: CGFloat = 0

        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if rowWidth + size.width > width {
                totalHeight += rowMaxHeight + spacing
                rowWidth = size.width + spacing
                rowMaxHeight = size.height
            } else {
                rowWidth += size.width + spacing
                rowMaxHeight = max(rowMaxHeight, size.height)
            }
        }
        totalHeight += rowMaxHeight
        return CGSize(width: width, height: totalHeight)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x: CGFloat = bounds.minX
        var y: CGFloat = bounds.minY
        var rowMaxHeight: CGFloat = 0

        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if x + size.width > bounds.maxX {
                x = bounds.minX
                y += rowMaxHeight + spacing
                rowMaxHeight = 0
            }
            subview.place(at: CGPoint(x: x, y: y), proposal: .unspecified)
            x += size.width + spacing
            rowMaxHeight = max(rowMaxHeight, size.height)
        }
    }
}

#Preview {
    OnboardingView()
        .environment(\.authStore, AuthStore())
}
