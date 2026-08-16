import SwiftUI

/// Cross-screen club membership sync (list ⇄ detail). Posted after any
/// join / request / leave / cancel-request SUCCEEDS on the server, so every
/// clubs surface still in the navigation stack patches its state in place —
/// pop-back no longer shows the pre-join "Join"/"Request to Join" button.
/// userInfo: "clubId" (String), "status" (String — a ClubMemberStatus
/// rawValue, or "none" after leaving / cancelling a request).
extension Notification.Name {
    static let lokipsClubMembershipChanged = Notification.Name("LokipsClubMembershipChanged")
}

/// Broadcast a successful membership change (nil status = no membership).
@MainActor
func postClubMembershipChange(clubId: String, status: ClubMemberStatus?) {
    NotificationCenter.default.post(
        name: .lokipsClubMembershipChanged, object: nil,
        userInfo: ["clubId": clubId, "status": status?.rawValue ?? "none"]
    )
}

/// Browse + search clubs — mirrors Android `ClubsListScreen` / the web `Clubs`
/// page. Search capsule + category chips at the top, a "Discover Clubs"
/// heading, then the clubs list. Each row has a per-club
/// Join/Joined/Pending/Request-to-Join button; owners and admins get a
/// "Manage Club" dropdown in the top bar. Tap a row → ClubDetailView.
struct ClubsListView: View {
    @Binding var path: NavigationPath

    @Environment(\.authStore) private var authStore

    @State private var clubs: [Club] = []
    @State private var query: String = ""
    @State private var category: String = ""
    @State private var isLoading = false
    @State private var error: String?
    @State private var searchTask: Task<Void, Never>?
    @State private var showCreate = false
    /// Clubs with a join/leave server call in flight — gates re-taps and
    /// protects the optimistic row from being clobbered by a silent refresh.
    @State private var mutatingClubIds: Set<String> = []
    /// First load finished — enables the silent pop-back refresh.
    @State private var hasLoaded = false

    private let service = ClubService()

    /// Category filter list — mirrors Android `ClubsListViewModel.categories`
    /// (the web `Clubs` page category pills).
    private let categories: [String] = [
        "All", "Technology", "Business", "Art", "Gaming",
        "Sports", "Finance", "Entertainment", "Education", "Science",
    ]

    /// Clubs the current user owns or administers — powers the Manage Club menu.
    private var ownedClubs: [Club] {
        guard let uid = authStore.user?.id else { return [] }
        return clubs.filter { $0.ownerId == uid || $0.adminIds.contains(uid) }
    }

    var body: some View {
        VStack(spacing: 0) {
            searchField
            categoryChips
            Divider().overlay(Color.lokipsBorder)
            content
        }
        .navigationTitle("Clubs")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                if !ownedClubs.isEmpty {
                    manageClubMenu
                }
                Button { showCreate = true } label: {
                    Image(systemName: "plus.app")
                }
                .accessibilityLabel("Create a club")
            }
        }
        .sheet(isPresented: $showCreate) {
            NavigationStack {
                CreateClubView { created in
                    showCreate = false
                    clubs.insert(created, at: 0)
                    path.append(MoreRoute.club(created.id))
                }
            }
        }
        .task { await load() }
        .refreshable { await load() }
        .onChange(of: query) { _, _ in scheduleSearch() }
        .onChange(of: category) { _, _ in Task { await load() } }
        // Instant sync: ClubDetailView (and this list) broadcast every
        // successful join/request/leave — patch the row in place so the
        // state survives pop-back with zero refetch latency.
        .onReceive(NotificationCenter.default.publisher(for: .lokipsClubMembershipChanged)) { note in
            guard let clubId = note.userInfo?["clubId"] as? String else { return }
            let status = (note.userInfo?["status"] as? String).flatMap(ClubMemberStatus.init(rawValue:))
            applyMembershipChange(clubId: clubId, status: status)
        }
        // Safety net: re-appearing (pop-back from a detail) re-syncs from the
        // server WITHOUT flashing a loading state — current rows stay on
        // screen and only the diff is applied.
        .onAppear {
            guard hasLoaded else { return }
            Task { await silentRefresh() }
        }
    }

    // MARK: - Top bar

    private var manageClubMenu: some View {
        Menu {
            Section("Your Clubs") {
                ForEach(ownedClubs) { club in
                    Button {
                        path.append(MoreRoute.clubAdmin(club.id))
                    } label: {
                        Text(club.name)
                        Text("\(club.memberCount) Members · \(club.category ?? "General")")
                    }
                }
            }
        } label: {
            HStack(spacing: 4) {
                Image(systemName: "gearshape.fill").font(.system(size: 15))
                Text("Manage Club").font(LokipsFont.sans(13, .semibold))
            }
            .foregroundStyle(.lokipsInk)
        }
    }

    // MARK: - Header

    private var searchField: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass")
                .font(.system(size: 15))
                .foregroundStyle(.lokipsMuted)
            TextField("Search clubs by name or tag...", text: $query)
                .font(LokipsFont.sans(15))
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            if !query.isEmpty {
                Button { query = "" } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(.lokipsMuted)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 12).padding(.vertical, 10)
        .background(Color.lokipsHover)
        .clipShape(Capsule())
        .padding(.horizontal, 16).padding(.vertical, 8)
    }

    private var categoryChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(categories, id: \.self) { c in
                    let isSelected = (c == "All" && category.isEmpty)
                        || c.lowercased() == category.lowercased()
                    Button {
                        category = c == "All" ? "" : c
                    } label: {
                        Text(c)
                            .font(LokipsFont.sans(13, .semibold))
                            .padding(.horizontal, 14)
                            .padding(.vertical, 8)
                            .background(isSelected ? Color.lokipsBlue : Color.lokipsHover)
                            .foregroundStyle(isSelected ? Color.white : Color.lokipsInk)
                            .clipShape(Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 16).padding(.bottom, 8)
        }
    }

    private var discoverHeading: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("Discover Clubs")
                .font(LokipsFont.sans(19, .semibold))
                .foregroundStyle(.lokipsInk)
            Text("Find and join clubs that match your interests")
                .font(LokipsFont.sans(13))
                .foregroundStyle(.lokipsMuted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 16)
        .padding(.top, 12)
        .padding(.bottom, 8)
    }

    // MARK: - List

    @ViewBuilder
    private var content: some View {
        if isLoading && clubs.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
            Spacer()
        } else if let error, clubs.isEmpty {
            errorState(error)
            Spacer()
        } else if clubs.isEmpty {
            ScrollView {
                discoverHeading
                EmptyStateView(
                    systemImage: "person.3",
                    title: "No clubs found",
                    message: "Try adjusting your search or browse different categories",
                    action: ("Create a Club", { showCreate = true })
                )
            }
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    discoverHeading
                    ForEach(clubs) { club in
                        Button { path.append(MoreRoute.club(club.id)) } label: {
                            row(for: club)
                        }
                        .buttonStyle(.plain)
                        Divider().overlay(Color.lokipsBorder).padding(.leading, 70)
                    }
                }
            }
        }
    }

    private func errorState(_ message: String) -> some View {
        VStack(spacing: 12) {
            Text(message)
                .font(LokipsFont.sans(14))
                .foregroundStyle(.lokipsError)
                .multilineTextAlignment(.center)
            Button {
                Task { await load() }
            } label: {
                Text("Retry")
                    .font(LokipsFont.sans(14, .semibold))
                    .foregroundStyle(.lokipsInk)
                    .padding(.horizontal, 20).padding(.vertical, 10)
                    .background(Color.lokipsHover)
                    .clipShape(Capsule())
            }
            .buttonStyle(.plain)
        }
        .frame(maxWidth: .infinity)
        .padding(40)
    }

    private func row(for club: Club) -> some View {
        HStack(alignment: .top, spacing: 12) {
            UserAvatar(name: club.name, imageURL: club.avatar, size: 48)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 4) {
                    Text(club.name)
                        .font(LokipsFont.sans(15, .semibold))
                        .foregroundStyle(.lokipsInk)
                        .lineLimit(1)
                    if club.isVerified {
                        Image(systemName: "crown.fill")
                            .font(.system(size: 13))
                            .foregroundStyle(Color.lokipsBlue)
                            .accessibilityLabel("Verified")
                    }
                    if club.isPrivate {
                        Image(systemName: "lock.fill")
                            .font(.system(size: 11)).foregroundStyle(.lokipsMuted)
                            .accessibilityLabel("Private")
                    }
                }
                HStack(spacing: 8) {
                    HStack(spacing: 3) {
                        Image(systemName: "person.2.fill")
                            .font(.system(size: 11))
                            .foregroundStyle(.lokipsMuted)
                        Text("\(CompactNumber.format(club.memberCount)) Members")
                            .font(LokipsFont.sans(12))
                            .foregroundStyle(.lokipsMuted)
                    }
                    if let category = club.category, !category.isEmpty {
                        Text(category.prefix(1).capitalized + category.dropFirst())
                            .font(LokipsFont.sans(11, .semibold))
                            .foregroundStyle(.lokipsInk)
                            .padding(.horizontal, 8).padding(.vertical, 3)
                            .background(Color.lokipsHover)
                            .clipShape(Capsule())
                    }
                    Circle()
                        .fill(clubActivityColor(club.activityLevel))
                        .frame(width: 8, height: 8)
                }
                if !club.description.isEmpty {
                    Text(club.description)
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsMuted)
                        .lineLimit(2)
                }
                if !club.tags.isEmpty {
                    FlowLayout(spacing: 6) {
                        ForEach(club.tags, id: \.self) { tag in
                            Text("#\(tag)")
                                .font(LokipsFont.sans(11, .medium))
                                .foregroundStyle(.lokipsMuted)
                                .padding(.horizontal, 8).padding(.vertical, 3)
                                .background(Color.lokipsHover)
                                .clipShape(Capsule())
                        }
                    }
                }
                HStack(spacing: 6) {
                    Spacer()
                    if club.requiresApproval {
                        Image(systemName: "lock.fill")
                            .font(.system(size: 11)).foregroundStyle(.lokipsMuted)
                    }
                    joinButton(for: club)
                }
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 12)
        .contentShape(Rectangle())
    }

    /// Per-row join affordance. memberStatus is checked FIRST: a pending
    /// request must read "Requested" (never "Joined"/"Request to Join") and
    /// persists across navigation because it comes from the fetched club data.
    /// A declined status renders the plain "Request to Join" here — the
    /// decline note is detail-page only.
    private func joinButton(for club: Club) -> some View {
        let isPending = club.memberStatus == .pending
        let isJoined = club.isMember == true && !isPending
        let label: String = isPending ? "Requested"
            : isJoined ? "Joined"
            : club.requiresApproval ? "Request to Join"
            : "Join"
        // Filled for the "Join" affordance, outline once joined (matches web).
        let outline = isJoined
        return Button {
            toggleJoin(club.id)
        } label: {
            Text(label)
                .font(LokipsFont.sans(13, .semibold))
                .foregroundStyle(outline ? Color.lokipsInk : Color.white)
                .padding(.horizontal, 16)
                .frame(height: 32)
                .background(
                    outline ? Color.lokipsBackground
                        : isPending ? Color.lokipsBlueDisabled
                        : Color.lokipsBlue
                )
                .overlay(Capsule().stroke(outline ? Color.lokipsBorder : .clear, lineWidth: 1))
                .clipShape(Capsule())
        }
        .buttonStyle(.plain)
        .disabled(isPending)
    }

    // MARK: - Loading

    private func load() async {
        isLoading = clubs.isEmpty
        error = nil
        defer {
            isLoading = false
            hasLoaded = true
        }
        do {
            clubs = try await service.list(
                category: category.isEmpty ? nil : category,
                query: query.isEmpty ? nil : query
            )
        } catch let err as APIError {
            if clubs.isEmpty { error = err.errorDescription ?? "Couldn't load clubs." }
        } catch {
            if clubs.isEmpty { self.error = "Couldn't load clubs." }
        }
    }

    /// Pop-back refresh: refetch the current list and swap it in without any
    /// loading UI. Rows with a mutation still in flight keep their optimistic
    /// state; a failed fetch keeps the current content untouched.
    private func silentRefresh() async {
        guard let fresh = try? await service.list(
            category: category.isEmpty ? nil : category,
            query: query.isEmpty ? nil : query
        ) else { return }
        clubs = fresh.map { server in
            mutatingClubIds.contains(server.id)
                ? (clubs.first(where: { $0.id == server.id }) ?? server)
                : server
        }
    }

    /// Patch one row from a `.lokipsClubMembershipChanged` broadcast.
    /// Idempotent for self-posted notifications: the count only moves on an
    /// actual active⇄non-active transition.
    private func applyMembershipChange(clubId: String, status: ClubMemberStatus?) {
        guard let i = clubs.firstIndex(where: { $0.id == clubId }) else { return }
        let wasActive = clubs[i].isMember == true
        let isActive = status == .active
        if isActive && !wasActive { clubs[i].memberCount += 1 }
        if !isActive && wasActive { clubs[i].memberCount = max(0, clubs[i].memberCount - 1) }
        clubs[i].isMember = isActive
        clubs[i].memberStatus = status
    }

    private func scheduleSearch() {
        searchTask?.cancel()
        searchTask = Task {
            try? await Task.sleep(nanoseconds: 300_000_000)
            if Task.isCancelled { return }
            await load()
        }
    }

    /// Optimistically join/leave a club, then reconcile against the server.
    /// Mirrors Android `ClubsListViewModel.toggleJoin`. On success the change
    /// is broadcast (`.lokipsClubMembershipChanged`); on failure the row is
    /// rolled back AND an error toast is shown — never a fake
    /// "Joined"/"Requested" state.
    private func toggleJoin(_ clubId: String) {
        guard !mutatingClubIds.contains(clubId),
              let idx = clubs.firstIndex(where: { $0.id == clubId }) else { return }
        let original = clubs[idx]
        let wasJoined = original.isMember == true

        // Optimistic update.
        if wasJoined {
            clubs[idx].isMember = false
            clubs[idx].memberStatus = nil
            clubs[idx].memberCount = max(0, clubs[idx].memberCount - 1)
        } else {
            clubs[idx].isMember = !original.requiresApproval
            clubs[idx].memberStatus = original.requiresApproval ? .pending : .active
            if !original.requiresApproval { clubs[idx].memberCount += 1 }
        }

        mutatingClubIds.insert(clubId)
        Task {
            defer { mutatingClubIds.remove(clubId) }
            do {
                if wasJoined {
                    try await service.leave(clubId)
                    postClubMembershipChange(clubId: clubId, status: nil)
                } else {
                    let status = try await service.join(clubId)
                    if let i = clubs.firstIndex(where: { $0.id == clubId }) {
                        clubs[i].isMember = status == .active
                        clubs[i].memberStatus = status
                        // The optimistic count guessed from requiresApproval;
                        // correct it if the server decided differently.
                        if status == .active && original.requiresApproval {
                            clubs[i].memberCount += 1
                        } else if status != .active && !original.requiresApproval {
                            clubs[i].memberCount = max(0, clubs[i].memberCount - 1)
                        }
                    }
                    postClubMembershipChange(clubId: clubId, status: status)
                }
            } catch {
                revert(clubId, original)
                let fallback = wasJoined ? "Couldn't leave the club." : "Couldn't join the club."
                ToastCenter.shared.show(
                    (error as? APIError)?.errorDescription ?? fallback,
                    systemImage: "exclamationmark.triangle.fill", tint: .red
                )
            }
        }
    }

    private func revert(_ clubId: String, _ original: Club) {
        if let i = clubs.firstIndex(where: { $0.id == clubId }) {
            clubs[i] = original
        }
    }
}
