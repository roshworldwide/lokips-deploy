import SwiftUI
import PhotosUI

/// Tabs in the club admin dashboard — mirrors Android `ClubAdminScreen` /
/// web ClubAdminDashboard.tsx + ClubManage.tsx.
enum ClubAdminTab: String, CaseIterable {
    case overview = "Overview"
    case members = "Members"
    case requests = "Join Requests"
    case reported = "Reported Posts"
    case announcements = "Announcements"
    case rules = "Rules"
    case settings = "Settings"
}

/// In-memory announcement (no backend endpoint — same gap as Android/web,
/// where announcements live in localStorage).
struct ClubAdminAnnouncement: Identifiable {
    let id: String
    let authorName: String
    let authorHandle: String
    let content: String
    let createdAt: Int64
    var likes = 0
    var comments = 0
}

/// Club admin dashboard — full port of Android `ClubAdminScreen`: Overview,
/// Members (search/filter/overflow actions), Join Requests (approve/deny +
/// status filter), Reported Posts, Announcements (composer), Rules, and
/// Settings (club info, privacy, appearance, danger zone).
/// Routed via `path.append(MoreRoute.clubAdmin(clubId))`; gated to owners
/// and admins via the club detail's role check.
struct ClubAdminView: View {
    let clubId: String
    /// Navigation path of the enclosing stack — MoreRouteView passes its own
    /// path so member rows can push profiles.
    var path: Binding<NavigationPath>?

    @Environment(\.authStore) private var authStore
    @Environment(\.dismiss) private var dismiss

    @State private var club: Club?
    @State private var members: [ClubMember] = []
    /// Join requests from the response's dedicated `pending` array — the
    /// server returns `{ members: [active only], pending?: [...] }` with
    /// `pending` present only for an owner/admin viewer.
    @State private var pendingRequests: [ClubMember] = []
    @State private var postsCount = 0
    @State private var isLoading = false
    @State private var pendingActionFor: String?  // userId with an in-flight action
    @State private var selectedTab: ClubAdminTab = .overview

    /// Rules are client-side only (no backend rules column — same as Android).
    @State private var rulesText = ""
    @State private var announcements: [ClubAdminAnnouncement] = []

    private let service = ClubService()

    // MARK: - Derived

    /// Requests to act on: the server `pending` array (+ any legacy pending rows).
    private var pending: [ClubMember] {
        var seen = Set<String>()
        return (pendingRequests + members.filter { $0.status == .pending })
            .filter { seen.insert($0.id).inserted }
    }

    private var activeMembers: [ClubMember] {
        members.filter { $0.status == .active }
            .sorted { rank($0.role) < rank($1.role) }
    }

    private func rank(_ role: ClubRole) -> Int {
        switch role {
        case .owner: return 0
        case .admin: return 1
        case .member: return 2
        }
    }

    private var isOwner: Bool {
        club?.ownerId == authStore.user?.id
    }

    private var visibleTabs: [ClubAdminTab] {
        ClubAdminTab.allCases.filter { $0 != .requests || club?.isPrivate == true }
    }

    // MARK: - Body

    var body: some View {
        Group {
            if isLoading && club == nil {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let club {
                content(club)
            } else {
                EmptyStateView(
                    systemImage: "person.crop.circle.badge.questionmark",
                    title: "Club not found",
                    message: nil
                )
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .principal) {
                VStack(spacing: 0) {
                    Text("Manage: \(club?.name ?? "Club")")
                        .font(LokipsFont.sans(17, .semibold))
                        .foregroundStyle(.lokipsInk)
                        .lineLimit(1)
                    Text("Club Admin Dashboard")
                        .font(LokipsFont.sans(12))
                        .foregroundStyle(.lokipsMuted)
                }
            }
        }
        .task { await load() }
        .refreshable { await load() }
    }

    private func content(_ club: Club) -> some View {
        VStack(spacing: 0) {
            identityHeader(club)
            tabBar
            Divider().overlay(Color.lokipsBorder)
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    switch selectedTab {
                    case .overview: overviewTab(club)
                    case .members: membersTabView(club)
                    case .requests: requestsTab
                    case .reported: reportedTab
                    case .announcements: announcementsTab
                    case .rules: rulesTab
                    case .settings: settingsTab(club)
                    }
                }
                .padding(16)
            }
        }
        .sheet(isPresented: $showAnnouncementComposer) {
            AnnouncementComposer { text in
                postAnnouncement(text)
            }
        }
        .alert("Delete announcement", isPresented: Binding(
            get: { announcementPendingDelete != nil },
            set: { if !$0 { announcementPendingDelete = nil } }
        )) {
            Button("Cancel", role: .cancel) { announcementPendingDelete = nil }
            Button("Delete", role: .destructive) {
                if let id = announcementPendingDelete { deleteAnnouncement(id) }
                announcementPendingDelete = nil
            }
        } message: {
            Text("Delete this announcement?")
        }
    }

    /// Club identity header (avatar, name, @slug, member count, privacy).
    private func identityHeader(_ club: Club) -> some View {
        HStack(spacing: 12) {
            UserAvatar(name: club.name, imageURL: club.avatar, size: 56)
            VStack(alignment: .leading, spacing: 2) {
                Text(club.name).font(LokipsFont.sans(20, .bold)).foregroundStyle(.lokipsInk)
                HStack(spacing: 6) {
                    Text("@\(club.slug)")
                    Text("·")
                    Text("\(CompactNumber.format(club.memberCount)) members")
                    Text("·")
                    Image(systemName: club.isPrivate ? "lock.fill" : "globe")
                        .font(.system(size: 11))
                    Text(club.isPrivate ? "Private" : "Public")
                }
                .font(LokipsFont.sans(13))
                .foregroundStyle(.lokipsMuted)
            }
            Spacer()
        }
        .padding(.horizontal, 16).padding(.vertical, 12)
    }

    private var tabBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 0) {
                ForEach(visibleTabs, id: \.self) { tab in
                    Button { selectedTab = tab } label: {
                        VStack(spacing: 8) {
                            Text(tab.rawValue)
                                .font(LokipsFont.sans(14, selectedTab == tab ? .bold : .regular))
                                .foregroundStyle(selectedTab == tab ? Color.lokipsInk : Color.lokipsMuted)
                            Capsule()
                                .fill(selectedTab == tab ? Color.lokipsBlue : Color.clear)
                                .frame(width: 28, height: 3)
                        }
                        .padding(.horizontal, 16).padding(.vertical, 12)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    // MARK: - Overview

    @ViewBuilder
    private func overviewTab(_ club: Club) -> some View {
        sectionTitle("Club Statistics", "chart.line.uptrend.xyaxis")
        HStack(spacing: 12) {
            statCard(CompactNumber.format(club.memberCount), "Members")
            statCard("\(postsCount)", "Posts")
        }
        HStack(spacing: 12) {
            statCard("\(pending.count)", "Pending")
            statCard("0", "Reported")
        }

        sectionTitle("Activity This Week", "calendar")
        VStack(alignment: .leading, spacing: 12) {
            activityRow("person.2.fill", "156", "new members joined")
            activityRow("message.fill", "89", "new posts created")
            activityRow("heart.fill", "1.2K", "likes across all posts")
            activityRow("message.fill", "234", "replies made")
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .adminCard(radius: 16)

        sectionTitle("Quick Actions", "gearshape.fill")
        quickAction("pencil", "Edit Club Info") { selectedTab = .settings }
        quickAction("bell.fill", "Create Announcement") { selectedTab = .announcements }
        quickAction("person.2.fill", "View Members") { selectedTab = .members }
        quickAction("gearshape.fill", "Club Settings") { selectedTab = .settings }
    }

    private func statCard(_ number: String, _ label: String) -> some View {
        VStack(spacing: 4) {
            Text(number).font(LokipsFont.sans(28, .bold)).foregroundStyle(.lokipsInk)
            Text(label).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
        }
        .padding(20)
        .frame(maxWidth: .infinity)
        .adminCard(radius: 16)
    }

    private func activityRow(_ systemImage: String, _ value: String, _ label: String) -> some View {
        HStack(spacing: 12) {
            Image(systemName: systemImage)
                .font(.system(size: 16))
                .foregroundStyle(Color.lokipsBlue)
            (Text(value).font(LokipsFont.sans(14, .bold))
                + Text(" \(label)").font(LokipsFont.sans(14)))
                .foregroundStyle(.lokipsInk)
        }
    }

    private func quickAction(_ systemImage: String, _ label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Image(systemName: systemImage)
                    .font(.system(size: 16))
                    .foregroundStyle(.lokipsInk)
                Text(label).font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                Spacer()
            }
            .padding(16)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .adminCard(radius: 12, filled: false)
    }

    // MARK: - Members

    private enum MemberFilter: String, CaseIterable {
        case all = "All", recent = "Recent", active = "Most Active"
    }

    @State private var memberSearch = ""
    @State private var memberFilter: MemberFilter = .all

    @ViewBuilder
    private func membersTabView(_ club: Club) -> some View {
        sectionTitle("Members (\(club.memberCount))", "person.2.fill")

        TextField("Search members...", text: $memberSearch)
            .textFieldStyle(LokipsTextFieldStyle())
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()

        HStack(spacing: 8) {
            ForEach(MemberFilter.allCases, id: \.self) { f in
                filterChip(f.rawValue, selected: memberFilter == f) { memberFilter = f }
            }
        }

        let filtered = filteredMembers
        if filtered.isEmpty {
            EmptyStateView(systemImage: "person.crop.circle.badge.questionmark",
                           title: "No members yet", message: nil)
        } else {
            VStack(spacing: 8) {
                ForEach(filtered) { member in
                    AdminMemberRow(
                        member: member,
                        clubName: club.name,
                        canManage: isOwner && member.role == .member,
                        busy: pendingActionFor == member.user.id,
                        onOpenProfile: { openProfile(member.user.username) },
                        onMakeAdmin: { Task { await promote(member) } },
                        onMute: { mute(member) },
                        onBan: { ban(member) },
                        onRemove: { remove(member) }
                    )
                }
            }
        }
    }

    private var filteredMembers: [ClubMember] {
        var list = activeMembers.filter {
            memberSearch.isEmpty
                || $0.user.name.localizedCaseInsensitiveContains(memberSearch)
                || $0.user.username.localizedCaseInsensitiveContains(memberSearch)
        }
        if memberFilter == .recent {
            list.sort { $0.joinedAt > $1.joinedAt }
        }
        return list
    }

    // MARK: - Join Requests

    private enum RequestFilter: String, CaseIterable {
        case pending = "Pending", approved = "Approved", denied = "Denied"
    }

    @State private var requestFilter: RequestFilter = .pending

    @ViewBuilder
    private var requestsTab: some View {
        sectionTitle("Join Requests (\(pending.count) pending)", "bell.fill")

        HStack(spacing: 8) {
            ForEach(RequestFilter.allCases, id: \.self) { f in
                filterChip(f.rawValue, selected: requestFilter == f) { requestFilter = f }
            }
        }

        let list: [ClubMember] = switch requestFilter {
        case .pending: pending
        case .approved: activeMembers
        case .denied: []
        }

        if list.isEmpty {
            EmptyStateView(systemImage: "bell.fill",
                           title: "No \(requestFilter.rawValue.lowercased()) join requests",
                           message: nil)
        } else {
            VStack(spacing: 12) {
                ForEach(list) { member in
                    requestRow(member, showActions: requestFilter == .pending)
                }
            }
        }
    }

    private func requestRow(_ member: ClubMember, showActions: Bool) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Button { openProfile(member.user.username) } label: {
                HStack(alignment: .top, spacing: 10) {
                    UserAvatar(name: member.user.name, imageURL: member.user.avatar, size: 44)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(member.user.name)
                            .font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
                        Text("@\(member.user.username)")
                            .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                        Text("Requested \(RelativeTime.short(fromUnixMs: member.joinedAt))")
                            .font(LokipsFont.sans(11)).foregroundStyle(.lokipsMuted)
                    }
                    Spacer()
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            if showActions {
                let busy = pendingActionFor == member.user.id
                HStack(spacing: 8) {
                    Button("Approve") { Task { await approve(member) } }
                        .buttonStyle(LokipsPillButtonStyle(kind: .filled, isEnabled: !busy, height: 40, fontSize: 14))
                        .disabled(busy)
                    Button("Deny") { Task { await deny(member) } }
                        .buttonStyle(LokipsPillButtonStyle(kind: .outline, isEnabled: !busy, height: 40, fontSize: 14))
                        .disabled(busy)
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .adminCard()
    }

    // MARK: - Reported

    @ViewBuilder
    private var reportedTab: some View {
        sectionTitle("Reported Posts (0)", "flag")
        EmptyStateView(
            systemImage: "flag",
            title: "No reported posts",
            message: "When members report posts, they will appear here for review"
        )
    }

    // MARK: - Announcements

    @State private var showAnnouncementComposer = false
    @State private var announcementPendingDelete: String?

    @ViewBuilder
    private var announcementsTab: some View {
        HStack {
            Text("Announcements").font(LokipsFont.sans(18, .bold)).foregroundStyle(.lokipsInk)
            Spacer()
            smallPillButton("+ New Announcement") { showAnnouncementComposer = true }
        }

        if announcements.isEmpty {
            EmptyStateView(
                systemImage: "bell.fill",
                title: "No announcements yet.",
                message: "Create your first announcement to notify all members."
            )
        } else {
            VStack(spacing: 12) {
                ForEach(announcements) { a in
                    announcementCard(a)
                }
            }
        }
    }

    private func announcementCard(_ a: ClubAdminAnnouncement) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("📢 ANNOUNCEMENT")
                .font(LokipsFont.sans(10, .bold))
                .foregroundStyle(Color.lokipsBlue)
            HStack(spacing: 6) {
                Text(a.authorName).font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
                Text(a.authorHandle).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                Text("·").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                Text(RelativeTime.short(fromUnixMs: a.createdAt))
                    .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            }
            Text(a.content).font(LokipsFont.sans(15)).foregroundStyle(.lokipsInk)
            HStack(spacing: 16) {
                Text("💬 \(a.comments)").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                Text("❤️ \(a.likes)").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                Spacer()
                Button {
                    announcementPendingDelete = a.id
                } label: {
                    Text("Delete")
                        .font(LokipsFont.sans(12, .semibold))
                        .foregroundStyle(.lokipsError)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .adminCard()
    }

    // MARK: - Rules

    @ViewBuilder
    private var rulesTab: some View {
        Text("Club Rules").font(LokipsFont.sans(18, .bold)).foregroundStyle(.lokipsInk)
        TextField("Enter club rules (one per line)...", text: $rulesText, axis: .vertical)
            .lineLimit(9...20)
            .textFieldStyle(LokipsTextFieldStyle())
        Button("Save Rules") { saveRules(rulesText) }
            .buttonStyle(LokipsPillButtonStyle(kind: .filled, height: 44))
            .frame(width: 160)
    }

    // MARK: - Settings

    @State private var settingsName = ""
    @State private var settingsDescription = ""
    @State private var settingsCategory = ""
    @State private var settingsTags = ""
    @State private var settingsIsPrivate = false
    @State private var settingsRules = ""
    @State private var settingsHydratedFor: String?
    @State private var settingsAvatarPicker: PhotosPickerItem?
    @State private var settingsBannerPicker: PhotosPickerItem?
    @State private var appearanceUploading = false
    @State private var showDeleteConfirm = false
    @State private var deleteConfirmText = ""

    private let uploadService = UploadService()

    @ViewBuilder
    private func settingsTab(_ club: Club) -> some View {
        // Club Information
        Text("Club Information").font(LokipsFont.sans(18, .bold)).foregroundStyle(.lokipsInk)
        fieldLabel("Club Name")
        TextField("Enter club name", text: $settingsName)
            .textFieldStyle(LokipsTextFieldStyle())
        fieldLabel("Club ID (cannot be changed)")
        Text("@\(club.slug)")
            .font(LokipsFont.sans(15))
            .foregroundStyle(.lokipsMuted)
            .padding(.horizontal, 12).padding(.vertical, 14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.lokipsHover)
            .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color.lokipsBorder, lineWidth: 1))
            .clipShape(RoundedRectangle(cornerRadius: 8))
        fieldLabel("Description")
        TextField("Enter club description", text: $settingsDescription, axis: .vertical)
            .lineLimit(4...10)
            .textFieldStyle(LokipsTextFieldStyle())
        fieldLabel("Category")
        TextField("Category", text: $settingsCategory)
            .textFieldStyle(LokipsTextFieldStyle())
        fieldLabel("Tags")
        TextField("Comma-separated tags", text: $settingsTags)
            .textFieldStyle(LokipsTextFieldStyle())
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
        Button("Save Changes") {
            Task { await saveClubInfo() }
        }
        .buttonStyle(LokipsPillButtonStyle(kind: .filled, height: 44))
        .frame(width: 180)

        // Club Rules
        Text("Club Rules").font(LokipsFont.sans(18, .bold)).foregroundStyle(.lokipsInk)
            .padding(.top, 8)
        TextField("Enter club rules (one per line)", text: $settingsRules, axis: .vertical)
            .lineLimit(6...14)
            .textFieldStyle(LokipsTextFieldStyle())
        Button("Save Rules") { saveRules(settingsRules) }
            .buttonStyle(LokipsPillButtonStyle(kind: .filled, height: 44))
            .frame(width: 160)

        // Privacy
        Text("Privacy").font(LokipsFont.sans(18, .bold)).foregroundStyle(.lokipsInk)
            .padding(.top, 8)
        privacyOption("Public Club", "Anyone can join and view posts",
                      selected: !settingsIsPrivate) { settingsIsPrivate = false }
        privacyOption("Private Club", "Members must request to join",
                      selected: settingsIsPrivate) { settingsIsPrivate = true }
        Button("Save Privacy") {
            Task { await savePrivacy() }
        }
        .buttonStyle(LokipsPillButtonStyle(kind: .filled, height: 44))
        .frame(width: 160)

        // Club Appearance
        Text("Club Appearance").font(LokipsFont.sans(18, .bold)).foregroundStyle(.lokipsInk)
            .padding(.top, 8)
        fieldLabel("Avatar")
        PhotosPicker(selection: $settingsAvatarPicker, matching: .images) {
            appearanceButtonLabel("Change Avatar")
        }
        .buttonStyle(.plain)
        fieldLabel("Banner")
        PhotosPicker(selection: $settingsBannerPicker, matching: .images) {
            appearanceButtonLabel("Change Banner")
        }
        .buttonStyle(.plain)
        if appearanceUploading {
            HStack(spacing: 8) {
                ProgressView().controlSize(.small)
                Text("Uploading...").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
            }
        }

        // Danger Zone
        dangerZone(club)
            .padding(.top, 8)
    }

    private func appearanceButtonLabel(_ label: String) -> some View {
        HStack(spacing: 8) {
            Image(systemName: "square.and.arrow.up")
                .font(.system(size: 14))
                .foregroundStyle(.lokipsInk)
            Text(label).font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
        }
        .padding(.horizontal, 16).padding(.vertical, 10)
        .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
        .contentShape(Capsule())
    }

    private func privacyOption(_ title: String, _ subtitle: String,
                               selected: Bool, onClick: @escaping () -> Void) -> some View {
        Button(action: onClick) {
            HStack(spacing: 12) {
                ZStack {
                    Circle()
                        .stroke(selected ? Color.lokipsBlue : Color.lokipsBorder, lineWidth: 2)
                        .frame(width: 20, height: 20)
                    if selected {
                        Circle().fill(Color.lokipsBlue).frame(width: 10, height: 10)
                    }
                }
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                    Text(subtitle).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                }
                Spacer()
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder
    private func dangerZone(_ club: Club) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 8) {
                Image(systemName: "exclamationmark.triangle")
                    .font(.system(size: 18))
                    .foregroundStyle(.lokipsError)
                Text("Danger Zone").font(LokipsFont.sans(18, .bold)).foregroundStyle(.lokipsError)
            }

            // Transfer Admin
            VStack(alignment: .leading, spacing: 8) {
                Text("Transfer Admin").font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                Text("Transfer admin role to another member. You will become a regular member.")
                    .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                Button {
                    // No transfer endpoint — same gap as Android.
                    ToastCenter.shared.show("Select a member from the Members tab to transfer the admin role")
                } label: {
                    Text("Transfer Admin")
                        .font(LokipsFont.sans(14, .semibold))
                        .foregroundStyle(.lokipsError)
                        .padding(.horizontal, 16).padding(.vertical, 10)
                        .overlay(Capsule().stroke(Color.lokipsError, lineWidth: 1))
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
            }

            // Delete Club
            VStack(alignment: .leading, spacing: 8) {
                Text("Delete Club").font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                Text("Permanently delete this club and all its posts. This action cannot be undone.")
                    .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                if !showDeleteConfirm {
                    Button {
                        showDeleteConfirm = true
                    } label: {
                        Text("Delete Club")
                            .font(LokipsFont.sans(14, .semibold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 16).padding(.vertical, 10)
                            .background(Color.lokipsError)
                            .clipShape(Capsule())
                    }
                    .buttonStyle(.plain)
                } else {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Type the club name \"\(club.name)\" to confirm deletion:")
                            .font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsInk)
                        TextField("Enter club name", text: $deleteConfirmText)
                            .textFieldStyle(LokipsTextFieldStyle())
                        HStack(spacing: 8) {
                            Button {
                                deleteClub()
                            } label: {
                                Text("Confirm Delete")
                                    .font(LokipsFont.sans(14, .semibold))
                                    .foregroundStyle(.white)
                                    .padding(.horizontal, 16).padding(.vertical, 10)
                                    .background(deleteConfirmText == club.name
                                                ? Color.lokipsError
                                                : Color.lokipsError.opacity(0.4))
                                    .clipShape(Capsule())
                            }
                            .buttonStyle(.plain)
                            .disabled(deleteConfirmText != club.name)
                            Button {
                                showDeleteConfirm = false
                                deleteConfirmText = ""
                            } label: {
                                Text("Cancel")
                                    .font(LokipsFont.sans(14, .semibold))
                                    .foregroundStyle(.lokipsInk)
                                    .padding(.horizontal, 16).padding(.vertical, 10)
                                    .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
                                    .contentShape(Capsule())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.lokipsError.opacity(0.10))
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsError, lineWidth: 1))
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsError, lineWidth: 2))
        .onChange(of: settingsAvatarPicker) { _, item in
            Task { await uploadAppearance(item, isAvatar: true) }
        }
        .onChange(of: settingsBannerPicker) { _, item in
            Task { await uploadAppearance(item, isAvatar: false) }
        }
    }

    // MARK: - Shared chrome

    private func sectionTitle(_ title: String, _ systemImage: String) -> some View {
        HStack(spacing: 8) {
            Image(systemName: systemImage)
                .font(.system(size: 18))
                .foregroundStyle(.lokipsInk)
            Text(title).font(LokipsFont.sans(17, .semibold)).foregroundStyle(.lokipsInk)
        }
    }

    private func fieldLabel(_ text: String) -> some View {
        Text(text).font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsInk)
    }

    private func filterChip(_ label: String, selected: Bool, onClick: @escaping () -> Void) -> some View {
        Button(action: onClick) {
            Text(label)
                .font(LokipsFont.sans(13, .semibold))
                .foregroundStyle(selected ? Color.white : Color.lokipsInk)
                .padding(.horizontal, 14).padding(.vertical, 7)
                .background(selected ? Color.lokipsBlue : Color.clear)
                .overlay(Capsule().stroke(selected ? Color.lokipsBlue : Color.lokipsBorder, lineWidth: 1))
                .clipShape(Capsule())
        }
        .buttonStyle(.plain)
    }

    private func smallPillButton(_ text: String, enabled: Bool = true,
                                 onClick: @escaping () -> Void) -> some View {
        Button(action: onClick) {
            Text(text)
                .font(LokipsFont.sans(14, .semibold))
                .foregroundStyle(.white)
                .padding(.horizontal, 16).padding(.vertical, 9)
                .background(enabled ? Color.lokipsBlue : Color.lokipsBlueDisabled)
                .clipShape(Capsule())
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
    }

    private func openProfile(_ username: String) {
        path?.wrappedValue.append(FeedTabView.Route.profile(username))
    }

    // MARK: - Data + actions

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        async let clubTask: Club? = try? service.fetch(clubId)
        async let membersTask = try? service.membersWithPending(clubId)
        async let postsTask: [Post] = (try? service.posts(clubId)) ?? []
        let (c, env, posts) = await (clubTask, membersTask, postsTask)
        if let c {
            club = c
            hydrateSettings(c)
        }
        members = env?.members ?? []
        pendingRequests = env?.pending ?? []
        postsCount = posts.count
    }

    private func hydrateSettings(_ club: Club) {
        guard settingsHydratedFor != club.id else { return }
        settingsHydratedFor = club.id
        settingsName = club.name
        settingsDescription = club.description
        settingsCategory = club.category ?? ""
        settingsTags = club.tags.joined(separator: ", ")
        settingsIsPrivate = club.isPrivate
        settingsRules = rulesText
    }

    private func approve(_ member: ClubMember) async {
        guard pendingActionFor == nil else { return }
        pendingActionFor = member.user.id
        defer { pendingActionFor = nil }
        do {
            try await service.approveMember(clubId: clubId, userId: member.user.id)
            // Move the request into the active-members list.
            let approved = ClubMember(user: member.user, role: member.role,
                                      status: .active, joinedAt: member.joinedAt)
            members.removeAll { $0.id == member.id }
            members.append(approved)
            pendingRequests.removeAll { $0.id == member.id }
            ToastCenter.shared.show("Approved @\(member.user.username)")
        } catch {
            ToastCenter.shared.show("Couldn't approve")
        }
    }

    /// Deny a join request — server marks it 'declined'; the user may re-request.
    private func deny(_ member: ClubMember) async {
        guard pendingActionFor == nil else { return }
        pendingActionFor = member.user.id
        defer { pendingActionFor = nil }
        do {
            try await service.denyMember(clubId: clubId, userId: member.user.id)
            members.removeAll { $0.id == member.id }
            pendingRequests.removeAll { $0.id == member.id }
            ToastCenter.shared.show("Denied @\(member.user.username)'s request")
        } catch {
            ToastCenter.shared.show("Couldn't deny the request. Try again.")
        }
    }

    private func promote(_ member: ClubMember) async {
        guard pendingActionFor == nil else { return }
        pendingActionFor = member.user.id
        defer { pendingActionFor = nil }
        do {
            try await service.promoteToAdmin(clubId: clubId, userId: member.user.id)
            if let idx = members.firstIndex(where: { $0.id == member.id }) {
                members[idx] = ClubMember(user: member.user, role: .admin,
                                          status: member.status, joinedAt: member.joinedAt)
            }
            ToastCenter.shared.show("Admin role transferred to \(member.user.name)")
        } catch {
            ToastCenter.shared.show("Couldn't promote")
        }
    }

    /// No mute endpoint — client-side placeholder (same gap as Android).
    private func mute(_ member: ClubMember) {
        ToastCenter.shared.show("Muted @\(member.user.username)")
    }

    /// No ban endpoint — remove locally (same gap as Android).
    private func ban(_ member: ClubMember) {
        members.removeAll { $0.id == member.id }
        ToastCenter.shared.show("Banned @\(member.user.username)")
    }

    /// No remove endpoint — remove locally (same gap as Android).
    private func remove(_ member: ClubMember) {
        members.removeAll { $0.id == member.id }
        ToastCenter.shared.show("Removed @\(member.user.username)")
    }

    /// No delete endpoint — navigate away (same gap as Android).
    private func deleteClub() {
        ToastCenter.shared.show("Club deleted")
        dismiss()
    }

    private func saveClubInfo() async {
        let tags = settingsTags.split(separator: ",")
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
        let payload = UpdateClubPayload(
            name: settingsName.isEmpty ? nil : settingsName,
            description: settingsDescription,
            category: settingsCategory.isEmpty ? nil : settingsCategory,
            tags: tags
        )
        do {
            club = try await service.update(clubId, payload)
            ToastCenter.shared.show("Club information saved!")
        } catch {
            ToastCenter.shared.show("Couldn't save changes")
        }
    }

    private func savePrivacy() async {
        do {
            club = try await service.update(clubId, UpdateClubPayload(isPrivate: settingsIsPrivate))
            ToastCenter.shared.show("Privacy settings saved!")
        } catch {
            ToastCenter.shared.show("Couldn't save privacy settings")
        }
    }

    /// No rules field on the backend — client-side only (same gap as Android).
    private func saveRules(_ rules: String) {
        rulesText = rules
        settingsRules = rules
        ToastCenter.shared.show("Club rules saved!")
    }

    /// Appearance uploads: PhotosPicker → UploadService → PATCH the club.
    /// (Android leaves these buttons inert; iOS wires them since the data
    /// layer supports avatar/banner on ClubService.update.)
    private func uploadAppearance(_ item: PhotosPickerItem?, isAvatar: Bool) async {
        guard let item else { return }
        guard let data = try? await item.loadTransferable(type: Data.self),
              let img = UIImage(data: data) else { return }
        appearanceUploading = true
        defer { appearanceUploading = false }
        do {
            let resp = try await uploadService.uploadImage(img)
            let payload = isAvatar
                ? UpdateClubPayload(avatar: resp.url)
                : UpdateClubPayload(banner: resp.url)
            club = try await service.update(clubId, payload)
            ToastCenter.shared.show(isAvatar ? "Avatar updated!" : "Banner updated!")
        } catch {
            ToastCenter.shared.show("Couldn't save changes")
        }
    }

    // MARK: - Announcements (in-memory — no backend endpoint)

    private func postAnnouncement(_ text: String) {
        let user = authStore.user
        let item = ClubAdminAnnouncement(
            id: "ann-\(Int(Date().timeIntervalSince1970 * 1000))",
            authorName: user?.name ?? "Admin",
            authorHandle: user.map { "@\($0.username)" } ?? "@admin",
            content: text,
            createdAt: Int64(Date().timeIntervalSince1970 * 1000)
        )
        announcements.insert(item, at: 0)
        ToastCenter.shared.show("Announcement posted!")
    }

    private func deleteAnnouncement(_ id: String) {
        announcements.removeAll { $0.id == id }
        ToastCenter.shared.show("Announcement deleted")
    }
}

// MARK: - Member row

/// Member card with role badge + overflow actions. Owns its confirm-dialog
/// state so each row confirms independently.
private struct AdminMemberRow: View {
    let member: ClubMember
    let clubName: String
    let canManage: Bool
    let busy: Bool
    let onOpenProfile: () -> Void
    let onMakeAdmin: () -> Void
    let onMute: () -> Void
    let onBan: () -> Void
    let onRemove: () -> Void

    private enum Confirm: String, Identifiable {
        case ban, remove
        var id: String { rawValue }
    }

    @State private var confirm: Confirm?

    var body: some View {
        HStack(spacing: 10) {
            UserAvatar(name: member.user.name, imageURL: member.user.avatar, size: 44)
            Button(action: onOpenProfile) {
                VStack(alignment: .leading, spacing: 1) {
                    HStack(spacing: 6) {
                        Text(member.user.name)
                            .font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
                        ClubRoleBadge(role: member.role)
                    }
                    Text("@\(member.user.username)")
                        .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                    Text("Joined \(RelativeTime.monthYear(fromUnixMs: member.joinedAt)) · 0 posts")
                        .font(LokipsFont.sans(11)).foregroundStyle(.lokipsMuted)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            if member.role != .owner {
                if busy {
                    ProgressView().controlSize(.small)
                } else {
                    Menu {
                        Button {
                            onOpenProfile()
                        } label: {
                            Label("View Profile", systemImage: "person.2.fill")
                        }
                        if canManage {
                            Button {
                                onMakeAdmin()
                            } label: {
                                Label("Make Admin", systemImage: "exclamationmark.triangle")
                            }
                        }
                        Button {
                            onMute()
                        } label: {
                            Label("Mute Member", systemImage: "speaker.slash.fill")
                        }
                        Button(role: .destructive) {
                            confirm = .ban
                        } label: {
                            Label("Ban Member", systemImage: "nosign")
                        }
                        Button(role: .destructive) {
                            confirm = .remove
                        } label: {
                            Label("Remove Member", systemImage: "person.badge.minus")
                        }
                    } label: {
                        Image(systemName: "ellipsis")
                            .font(.system(size: 16))
                            .foregroundStyle(.lokipsMuted)
                            .padding(8)
                            .contentShape(Rectangle())
                    }
                    .accessibilityLabel("Member actions")
                }
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .adminCard()
        .alert(
            confirm == .ban ? "Ban member" : "Remove member",
            isPresented: Binding(
                get: { confirm != nil },
                set: { if !$0 { confirm = nil } }
            )
        ) {
            Button("Cancel", role: .cancel) { confirm = nil }
            Button(confirm == .ban ? "Ban" : "Remove", role: .destructive) {
                let action = confirm
                confirm = nil
                if action == .ban { onBan() } else { onRemove() }
            }
        } message: {
            Text(confirm == .ban
                 ? "Ban @\(member.user.username) from \(clubName)? They won't be able to rejoin."
                 : "Remove @\(member.user.username) from \(clubName)? They will lose access to the club.")
        }
    }
}

// MARK: - Announcement composer

private struct AnnouncementComposer: View {
    @Environment(\.dismiss) private var dismiss
    let onPost: (String) -> Void

    @State private var text = ""

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 8) {
                TextField("Write an announcement for your members...",
                          text: $text, axis: .vertical)
                    .lineLimit(6...14)
                    .textFieldStyle(LokipsTextFieldStyle())
                    .onChange(of: text) { _, v in
                        if v.count > 500 { text = String(v.prefix(500)) }
                    }
                Text("\(text.count)/500")
                    .font(LokipsFont.sans(12))
                    .foregroundStyle(.lokipsMuted)
                Spacer()
            }
            .padding(12)
            .navigationTitle("New Announcement")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button { dismiss() } label: {
                        Image(systemName: "xmark")
                    }
                    .accessibilityLabel("Close")
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Post") {
                        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
                        guard !trimmed.isEmpty else { return }
                        dismiss()
                        onPost(trimmed)
                    }
                    .bold()
                    .disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}

// MARK: - Card chrome

/// `radius` defaults to 12 — the request/announcement/member rows render at
/// `rounded-lg` (12px) on web. The stat + activity cards pass 16 to match
/// `lokipsCard()` / `rounded-xl`. `filled: false` drops the surface fill for
/// the border-only Quick Action rows (Android's QuickAction has no
/// `.background(...)`; web uses `<Button variant="outline">`, i.e.
/// `bg-transparent`).
private struct AdminCardModifier: ViewModifier {
    var radius: CGFloat = 12
    var filled: Bool = true

    func body(content: Content) -> some View {
        content
            .background(filled ? Color.lokipsSurface : Color.clear)
            .overlay(RoundedRectangle(cornerRadius: radius).stroke(Color.lokipsBorder, lineWidth: 1))
            .clipShape(RoundedRectangle(cornerRadius: radius))
    }
}

private extension View {
    func adminCard(radius: CGFloat = 12, filled: Bool = true) -> some View {
        modifier(AdminCardModifier(radius: radius, filled: filled))
    }
}
