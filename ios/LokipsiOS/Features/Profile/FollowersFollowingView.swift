import SwiftUI

/// Tabbed followers / following / requests lists — port of Android
/// `FollowersFollowingScreen` / web `FollowersFollowing.tsx`.
///
/// - Requests tab (pending follow requests, Accept/Decline) shows only on
///   the viewer's OWN profile when it's private or requests are pending.
/// - A private account's lists are gated for non-followers.
/// - Own lists get per-row actions: Followers → "Remove", Following →
///   "Unfollow" (both optimistic with rollback).
struct FollowersFollowingView: View {
    enum Tab: Hashable { case followers, following, requests }

    /// Kept for existing call sites (MainTabView passes the signed-in user's
    /// id). When `username` is provided it wins — Android loads by username.
    let userId: String
    var username: String? = nil
    @State var initialTab: Tab = .followers
    @Binding var path: NavigationPath

    @Environment(\.authStore) private var authStore

    @State private var profileUser: User?
    @State private var notFound = false
    @State private var followers: [User] = []
    @State private var following: [User] = []
    @State private var pendingRequests: [User] = []
    /// Per-row in-flight guard (keyed by user id).
    @State private var busy: Set<String> = []
    @State private var isLoading = false
    @State private var loaded = false
    @State private var selectedTab: Tab = .followers

    private let followService = FollowService()
    private let userService = UserService()

    private var isSelf: Bool {
        guard let me = authStore.user?.id else { return false }
        if let profileUser { return profileUser.id == me }
        return userId == me
    }

    private var showRequests: Bool {
        guard let profileUser else { return false }
        return isSelf && (profileUser.isPrivate == true || !pendingRequests.isEmpty)
    }

    /// Followers/following lists are hidden on a private account unless the
    /// viewer is the owner or a follower.
    private var canSeeLists: Bool {
        guard let profileUser else { return false }
        let isPrivate = profileUser.isPrivate == true
        return !isPrivate || isSelf
            || (authStore.user?.followingList.contains(profileUser.id) ?? false)
    }

    /// Fall back to Followers if the Requests tab isn't available.
    private var activeTab: Tab {
        (selectedTab == .requests && !showRequests) ? .followers : selectedTab
    }

    var body: some View {
        VStack(spacing: 0) {
            if isLoading && profileUser == nil {
                Spacer()
                ProgressView()
                Spacer()
            } else if notFound {
                EmptyStateView(systemImage: "person.2", title: "User not found", message: nil)
                    .padding(.top, 40)
                Spacer()
            } else if let owner = profileUser {
                Picker("Tab", selection: $selectedTab) {
                    // Clamped: counts must never render below zero (the
                    // "-1/-2" report — stale payloads predating the backend's
                    // locked-profile count fix could still carry negatives).
                    Text("\(max(0, owner.followers)) Followers").tag(Tab.followers)
                    Text("\(max(0, owner.following)) Following").tag(Tab.following)
                    if showRequests {
                        Text(pendingRequests.isEmpty ? "Requests" : "Requests · \(pendingRequests.count)")
                            .tag(Tab.requests)
                    }
                }
                .pickerStyle(.segmented)
                .padding(.horizontal, 16)
                .padding(.vertical, 8)

                Divider().overlay(Color.lokipsBorder)

                content(owner: owner)
            } else {
                Spacer()
                ProgressView()
                Spacer()
            }
        }
        .background(Color.lokipsBackground)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .principal) {
                if let owner = profileUser {
                    VStack(spacing: 0) {
                        Text(owner.name)
                            .font(LokipsFont.sans(16, .bold)).foregroundStyle(.lokipsInk).lineLimit(1)
                        Text("@\(owner.username)")
                            .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted).lineLimit(1)
                    }
                }
            }
        }
        .onAppear { selectedTab = initialTab }
        .task { await load() }
    }

    // MARK: - Tab content

    @ViewBuilder
    private func content(owner: User) -> some View {
        switch activeTab {
        case .followers:
            if !canSeeLists {
                privateGate(owner.username)
            } else if isLoading && followers.isEmpty {
                loader
            } else if followers.isEmpty {
                EmptyStateView(
                    systemImage: "person.2",
                    title: "No followers",
                    message: "When someone follows this account, they'll show up here."
                )
                .padding(.top, 40)
                Spacer()
            } else {
                // On your OWN list you can drop a follower.
                userList(followers, actionLabel: isSelf ? "Remove" : nil) { user in
                    removeFollower(user)
                }
            }
        case .following:
            if !canSeeLists {
                privateGate(owner.username)
            } else if isLoading && following.isEmpty {
                loader
            } else if following.isEmpty {
                EmptyStateView(
                    systemImage: "person.crop.circle.badge.plus",
                    title: "Not following anyone",
                    message: "When this account follows someone, they'll show up here."
                )
                .padding(.top, 40)
                Spacer()
            } else {
                userList(following, actionLabel: isSelf ? "Unfollow" : nil) { user in
                    unfollow(user)
                }
            }
        case .requests:
            if pendingRequests.isEmpty {
                EmptyStateView(
                    systemImage: "person.2",
                    title: "No pending requests",
                    message: "When someone asks to follow you, they'll show up here."
                )
                .padding(.top, 40)
                Spacer()
            } else {
                ScrollView {
                    LazyVStack(spacing: 0) {
                        ForEach(pendingRequests) { req in
                            userRow(req) {
                                requestActions(for: req)
                            }
                        }
                    }
                }
            }
        }
    }

    private var loader: some View {
        VStack {
            Spacer()
            ProgressView()
            Spacer()
        }
    }

    private func privateGate(_ username: String) -> some View {
        VStack(spacing: 8) {
            Image(systemName: "lock.fill")
                .font(.system(size: 44)).foregroundStyle(.lokipsMuted)
            Text("This account is private")
                .font(LokipsFont.sans(17, .semibold)).foregroundStyle(.lokipsInk)
            Text("Follow @\(username) to see their followers and following.")
                .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                .multilineTextAlignment(.center)
            Spacer()
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 64)
        .padding(.horizontal, 24)
    }

    // MARK: - Rows

    private func userList(_ users: [User], actionLabel: String?, onAction: @escaping (User) -> Void) -> some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                ForEach(users) { user in
                    userRow(user) {
                        if let actionLabel {
                            let isBusy = busy.contains(user.id)
                            Button { onAction(user) } label: {
                                Text(actionLabel)
                                    .font(LokipsFont.sans(13, .semibold))
                                    .foregroundStyle(isBusy ? Color.lokipsMuted : Color.lokipsInk)
                                    .padding(.horizontal, 14).padding(.vertical, 6)
                                    .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
                            }
                            .buttonStyle(.plain)
                            .disabled(isBusy)
                        }
                    }
                }
            }
        }
    }

    /// Avatar + name/@handle/bio row (Android `UserRow`).
    private func userRow(_ user: User, @ViewBuilder trailing: () -> some View) -> some View {
        VStack(spacing: 0) {
            HStack(alignment: .top, spacing: 12) {
                Button { path.append(FeedTabView.Route.profile(user.username)) } label: {
                    HStack(alignment: .top, spacing: 12) {
                        UserAvatar(name: user.name, imageURL: user.avatar, size: 44)
                        VStack(alignment: .leading, spacing: 1) {
                            HStack(spacing: 4) {
                                Text(user.name)
                                    .font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                                if user.isVerified {
                                    VerifiedBadge(userType: user.type, size: 14)
                                }
                                SubscriptionBadge(tier: user.subscriptionTier, size: 13)
                            }
                            Text("@\(user.username)")
                                .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted).lineLimit(1)
                            if !user.bio.isEmpty {
                                Text(user.bio)
                                    .font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
                                    .lineLimit(2)
                                    .padding(.top, 2)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                trailing()
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            Divider().overlay(Color.lokipsBorder).padding(.leading, 72)
        }
    }

    private func requestActions(for req: User) -> some View {
        let isBusy = busy.contains(req.id)
        return HStack(spacing: 8) {
            Button { accept(req) } label: {
                Image(systemName: "checkmark")
                    .font(.system(size: 15, weight: .semibold)).foregroundStyle(.white)
                    .frame(width: 36, height: 36)
                    .background(Color.lokipsBlue.opacity(isBusy ? 0.5 : 1))
                    .clipShape(Circle())
            }
            .buttonStyle(.plain)
            .disabled(isBusy)
            .accessibilityLabel("Accept and follow back")

            Button { decline(req) } label: {
                Image(systemName: "xmark")
                    .font(.system(size: 15, weight: .semibold)).foregroundStyle(.lokipsInk)
                    .frame(width: 36, height: 36)
                    .background(Color.lokipsHover.opacity(isBusy ? 0.5 : 1))
                    .clipShape(Circle())
            }
            .buttonStyle(.plain)
            .disabled(isBusy)
            .accessibilityLabel("Decline")
        }
    }

    // MARK: - Loading

    private func load() async {
        guard !loaded else { return }
        loaded = true
        isLoading = true
        defer { isLoading = false }

        // Resolve the profile owner. Username wins (Android parity); the
        // userId-only path serves existing call sites, which always pass the
        // signed-in user.
        var owner: User?
        if let username, !username.isEmpty {
            owner = try? await userService.byUsername(username)
        } else if let me = authStore.user, me.id == userId {
            owner = me
        } else if let me = authStore.user {
            owner = try? await userService.byUsername(me.username)
        }
        guard let owner else {
            notFound = true
            return
        }
        profileUser = owner

        let ownProfile = owner.id == authStore.user?.id
        let isPrivate = owner.isPrivate == true
        let allowed = !isPrivate || ownProfile
            || (authStore.user?.followingList.contains(owner.id) ?? false)
        if allowed {
            // A 403 on a private account's lists falls through to empty —
            // the gate above is what the viewer sees.
            async let f = (try? followService.followers(of: owner.id)) ?? []
            async let g = (try? followService.following(of: owner.id)) ?? []
            followers = await f
            following = await g
        }
        if ownProfile && isPrivate {
            pendingRequests = (try? await followService.pendingRequests()) ?? []
        }
    }

    // MARK: - Actions

    /// Drop a follower from MY followers list (owner-only, optimistic). The
    /// header count moves with the row — clamped at zero (never "-1", client
    /// 2026-08-16) — and rolls back to the exact prior value on failure.
    private func removeFollower(_ target: User) {
        guard !busy.contains(target.id) else { return }
        busy.insert(target.id)
        followers.removeAll { $0.id == target.id }
        let previousCount = profileUser?.followers
        profileUser?.followers = max(0, (profileUser?.followers ?? 0) - 1)
        Task {
            do {
                try await followService.removeFollower(target.id)
            } catch {
                // Roll the row back if the server refused.
                followers = (followers + [target]).sorted { $0.name < $1.name }
                if let previousCount { profileUser?.followers = max(0, previousCount) }
            }
            busy.remove(target.id)
        }
    }

    /// Stop following someone from MY following list (optimistic; same
    /// clamped count adjustment + exact rollback as removeFollower).
    private func unfollow(_ target: User) {
        guard !busy.contains(target.id) else { return }
        busy.insert(target.id)
        following.removeAll { $0.id == target.id }
        let previousCount = profileUser?.following
        profileUser?.following = max(0, (profileUser?.following ?? 0) - 1)
        Task {
            do {
                _ = try await followService.unfollow(target.id)
            } catch {
                following = (following + [target]).sorted { $0.name < $1.name }
                if let previousCount { profileUser?.following = max(0, previousCount) }
            }
            busy.remove(target.id)
        }
    }

    private func accept(_ requester: User) {
        guard !busy.contains(requester.id) else { return }
        busy.insert(requester.id)
        Task {
            do {
                try await followService.acceptRequest(requester.id)
                pendingRequests.removeAll { $0.id == requester.id }
                // The accepted user is now a follower — count and list both
                // move (the header count previously stayed frozen).
                profileUser?.followers += 1
                if let owner = profileUser,
                   let refreshed = try? await followService.followers(of: owner.id) {
                    followers = refreshed
                }
            } catch {
                // keep the row so the user can retry
            }
            busy.remove(requester.id)
        }
    }

    private func decline(_ requester: User) {
        guard !busy.contains(requester.id) else { return }
        busy.insert(requester.id)
        Task {
            do {
                try await followService.declineRequest(requester.id)
                pendingRequests.removeAll { $0.id == requester.id }
            } catch {
                // keep the row so the user can retry
            }
            busy.remove(requester.id)
        }
    }
}
