import SwiftUI

/// Two-step onboarding after signup — native rendering of the web onboarding
/// (`src/pages/Auth.tsx`):
///   Step 1: pick ≥3 interest topics (chips)
///   Step 2: follow ≥3 suggested accounts
/// Completion POSTs to `/auth/onboarding`; RootView routes to MainTabView.
struct OnboardingView: View {
    @Environment(\.authStore) private var authStore

    @State private var selectedInterests: Set<String> = []
    @State private var followedUserIds: Set<String> = []
    @State private var suggestedUsers: [User] = []
    @State private var step: Step = .interests
    @State private var isSubmitting: Bool = false

    private let userService = UserService()

    enum Step { case interests, follow }

    // Mirrors the web's TOPICS list (src/pages/Auth.tsx).
    private let topics: [String] = [
        "AI & ML", "Web Dev", "Mobile Dev", "Blockchain", "Data Science",
        "Design", "DevOps", "Security", "Open Source", "Startups",
        "Gaming", "Finance", "Science", "Education", "Photography",
        "Technology", "Business", "News", "Creative", "Lifestyle",
    ]

    var body: some View {
        VStack {
            VStack(alignment: .leading, spacing: 0) {
                switch step {
                case .interests: interestsBody
                case .follow: followBody
                }
                footer
            }
            .lokipsCard(padding: 32)
            .frame(maxWidth: 500)
            .padding(16)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.lokipsBackground.ignoresSafeArea())
    }

    // MARK: - Step 1: interests

    private var interestsBody: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("What are you interested in?")
                .font(LokipsFont.sans(24, .bold))
                .foregroundStyle(.lokipsInk)
                .padding(.bottom, 8)
            Text("Select topics to personalize your feed")
                .font(LokipsFont.sans(16))
                .foregroundStyle(.lokipsMuted)
                .padding(.bottom, 24)

            ScrollView {
                FlowLayout(spacing: 8) {
                    ForEach(topics, id: \.self) { topic in
                        let isSelected = selectedInterests.contains(topic)
                        Button {
                            if isSelected { selectedInterests.remove(topic) } else { selectedInterests.insert(topic) }
                        } label: {
                            Text(topic)
                                .font(LokipsFont.sans(14, .medium))
                                .padding(.horizontal, 16)
                                .padding(.vertical, 8)
                                .foregroundStyle(isSelected ? .white : Color.lokipsInk)
                                .background(isSelected ? Color.lokipsBlue : .clear)
                                .overlay(Capsule().stroke(isSelected ? Color.lokipsBlue : Color.lokipsBorder, lineWidth: 1))
                                .clipShape(Capsule())
                        }
                    }
                }
            }
            .frame(maxHeight: 320)
            .padding(.bottom, 16)
        }
    }

    // MARK: - Step 2: follow

    private var followBody: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Suggested accounts to follow")
                .font(LokipsFont.sans(24, .bold))
                .foregroundStyle(.lokipsInk)
                .padding(.bottom, 8)
            Text("Follow at least 3 accounts")
                .font(LokipsFont.sans(16))
                .foregroundStyle(.lokipsMuted)
                .padding(.bottom, 24)

            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    if suggestedUsers.isEmpty {
                        Text("Loading suggestions…")
                            .font(LokipsFont.sans(15))
                            .foregroundStyle(.lokipsMuted)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 16)
                    }
                    // Lokips' own accounts sit at the top for every new user;
                    // anything matched to their chosen interests follows under
                    // its own heading.
                    let internalAccounts = suggestedUsers.filter { $0.suggestionReason == "internal" }
                    let recommended = suggestedUsers.filter { $0.suggestionReason != "internal" }
                    ForEach(internalAccounts) { user in
                        suggestionRow(user)
                    }
                    if !recommended.isEmpty {
                        Text("Recommended accounts")
                            .font(LokipsFont.sans(15, .bold))
                            .foregroundStyle(.lokipsInk)
                            .padding(.top, 8)
                        ForEach(recommended) { user in
                            suggestionRow(user)
                        }
                    }
                }
            }
            .frame(maxHeight: 360)
            .padding(.bottom, 16)
        }
        .task {
            // Accounts to follow at signup: Lokips' own accounts first, for
            // everyone, then accounts matched to the interests chosen on the
            // previous step (client 2026-08-10). This used to call
            // `search("a")`, which just returned whoever happened to have an
            // "a" in their name.
            guard suggestedUsers.isEmpty else { return }
            if let users = try? await userService.suggested(
                limit: 12,
                interests: Array(selectedInterests),
                context: "signup"
            ) {
                suggestedUsers = users.filter { $0.id != authStore.user?.id }
            }
        }
    }

    private func suggestionRow(_ user: User) -> some View {
        let isFollowing = followedUserIds.contains(user.id)
        return HStack(spacing: 12) {
            UserAvatar(name: user.name, imageURL: user.avatar, size: 48)
            VStack(alignment: .leading, spacing: 1) {
                Text(user.name).font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                Text("@\(user.username)").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                if !user.bio.isEmpty {
                    Text(user.bio).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted).lineLimit(1)
                }
            }
            Spacer()
            Button {
                if isFollowing { followedUserIds.remove(user.id) } else { followedUserIds.insert(user.id) }
            } label: {
                Text(isFollowing ? "Following" : "Follow")
                    .font(LokipsFont.sans(14, .bold))
                    .foregroundStyle(isFollowing ? Color.lokipsInk : .white)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 6)
                    .background(isFollowing ? Color.clear : Color.lokipsBlue)
                    .overlay(Capsule().stroke(isFollowing ? Color.lokipsBorder : Color.clear, lineWidth: 1))
                    .clipShape(Capsule())
            }
        }
        .padding(12)
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.lokipsBorder, lineWidth: 1))
    }

    // MARK: - Footer

    private var footer: some View {
        HStack {
            Text(counterText)
                .font(LokipsFont.sans(14))
                .foregroundStyle(.lokipsMuted)
            Spacer()
            Button {
                handlePrimaryTap()
            } label: {
                HStack(spacing: 6) {
                    if isSubmitting { ProgressView().tint(.white) }
                    Text(primaryButtonTitle)
                        .font(LokipsFont.sans(15, .bold))
                        .foregroundStyle(.white)
                }
                .padding(.horizontal, 24)
                .padding(.vertical, 10)
                .background(canAdvance ? Color.lokipsBlue : Color.lokipsBlueDisabled)
                .clipShape(Capsule())
            }
            .disabled(!canAdvance || isSubmitting)
        }
        .padding(.top, 8)
    }

    private var counterText: String {
        switch step {
        case .interests:
            return selectedInterests.count < 3 ? "Select \(3 - selectedInterests.count) more" : "\(selectedInterests.count) selected ✓"
        case .follow:
            return followedUserIds.count < 3 ? "Follow \(3 - followedUserIds.count) more" : "\(followedUserIds.count) followed ✓"
        }
    }

    private var primaryButtonTitle: String { step == .interests ? "Next →" : "Finish →" }

    private var canAdvance: Bool {
        switch step {
        case .interests: return selectedInterests.count >= 3
        case .follow: return followedUserIds.count >= 3
        }
    }

    private func handlePrimaryTap() {
        switch step {
        case .interests: step = .follow
        case .follow: Task { await complete() }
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

/// Simple wrap-flow layout used by the interests grid.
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
