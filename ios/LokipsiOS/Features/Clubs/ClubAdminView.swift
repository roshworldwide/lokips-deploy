import SwiftUI

/// Club admin panel — approve pending members, promote to admin.
/// Routed via `path.append(MoreRoute.clubAdmin(clubId))`; gated to owners
/// and admins via the club detail's role check.
struct ClubAdminView: View {
    let clubId: String

    @Environment(\.authStore) private var authStore
    @State private var club: Club?
    @State private var members: [ClubMember] = []
    @State private var isLoading = false
    @State private var pendingActionFor: String?  // userId currently being approved/promoted

    private let service = ClubService()

    var body: some View {
        Group {
            if isLoading && members.isEmpty {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if pendingMembers.isEmpty && activeMembers.isEmpty {
                EmptyStateView(
                    systemImage: "person.crop.circle.badge.questionmark",
                    title: "No members yet",
                    message: nil
                )
            } else {
                List {
                    if !pendingMembers.isEmpty {
                        Section("Pending requests (\(pendingMembers.count))") {
                            ForEach(pendingMembers) { member in
                                pendingRow(member)
                            }
                        }
                    }
                    if !activeMembers.isEmpty {
                        Section("Members (\(activeMembers.count))") {
                            ForEach(activeMembers) { member in
                                activeRow(member)
                            }
                        }
                    }
                }
                .listStyle(.insetGrouped)
            }
        }
        .navigationTitle("Manage club")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .refreshable { await load() }
    }

    private var pendingMembers: [ClubMember] {
        members.filter { $0.status == .pending }
    }

    private var activeMembers: [ClubMember] {
        members.filter { $0.status == .active && $0.role != .owner }
    }

    private var isOwner: Bool {
        club?.ownerId == authStore.user?.id
    }

    @ViewBuilder
    private func pendingRow(_ member: ClubMember) -> some View {
        HStack(spacing: 10) {
            UserAvatar(name: member.user.name, imageURL: member.user.avatar, size: 36)
            VStack(alignment: .leading, spacing: 1) {
                Text(member.user.name).font(.system(size: 14, weight: .semibold))
                Text("@\(member.user.username)").font(.system(size: 12)).foregroundStyle(.secondary)
            }
            Spacer()
            Button {
                Task { await approve(member) }
            } label: {
                if pendingActionFor == member.user.id {
                    ProgressView()
                } else {
                    Text("Approve").font(.system(size: 13, weight: .semibold))
                }
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.small)
            .disabled(pendingActionFor == member.user.id)
        }
    }

    @ViewBuilder
    private func activeRow(_ member: ClubMember) -> some View {
        HStack(spacing: 10) {
            UserAvatar(name: member.user.name, imageURL: member.user.avatar, size: 36)
            VStack(alignment: .leading, spacing: 1) {
                Text(member.user.name).font(.system(size: 14, weight: .semibold))
                Text("@\(member.user.username)").font(.system(size: 12)).foregroundStyle(.secondary)
            }
            Spacer()
            roleBadge(member.role)
            if isOwner && member.role == .member {
                Button {
                    Task { await promote(member) }
                } label: {
                    if pendingActionFor == member.user.id {
                        ProgressView()
                    } else {
                        Text("Make admin").font(.system(size: 12, weight: .semibold))
                    }
                }
                .buttonStyle(.bordered)
                .controlSize(.small)
                .disabled(pendingActionFor == member.user.id)
            }
        }
    }

    private func roleBadge(_ role: ClubRole) -> some View {
        Text(role.rawValue.capitalized)
            .font(.system(size: 11, weight: .semibold))
            .padding(.horizontal, 8).padding(.vertical, 3)
            .background(role == .owner ? Color.purple.opacity(0.15) :
                        role == .admin ? Color.blue.opacity(0.15) :
                        Color(.systemGray6))
            .foregroundStyle(role == .owner ? Color.purple :
                             role == .admin ? Color.blue :
                             Color(.label))
            .clipShape(Capsule())
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        async let clubTask: Club? = try? service.fetch(clubId)
        async let memberTask: [ClubMember] = (try? service.members(clubId)) ?? []
        let (c, m) = await (clubTask, memberTask)
        if let c { club = c }
        members = m
    }

    private func approve(_ member: ClubMember) async {
        pendingActionFor = member.user.id
        defer { pendingActionFor = nil }
        do {
            try await service.approveMember(clubId: clubId, userId: member.user.id)
            if let idx = members.firstIndex(where: { $0.id == member.id }) {
                let user = members[idx].user
                let role = members[idx].role
                members[idx] = ClubMember(user: user, role: role, status: .active, joinedAt: members[idx].joinedAt)
            }
            ToastCenter.shared.show("Approved", systemImage: "checkmark.circle.fill", tint: .green)
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't approve",
                                  systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {}
    }

    private func promote(_ member: ClubMember) async {
        pendingActionFor = member.user.id
        defer { pendingActionFor = nil }
        do {
            try await service.promoteToAdmin(clubId: clubId, userId: member.user.id)
            if let idx = members.firstIndex(where: { $0.id == member.id }) {
                let user = members[idx].user
                let status = members[idx].status
                members[idx] = ClubMember(user: user, role: .admin, status: status, joinedAt: members[idx].joinedAt)
            }
            ToastCenter.shared.show("Promoted to admin", systemImage: "checkmark.circle.fill", tint: .green)
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't promote",
                                  systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {}
    }
}
