import SwiftUI

/// Publisher's inbox of applications for one job. Hot applicants are
/// surfaced at the top of the list (server already orders by is_hot DESC,
/// applied_at ASC). Each row taps to the applicant's profile.
struct JobApplicationsView: View {
    let jobId: String
    @Binding var path: NavigationPath

    @State private var applications: [JobApplicationRow] = []
    @State private var isLoading = false
    @State private var error: APIError?

    private let service = JobService()

    var body: some View {
        Group {
            if isLoading && applications.isEmpty {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if applications.isEmpty {
                EmptyStateView(
                    systemImage: "tray",
                    title: "No applications yet",
                    message: "When candidates apply, they'll show up here."
                )
            } else {
                List {
                    Section("\(applications.count) application\(applications.count == 1 ? "" : "s")") {
                        ForEach(applications) { app in
                            Button { path.append(FeedTabView.Route.profile(app.username)) } label: {
                                row(for: app)
                            }
                        }
                    }
                }
                .listStyle(.insetGrouped)
            }
        }
        .navigationTitle("Applications")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .refreshable { await load() }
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
