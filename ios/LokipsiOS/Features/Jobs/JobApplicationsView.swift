import SwiftUI

/// Publisher's inbox of applications for one job. Hot applicants are
/// surfaced at the top of the list (server already orders by is_hot DESC,
/// applied_at ASC). Status filter chips (All Applications / Shortlisted /
/// Accepted / Rejected) narrow the list; each row taps to the applicant's
/// profile with status controls below it.
struct JobApplicationsView: View {
    let jobId: String
    @Binding var path: NavigationPath

    @State private var applications: [JobApplicationRow] = []
    /// Status filter — nil = "All Applications" (web filter buttons row).
    @State private var filter: JobApplicationStatus?
    @State private var isLoading = false
    @State private var error: APIError?

    private let service = JobService()

    private var filtered: [JobApplicationRow] {
        applications.filter { filter == nil || $0.status == filter }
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
                title: "No \(filterName) applications",
                message: nil
            )
        } else {
            List {
                Section("\(filtered.count) application\(filtered.count == 1 ? "" : "s")") {
                    ForEach(filtered) { app in
                        VStack(alignment: .leading, spacing: 10) {
                            Button { path.append(FeedTabView.Route.profile(app.username)) } label: {
                                row(for: app)
                            }
                            .buttonStyle(.plain)
                            statusControls(for: app)
                        }
                        .padding(.vertical, 4)
                    }
                }
            }
            .listStyle(.insetGrouped)
        }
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

    /// Filter chips: All Applications / Shortlisted / Accepted / Rejected (web Work.tsx).
    private var statusFilterRow: some View {
        let options: [(String, JobApplicationStatus?)] = [
            ("All Applications", nil),
            ("Shortlisted", .shortlisted),
            ("Accepted", .accepted),
            ("Rejected", .rejected),
        ]
        return ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(options, id: \.0) { label, status in
                    let isOn = filter == status
                    Button { filter = status } label: {
                        Text(label)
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
                if let note = app.coverNote, !note.isEmpty {
                    Text(note).font(LokipsFont.sans(13)).lineLimit(3).padding(.top, 4)
                }
                Text(RelativeTime.short(fromUnixMs: app.appliedAt))
                    .font(.system(size: 11))
                    .foregroundStyle(.lokipsMuted)
                    .padding(.top, 2)
            }
            Spacer()
        }
    }

    @State private var updating: String?

    @ViewBuilder
    private func statusControls(for app: JobApplicationRow) -> some View {
        HStack(spacing: 8) {
            statusButton("Shortlist", .shortlisted, app, color: .orange)
            statusButton("Accept", .accepted, app, color: .lokipsSuccess)
            statusButton("Reject", .rejected, app, color: .lokipsError)
            if updating == app.applicantId { ProgressView().scaleEffect(0.7) }
        }
    }

    private func statusButton(_ label: String, _ status: JobApplicationStatus, _ app: JobApplicationRow, color: Color) -> some View {
        let active = app.status == status
        return Button {
            Task { await setStatus(app, status) }
        } label: {
            HStack(spacing: 3) {
                if active { Image(systemName: "checkmark").font(.system(size: 10, weight: .bold)) }
                Text(label).font(LokipsFont.sans(12, .semibold))
            }
            .foregroundStyle(active ? .white : color)
            .padding(.horizontal, 10).padding(.vertical, 6)
            .background(active ? color : color.opacity(0.12))
            .clipShape(Capsule())
        }
        .buttonStyle(.plain)
        .disabled(updating != nil)
    }

    private func setStatus(_ app: JobApplicationRow, _ status: JobApplicationStatus) async {
        updating = app.applicantId
        defer { updating = nil }
        do {
            try await service.updateApplicationStatus(jobId: jobId, applicantId: app.applicantId, status: status)
            if let i = applications.firstIndex(where: { $0.applicantId == app.applicantId }) {
                applications[i].status = status
            }
        } catch {
            ToastCenter.shared.show("Couldn't update status. Try again.", systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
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
