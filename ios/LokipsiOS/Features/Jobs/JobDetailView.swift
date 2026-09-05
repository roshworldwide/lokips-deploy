import SwiftUI

struct JobDetailView: View {
    let jobId: String
    @Binding var path: NavigationPath

    @Environment(\.authStore) private var authStore

    @State private var job: Job?
    @State private var isLoading = false
    @State private var showApply = false
    @State private var showPromoteConfirm = false
    @State private var isPromoting = false
    @State private var error: APIError?

    private let service = JobService()

    var body: some View {
        Group {
            if let job {
                ScrollView { content(job) }
            } else if isLoading {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                EmptyStateView(
                    systemImage: "briefcase.fill",
                    title: "Couldn't load job",
                    message: error?.errorDescription
                )
            }
        }
        .navigationTitle("Job")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { toolbar }
        .task {
            await Analytics.shared.track(.jobViewed, ["job_id": .string(jobId)])
            await load()
        }
        .sheet(isPresented: $showApply) {
            if let job {
                NavigationStack {
                    // Re-read the job so `hasApplied` (and a 409's "you already
                    // applied") is reflected by the button, not guessed locally.
                    ApplyJobView(job: job) {
                        Task { await load() }
                    }
                }
            }
        }
        .confirmationDialog("Promote this job?",
                            isPresented: $showPromoteConfirm,
                            titleVisibility: .visible) {
            Button("Use 1 hot-job credit") {
                Task { await promote() }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Hot jobs appear at the top of /work for 7 days.")
        }
    }

    @ViewBuilder
    private func content(_ job: Job) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            if job.isHot {
                Label("🔥 HOT JOB", systemImage: "flame.fill")
                    .font(LokipsFont.sans(12, .bold))
                    .padding(.horizontal, 10).padding(.vertical, 5)
                    .background(Color.orange.opacity(0.15))
                    .foregroundStyle(.orange)
                    .clipShape(Capsule())
            }

            Text(job.title).font(LokipsFont.sans(24, .bold))
            if let company = job.company, !company.isEmpty {
                Text(company).font(LokipsFont.sans(16))
            }
            if !job.locationLine.isEmpty {
                Text(job.locationLine).font(.system(size: 14)).foregroundStyle(.lokipsMuted)
            }

            HStack(spacing: 8) {
                if let type = job.type {
                    pill(type.displayName, color: .blue)
                }
                if let salary = job.salary, !salary.isEmpty {
                    pill(salary, color: .green)
                }
                if let exp = job.experience, !exp.isEmpty {
                    pill(exp, color: .purple)
                }
            }

            if !job.description.isEmpty {
                Divider().padding(.vertical, 4)
                Text("About the role").font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsMuted)
                Text(job.description).font(LokipsFont.sans(15))
            }

            if !job.skills.isEmpty {
                Divider().padding(.vertical, 4)
                Text("Skills").font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsMuted)
                FlowLayout(spacing: 6) {
                    ForEach(job.skills, id: \.self) { skill in
                        Text(skill)
                            .font(LokipsFont.sans(12, .medium))
                            .padding(.horizontal, 10).padding(.vertical, 5)
                            .background(Color.lokipsHover)
                            .clipShape(Capsule())
                    }
                }
            }

            Spacer(minLength: 8)
            applyButton(for: job)
        }
        .padding(16)
    }

    @ViewBuilder
    private func applyButton(for job: Job) -> some View {
        if job.publisherId == authStore.user?.id {
            HStack(spacing: 8) {
                if !job.isHot {
                    Button {
                        showPromoteConfirm = true
                    } label: {
                        if isPromoting { ProgressView() } else {
                            Label("Promote", systemImage: "flame.fill")
                                .frame(maxWidth: .infinity)
                        }
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.orange)
                    .disabled(isPromoting)
                }
                Button {
                    path.append(MoreRoute.jobApplications(job.id))
                } label: {
                    Label("Applications", systemImage: "tray.full.fill")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
            }
        } else if let applied = job.appliedLabel {
            // Terminal state: one application per job, and withdrawal is not
            // allowed — so this is text, not a button (nothing left to tap), and
            // the caption below says so instead of leaving the user hunting.
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Image(systemName: "checkmark.circle.fill")
                    Text(applied).font(LokipsFont.sans(15, .semibold))
                }
                .foregroundStyle(.lokipsSuccess)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .background(Color.lokipsSuccess.opacity(0.12))
                .clipShape(Capsule())
                .accessibilityIdentifier("jobAppliedState")

                Text("You can only apply once — applications can't be withdrawn.")
                    .font(LokipsFont.sans(13))
                    .foregroundStyle(.lokipsMuted)
            }
        } else {
            Button("Apply for this position") {
                showApply = true
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            .frame(maxWidth: .infinity)
        }
    }

    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            if job?.publisherId == authStore.user?.id, let job {
                Menu {
                    Button(role: .destructive) {
                        Task { await delete(job) }
                    } label: {
                        Label("Delete job", systemImage: "trash")
                    }
                } label: {
                    Image(systemName: "ellipsis.circle")
                }
            }
        }
    }

    private func pill(_ text: String, color: Color) -> some View {
        Text(text)
            .font(LokipsFont.sans(12, .semibold))
            .padding(.horizontal, 10).padding(.vertical, 4)
            .background(color.opacity(0.12))
            .foregroundStyle(color)
            .clipShape(Capsule())
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        do {
            // `hasApplied` / `applicationStatus` ride along on the job payload
            // for the signed-in viewer — no /me/applications cross-reference.
            job = try await service.fetch(jobId)
        } catch let err as APIError {
            error = err
        } catch {
            // best-effort
        }
    }

    private func promote() async {
        isPromoting = true
        defer { isPromoting = false }
        do {
            try await service.promote(jobId)
            job?.isHot = true
            ToastCenter.shared.show("Job promoted for 7 days", systemImage: "flame.fill", tint: .orange)
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't promote",
                                  systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {}
    }

    private func delete(_ job: Job) async {
        do {
            try await service.delete(job.id)
            ToastCenter.shared.show("Job deleted", systemImage: "trash", tint: .red)
            path.removeLast()
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't delete",
                                  systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {}
    }
}
