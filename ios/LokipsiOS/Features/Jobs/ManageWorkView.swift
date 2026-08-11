import SwiftUI

/// Navigation token for the Manage Work screen. `MoreRoute` lives outside the
/// Jobs feature, so Jobs registers its own destination type —
/// `JobsListView` attaches the matching `.navigationDestination`.
struct ManageWorkRoute: Hashable {}

/// "Manage Work" — port of the web `ManageWorkPage` (Work.tsx) via Android
/// `ManageWorkScreen`. Two tabs:
///  • "My Job Posts (N)" — jobs published by the current user; each taps
///    through to that job's applicant inbox (`JobApplicationsView`).
///  • "Applied Jobs (N)" — every job the user applied to with a status pill
///    and applied-time.
///
/// Individuals can't post jobs; companies can't apply. Each account type
/// therefore only sees the half that applies to it (individuals land on
/// Applied Jobs by default).
struct ManageWorkView: View {
    @Binding var path: NavigationPath
    @Environment(\.authStore) private var authStore

    enum Tab { case posts, applied }

    /// A job the current user applied to (title/company resolved from the job row).
    struct AppliedItem: Identifiable {
        let jobId: String
        let title: String
        let company: String?
        let status: JobApplicationStatus
        let appliedAt: Int64

        var id: String { jobId }
    }

    @State private var tab: Tab = .posts
    @State private var myJobs: [Job] = []
    @State private var appliedJobs: [AppliedItem] = []
    @State private var isLoading = false
    @State private var loaded = false

    private let service = JobService()

    private var isCompany: Bool { authStore.user?.type == .company }

    var body: some View {
        VStack(spacing: 0) {
            tabs
            Divider().overlay(Color.lokipsBorder)
            content
        }
        .background(Color.lokipsBackground)
        .navigationTitle("Manage Work")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .refreshable { await load(force: true) }
    }

    // MARK: - Tabs

    private var tabs: some View {
        HStack(spacing: 8) {
            // Individuals can't post jobs; companies can't apply. Each account
            // type therefore only sees the half that applies to it.
            if isCompany {
                tabChip("My Job Posts (\(myJobs.count))", isOn: tab == .posts) { tab = .posts }
            }
            if !isCompany {
                tabChip("Applied Jobs (\(appliedJobs.count))", isOn: tab == .applied) { tab = .applied }
            }
            Spacer()
        }
        .padding(.horizontal, 16).padding(.vertical, 8)
    }

    /// Active = a soft, frosted brand-blue pill on the plain ground (not a
    /// stark black/white flip); inactive = a light hover chip with muted text.
    private func tabChip(_ label: String, isOn: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label)
                .font(LokipsFont.sans(13, .semibold))
                .foregroundStyle(isOn ? Color.lokipsBlue : Color.lokipsMuted)
                .padding(.horizontal, 16).padding(.vertical, 8)
                .background(isOn ? Color.lokipsBlue.opacity(0.14) : Color.lokipsHover)
                .clipShape(Capsule())
        }
        .buttonStyle(.plain)
    }

    // MARK: - Content

    @ViewBuilder
    private var content: some View {
        if isLoading && myJobs.isEmpty && appliedJobs.isEmpty {
            ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
        } else if tab == .posts {
            if myJobs.isEmpty {
                EmptyStateView(
                    systemImage: "briefcase",
                    title: "No jobs posted yet",
                    message: "Post a job from the Work tab to see it here."
                )
            } else {
                ScrollView {
                    LazyVStack(spacing: 0) {
                        ForEach(myJobs) { job in
                            Button { path.append(MoreRoute.jobApplications(job.id)) } label: {
                                myPostRow(job)
                            }
                            .buttonStyle(.plain)
                            Divider().overlay(Color.lokipsBorder).padding(.leading, 16)
                        }
                    }
                }
            }
        } else {
            if appliedJobs.isEmpty {
                EmptyStateView(
                    systemImage: "briefcase",
                    title: "No applications yet",
                    message: "Start applying to jobs to see them here"
                )
            } else {
                ScrollView {
                    LazyVStack(spacing: 0) {
                        ForEach(appliedJobs) { app in
                            appliedRow(app)
                            Divider().overlay(Color.lokipsBorder).padding(.leading, 16)
                        }
                    }
                }
            }
        }
    }

    private func myPostRow(_ job: Job) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 4) {
                Text(job.title).font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk)
                Text("Posted \(RelativeTime.short(fromUnixMs: job.createdAt))")
                    .font(.system(size: 13)).foregroundStyle(.lokipsMuted)
            }
            Spacer()
            Image(systemName: "chevron.right").font(.system(size: 14)).foregroundStyle(.lokipsMuted)
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .contentShape(Rectangle())
    }

    private func appliedRow(_ app: AppliedItem) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(app.title).font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk)
            if let company = app.company, !company.isEmpty {
                Text(company).font(.system(size: 14)).foregroundStyle(.lokipsMuted)
            }
            HStack {
                statusBadge(app.status)
                Spacer()
                Text("Applied \(RelativeTime.short(fromUnixMs: app.appliedAt))")
                    .font(.system(size: 11)).foregroundStyle(.lokipsMuted)
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func statusBadge(_ status: JobApplicationStatus) -> some View {
        let label: String
        let color: Color
        switch status {
        case .pending: label = "⏳ Under Review"; color = .lokipsBlue
        case .shortlisted: label = "⭐ Shortlisted"; color = .orange
        case .accepted: label = "✅ Accepted"; color = .lokipsSuccess
        case .rejected: label = "❌ Rejected"; color = .lokipsError
        }
        return Text(label)
            .font(LokipsFont.sans(11, .semibold))
            .foregroundStyle(color)
            .padding(.horizontal, 10).padding(.vertical, 4)
            .background(color.opacity(0.12))
            .clipShape(Capsule())
    }

    // MARK: - Load

    private func load(force: Bool = false) async {
        if loaded && !force { return }
        loaded = true
        // Individuals have no "My Job Posts" tab, so land them on Applied Jobs.
        tab = isCompany ? .posts : .applied
        isLoading = true
        defer { isLoading = false }

        let userId = authStore.user?.id
        async let mine: [Job] = {
            guard let userId else { return [] }
            return (try? await service.list(publisherId: userId)) ?? []
        }()

        // The applied-jobs list needs each job's title/company; /me/applications
        // returns only jobId/status/appliedAt, so resolve the jobs in parallel.
        async let applied: [AppliedItem] = {
            let applications = (try? await service.myApplications()) ?? []
            return await withTaskGroup(of: AppliedItem.self) { group in
                for appn in applications {
                    group.addTask {
                        let job = try? await service.fetch(appn.jobId)
                        return AppliedItem(
                            jobId: appn.jobId,
                            title: job?.title ?? "Job",
                            company: job?.company,
                            status: appn.status,
                            appliedAt: appn.appliedAt
                        )
                    }
                }
                var items: [AppliedItem] = []
                for await item in group { items.append(item) }
                // Task-group completion order is nondeterministic — restore the
                // server's application order.
                let order = Dictionary(uniqueKeysWithValues: applications.enumerated().map { ($1.jobId, $0) })
                return items.sorted { (order[$0.jobId] ?? 0) < (order[$1.jobId] ?? 0) }
            }
        }()

        myJobs = await mine
        appliedJobs = await applied
    }
}
