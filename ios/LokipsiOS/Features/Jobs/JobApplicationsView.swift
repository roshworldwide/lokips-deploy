import SwiftUI

/// Publisher's inbox of applications for one job. Hot applicants are
/// surfaced at the top of the list (server already orders by is_hot DESC,
/// applied_at ASC).
///
/// Two client-reported rules shape this screen (2026-08-11):
///  • tapping a row opens THE APPLICATION (`JobApplicationDetailView`), not the
///    applicant's profile — the profile is a secondary action in there;
///  • "All Applications" is the un-actioned inbox: once a candidate is
///    shortlisted / accepted / rejected the row LEAVES it and lives under its
///    own status chip. Actioning moves it immediately (optimistic) and the chip
///    counts follow.
struct JobApplicationsView: View {
    let jobId: String
    @Binding var path: NavigationPath

    @State private var applications: [JobApplicationRow] = []
    /// Status filter — nil = "All Applications", which means `pending` only.
    @State private var filter: JobApplicationStatus?
    /// Non-nil pushes the application detail.
    @State private var selected: JobApplicationRow?
    @State private var isLoading = false
    @State private var updating: String?
    @State private var error: APIError?

    private let service = JobService()

    /// The chip's rows. "All Applications" holds exactly the pending ones.
    private var filtered: [JobApplicationRow] {
        let target = filter ?? .pending
        return applications.filter { $0.status == target }
    }

    private func count(_ status: JobApplicationStatus) -> Int {
        applications.filter { $0.status == status }.count
    }

    var body: some View {
        VStack(spacing: 0) {
            if !applications.isEmpty {
                statusFilterRow
                Divider().overlay(Color.lokipsBorder)
            }
            content
        }
        .navigationTitle("Applications")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            // "✨ Ask AI" — AI screening affordance (parity with web; coming soon).
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    ToastCenter.shared.show("AI screening is coming soon", systemImage: "sparkles", tint: .orange)
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: "sparkles").font(.system(size: 12))
                        Text("Ask AI").font(LokipsFont.sans(13, .bold))
                    }
                    .foregroundStyle(.white)
                    .padding(.horizontal, 12).padding(.vertical, 6)
                    .background(Color.orange)
                    .clipShape(Capsule())
                }
                .buttonStyle(.plain)
            }
        }
        .navigationDestination(item: $selected) { app in
            JobApplicationDetailView(
                jobId: jobId,
                application: app,
                path: $path,
                // Keep the list in step with the detail's actions so the row has
                // already moved section by the time we come back.
                onStatusChanged: { status in applyLocally(status, to: app.applicantId) }
            )
        }
        .task { await load() }
        .refreshable { await load() }
    }

    @ViewBuilder
    private var content: some View {
        if isLoading && applications.isEmpty {
            ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
        } else if applications.isEmpty {
            EmptyStateView(
                systemImage: "tray",
                title: "No applications yet",
                message: "When candidates apply, they'll show up here."
            )
        } else if filtered.isEmpty {
            EmptyStateView(
                systemImage: "tray",
                title: emptyTitle,
                message: emptyMessage
            )
        } else {
            List {
                Section("\(filtered.count) application\(filtered.count == 1 ? "" : "s")") {
                    ForEach(filtered) { app in
                        VStack(alignment: .leading, spacing: 10) {
                            Button { selected = app } label: { row(for: app) }
                                .buttonStyle(.plain)
                            ApplicationStatusButtons(current: app.status, isBusy: updating == app.applicantId) { status in
                                Task { await setStatus(app, status) }
                            }
                        }
                        .padding(.vertical, 4)
                    }
                }
            }
            .listStyle(.insetGrouped)
        }
    }

    private var emptyTitle: String {
        filter == nil ? "Nothing left to review" : "No \(filterName) applications"
    }

    private var emptyMessage: String? {
        filter == nil
            ? "Shortlisted, accepted and rejected applications move to their own tabs."
            : nil
    }

    /// Human name for the empty state / matches the web filter button labels.
    private var filterName: String {
        switch filter {
        case nil: return "All"
        case .shortlisted: return "shortlisted"
        case .accepted: return "accepted"
        case .rejected: return "rejected"
        case .pending: return "pending"
        }
    }

    /// Filter chips: All Applications / Shortlisted / Accepted / Rejected (web
    /// Work.tsx), each carrying its live count.
    private var statusFilterRow: some View {
        let options: [(String, JobApplicationStatus?, Int)] = [
            ("All Applications", nil, count(.pending)),
            ("Shortlisted", .shortlisted, count(.shortlisted)),
            ("Accepted", .accepted, count(.accepted)),
            ("Rejected", .rejected, count(.rejected)),
        ]
        return ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(options, id: \.0) { label, status, n in
                    let isOn = filter == status
                    Button { filter = status } label: {
                        Text("\(label) (\(n))")
                            .font(LokipsFont.sans(13, .semibold))
                            .foregroundStyle(isOn ? Color.lokipsBackground : Color.lokipsInk)
                            .padding(.horizontal, 14).padding(.vertical, 8)
                            .background(isOn ? Color.lokipsInk : Color.lokipsHover)
                            .clipShape(Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 16).padding(.vertical, 10)
        }
    }

    private func row(for app: JobApplicationRow) -> some View {
        HStack(alignment: .top, spacing: 12) {
            UserAvatar(name: app.name, imageURL: app.avatar, size: 40)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 4) {
                    if app.isHot {
                        Image(systemName: "flame.fill").foregroundStyle(.orange).font(LokipsFont.sans(12))
                    }
                    Text(app.name).font(LokipsFont.sans(15, .semibold))
                }
                Text("@\(app.username)").font(.system(size: 13)).foregroundStyle(.lokipsMuted)
                // Preview of the answer the publisher screens on — the full
                // application is one tap away.
                if let note = app.whyInterested ?? app.coverNote, !note.isEmpty {
                    Text(note).font(LokipsFont.sans(13)).lineLimit(3).padding(.top, 4)
                }
                Text(RelativeTime.short(fromUnixMs: app.appliedAt))
                    .font(.system(size: 11))
                    .foregroundStyle(.lokipsMuted)
                    .padding(.top, 2)
            }
            Spacer()
            Image(systemName: "chevron.right").font(.system(size: 13)).foregroundStyle(.lokipsMuted)
        }
        .contentShape(Rectangle())
    }

    // MARK: - Status

    /// Optimistic — the row leaves "All Applications" for its status chip the
    /// moment it's actioned; a server failure puts it back.
    private func setStatus(_ app: JobApplicationRow, _ status: JobApplicationStatus) async {
        guard updating == nil, app.status != status else { return }
        let previous = app.status
        updating = app.applicantId
        applyLocally(status, to: app.applicantId)
        defer { updating = nil }
        do {
            try await service.updateApplicationStatus(jobId: jobId, applicantId: app.applicantId, status: status)
            Haptics.success()
        } catch {
            applyLocally(previous, to: app.applicantId)
            ToastCenter.shared.show("Couldn't update status. Try again.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func applyLocally(_ status: JobApplicationStatus, to applicantId: String) {
        guard let i = applications.firstIndex(where: { $0.applicantId == applicantId }) else { return }
        applications[i].status = status
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        do {
            applications = try await service.applications(forJob: jobId)
        } catch let err as APIError {
            error = err
        } catch {
            // best-effort
        }
    }
}
