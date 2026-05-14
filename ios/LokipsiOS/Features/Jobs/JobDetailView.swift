import SwiftUI

struct JobDetailView: View {
    let jobId: String
    @Binding var path: NavigationPath

    @Environment(\.authStore) private var authStore

    @State private var job: Job?
    @State private var alreadyApplied = false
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
        .task { await load() }
        .sheet(isPresented: $showApply) {
            if let job {
                NavigationStack {
                    ApplyJobView(job: job) {
                        alreadyApplied = true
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
                    .font(.system(size: 12, weight: .bold))
                    .padding(.horizontal, 10).padding(.vertical, 5)
                    .background(Color.orange.opacity(0.15))
                    .foregroundStyle(.orange)
                    .clipShape(Capsule())
            }

            Text(job.title).font(.system(size: 24, weight: .bold))
            if let company = job.company, !company.isEmpty {
                Text(company).font(.system(size: 16))
            }
            if !job.locationLine.isEmpty {
                Text(job.locationLine).font(.system(size: 14)).foregroundStyle(.secondary)
            }

            HStack(spacing: 8) {
                if let type = job.type {
                    pill(label(for: type), color: .blue)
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
                Text("About the role").font(.system(size: 14, weight: .semibold)).foregroundStyle(.secondary)
                Text(job.description).font(.system(size: 15))
            }

            if !job.skills.isEmpty {
                Divider().padding(.vertical, 4)
                Text("Skills").font(.system(size: 14, weight: .semibold)).foregroundStyle(.secondary)
                FlowLayout(spacing: 6) {
                    ForEach(job.skills, id: \.self) { skill in
                        Text(skill)
                            .font(.system(size: 12, weight: .medium))
                            .padding(.horizontal, 10).padding(.vertical, 5)
                            .background(Color(.systemGray6))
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
        } else if alreadyApplied {
            Button("Applied — withdraw") {
                Task { await withdraw() }
            }
            .buttonStyle(.bordered)
            .frame(maxWidth: .infinity)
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
            .font(.system(size: 12, weight: .semibold))
            .padding(.horizontal, 10).padding(.vertical, 4)
            .background(color.opacity(0.12))
            .foregroundStyle(color)
            .clipShape(Capsule())
    }

    private func label(for type: JobType) -> String {
        switch type {
        case .fullTime: return "Full-time"
        case .partTime: return "Part-time"
        case .contract: return "Contract"
        case .internship: return "Internship"
        }
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        do {
            job = try await service.fetch(jobId)
            // Check whether the current user has applied (server doesn't
            // include this on /jobs/:id; we cross-reference /me/applications).
            let mine = (try? await service.myApplications()) ?? []
            alreadyApplied = mine.contains(where: { $0.jobId == jobId })
        } catch let err as APIError {
            error = err
        } catch {
            // best-effort
        }
    }

    private func withdraw() async {
        do {
            try await service.withdraw(jobId)
            alreadyApplied = false
            ToastCenter.shared.show("Application withdrawn", systemImage: "checkmark.circle.fill", tint: .green)
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't withdraw",
                                  systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {}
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
