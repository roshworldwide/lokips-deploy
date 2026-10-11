import SwiftUI

/// A person with a Follow button — Search's People tab and its People
/// results. The name side opens the profile; Follow follows or unfollows in
/// place (a private account turns it into a request).
struct PersonFollowRow: View {
    let user: User
    let onOpen: () -> Void

    @Environment(\.authStore) private var authStore
    /// What this row last learned from the server; nil until the first tap.
    @State private var following: Bool?

    private let followService = FollowService()

    private var isFollowing: Bool {
        following ?? (authStore.user?.followingList.contains(user.id) ?? false)
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                Button(action: onOpen) {
                    HStack(spacing: 10) {
                        UserAvatar(name: user.name, imageURL: user.avatar, size: 42)
                        VStack(alignment: .leading, spacing: 1) {
                            HStack(spacing: 4) {
                                Text(user.name)
                                    .font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                                if user.isVerified { VerifiedBadge(userType: user.type, size: 14) }
                                SubscriptionBadge(tier: user.subscriptionTier, size: 13)
                            }
                            Text("@\(user.username)")
                                .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted).lineLimit(1)
                            if !user.bio.isEmpty {
                                Text(user.bio)
                                    .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted).lineLimit(2)
                            }
                            Text("\(CompactNumber.format(user.followers)) followers")
                                .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                        }
                        Spacer(minLength: 0)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                if user.id != authStore.user?.id {
                    FollowPillButton(isFollowing: isFollowing) { toggleFollow() }
                }
            }
            .padding(.horizontal, 16).padding(.vertical, 10)
            Divider().overlay(Color.lokipsBorder).padding(.leading, 68)
        }
    }

    private func toggleFollow() {
        let wasFollowing = isFollowing
        Task {
            do {
                let result = wasFollowing
                    ? try await followService.unfollow(user.id)
                    : try await followService.follow(user.id)
                following = result.isFollowing
                authStore.setFollowing(userId: user.id, following: result.isFollowing,
                                       requested: result.pending, followers: result.followers)
                if result.pending {
                    ToastCenter.shared.show("Requested to follow @\(user.username)", systemImage: "person.badge.clock")
                }
            } catch {
            }
        }
    }
}
