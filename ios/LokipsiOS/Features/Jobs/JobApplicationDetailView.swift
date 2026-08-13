import SwiftUI

/// One application, opened from the publisher's inbox (`JobApplicationsView`).
///
/// Tapping an applicant used to jump to their PROFILE, which is not what the
/// publisher is looking at the screen for (client 2026-08-11: tapping a
/// candidate must open "their application"). So this stays inside manage-work
/// and renders the submitted form — every answer the candidate typed — with the
/// profile reachable as an explicit secondary action.
struct JobApplicationDetailView: View {
    let jobId: String
    /// Seed value; the local copy below is what renders so a status change shows
    /// immediately without waiting for the parent list to re-load.
    let application: JobApplicationRow
    @Binding var path: NavigationPath
    /// Reports the row's new status back to the list so it can move between
    /// filter sections optimistically (called again with the old status if the
    /// server rejects the change).
    var onStatusChanged: (JobApplicationStatus) -> Void = { _ in }

    @State private var app: JobApplicationRow
    @State private var isUpdating = false

    private let service = JobService()

    init(
        jobId: String,
        application: JobApplicationRow,
        path: Binding<NavigationPath>,
        onStatusChanged: @escaping (JobApplicationStatus) -> Void = { _ in }
    ) {
        self.jobId = jobId
        self.application = application
        self._path = path
        self.onStatusChanged = onStatusChanged
        self._app = State(initialValue: application)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                headerCard
                quickStats
                actions
                answers
                contact
            }
            .padding(16)
        }
        .background(Color.lokipsBackground)
        .navigationTitle("Application")
        .navigationBarTitleDisplayMode(.inline)
    }

    // MARK: - Header

    private var headerCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            if app.isHot {
                Label("⚡ HOT APPLICATION", systemImage: "flame.fill")
                    .font(LokipsFont.sans(11, .bold))
                    .padding(.horizontal, 10).padding(.vertical, 5)
                    .background(Color.orange.opacity(0.15))
                    .foregroundStyle(.orange)
                    .clipShape(Capsule())
            }
            HStack(alignment: .top, spacing: 12) {
                UserAvatar(name: app.name, imageURL: app.avatar, size: 52)
                VStack(alignment: .leading, spacing: 3) {
                    Text(app.name).font(LokipsFont.sans(20, .bold)).foregroundStyle(.lokipsInk)
                    Text("@\(app.username)").font(.system(size: 14)).foregroundStyle(.lokipsMuted)
                    if let tagline = app.applicantTagline, !tagline.isEmpty {
                        Text(tagline).font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
                    }
                    if let location = app.applicantLocation, !location.isEmpty {
                        Label(location, systemImage: "mappin.and.ellipse")
                            .font(.system(size: 12)).foregroundStyle(.lokipsMuted)
                    }
                }
                Spacer(minLength: 0)
            }
            HStack(spacing: 8) {
                statusBadge(app.status)
                Spacer(minLength: 0)
                // The exact timestamp, not the inbox row's relative "3d" —
                // opening the application should add precision.
                Text("Applied \(RelativeTime.fullDateTime(fromUnixMs: app.appliedAt))")
                    .font(.system(size: 12)).foregroundStyle(.lokipsMuted)
                    .lineLimit(1).minimumScaleFactor(0.8)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.lokipsSurface)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.lokipsBorder, lineWidth: 1))
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    /// Experience / Expected Salary / Notice Period at a glance (web parity).
    private var quickStats: some View {
        HStack(alignment: .top, spacing: 10) {
            stat("Experience", app.experience)
            stat("Expected salary", app.expectedSalary)
            stat("Notice period", app.noticePeriod)
        }
        .padding(12)
        .background(Color.lokipsHover)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private func stat(_ label: String, _ value: String?) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(label).font(.system(size: 11)).foregroundStyle(.lokipsMuted)
            Text(value?.isEmpty == false ? value! : "Not specified")
                .font(LokipsFont.sans(13, .semibold))
                .foregroundStyle(value?.isEmpty == false ? Color.lokipsInk : Color.lokipsMuted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: - Actions

    private var actions: some View {
        VStack(alignment: .leading, spacing: 10) {
            ApplicationStatusButtons(current: app.status, isBusy: isUpdating) { status in
                Task { await setStatus(status) }
            }
            // The profile is still one tap away — just no longer WHERE the row
            // goes by default.
            Button {
                path.append(FeedTabView.Route.profile(app.username))
            } label: {
                Label("View profile", systemImage: "person.crop.circle")
                    .font(LokipsFont.sans(14, .semibold))
            }
            .buttonStyle(.bordered)
        }
    }

    // MARK: - Submitted answers

    @ViewBuilder
    private var answers: some View {
        if let why = app.whyInterested, !why.isEmpty {
            // Labelled with the question exactly as the candidate saw it.
            card("Why are you interested?", icon: "sparkles") {
                Text(why).font(LokipsFont.sans(14)).foregroundStyle(.lokipsInk)
            }
        }
        // The `!= whyInterested` guard only covers legacy rows: iOS used to copy
        // the why-interested answer into coverNote when no letter was written.
        if let note = app.coverNote, !note.isEmpty, note != app.whyInterested {
            card("Cover letter", icon: "doc.text") {
                Text(note).font(LokipsFont.sans(14)).foregroundStyle(.lokipsInk)
            }
        }
        if let role = app.currentRole, !role.isEmpty {
            card("Current role", icon: "briefcase") {
                Text(role).font(LokipsFont.sans(14)).foregroundStyle(.lokipsInk)
            }
        }
    }

    @ViewBuilder
    private var contact: some View {
        let email = app.email?.isEmpty == false ? app.email : nil
        let phone = app.phone?.isEmpty == false ? app.phone : nil
        if email != nil || phone != nil {
            card("Contact information", icon: "envelope") {
                VStack(alignment: .leading, spacing: 8) {
                    if let email {
                        contactRow("Email", value: email, url: URL(string: "mailto:\(email)"))
                    }
                    if let phone {
                        contactRow("Phone", value: phone,
                                   url: URL(string: "tel:\(phone.filter { $0.isNumber || $0 == "+" })"))
                    }
                }
            }
        }
    }

    private func contactRow(_ label: String, value: String, url: URL?) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(label).font(.system(size: 13)).foregroundStyle(.lokipsMuted).frame(width: 54, alignment: .leading)
            if let url {
                Link(value, destination: url)
                    .font(LokipsFont.sans(14, .medium)).foregroundStyle(.lokipsBlue)
            } else {
                Text(value).font(LokipsFont.sans(14)).foregroundStyle(.lokipsInk)
            }
            Spacer(minLength: 0)
        }
    }

    private func card<Content: View>(_ title: String, icon: String,
                                     @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Label(title, systemImage: icon)
                .font(LokipsFont.sans(14, .bold)).foregroundStyle(.lokipsInk)
            content()
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.lokipsSurface)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.lokipsBorder, lineWidth: 1))
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    private func statusBadge(_ status: JobApplicationStatus) -> some View {
        let color: Color
        switch status {
        case .pending: color = .lokipsBlue
        case .shortlisted: color = .orange
        case .accepted: color = .lokipsSuccess
        case .rejected: color = .lokipsError
        }
        return Text(status.label)
            .font(LokipsFont.sans(11, .semibold))
            .foregroundStyle(color)
            .padding(.horizontal, 10).padding(.vertical, 4)
            .background(color.opacity(0.12))
            .clipShape(Capsule())
    }

    // MARK: - Status

    /// Optimistic: the badge (and the list section this row belongs to) flip
    /// first, then the PATCH lands. A failure puts the old status back.
    private func setStatus(_ status: JobApplicationStatus) async {
        guard !isUpdating, app.status != status else { return }
        let previous = app.status
        isUpdating = true
        app.status = status
        onStatusChanged(status)
        defer { isUpdating = false }
        do {
            try await service.updateApplicationStatus(jobId: jobId, applicantId: app.applicantId, status: status)
            Haptics.success()
        } catch {
            app.status = previous
            onStatusChanged(previous)
            ToastCenter.shared.show("Couldn't update status. Try again.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }
}

/// Shortlist / Accept / Reject trio. Shared by the inbox row and the
/// application detail so both action sets read and behave identically.
struct ApplicationStatusButtons: View {
    let current: JobApplicationStatus
    var isBusy: Bool = false
    let onSelect: (JobApplicationStatus) -> Void

    var body: some View {
        HStack(spacing: 8) {
            button("Shortlist", .shortlisted, color: .orange)
            button("Accept", .accepted, color: .lokipsSuccess)
            button("Reject", .rejected, color: .lokipsError)
            if isBusy { ProgressView().scaleEffect(0.7) }
        }
    }

    private func button(_ label: String, _ status: JobApplicationStatus, color: Color) -> some View {
        let active = current == status
        return Button {
            onSelect(status)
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
        .disabled(isBusy || active)
    }
}
