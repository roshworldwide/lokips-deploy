import SwiftUI

/// Browse jobs. Hot/Remote/Hybrid/On-site/Full-time/etc. filter chips at the
/// top. Mirrors the web's /work surface — the "Hot" filter was the round-4
/// QA item we added; ships from day one here.
struct JobsListView: View {
    @Binding var path: NavigationPath
    @Environment(\.authStore) private var authStore

    @State private var jobs: [Job] = []
    @State private var query: String = ""
    @State private var modeFilter: JobMode?
    @State private var typeFilter: JobType?
    @State private var hotOnly: Bool = false
    @State private var isLoading = false
    @State private var error: APIError?
    @State private var searchTask: Task<Void, Never>?

    private let service = JobService()

    var body: some View {
        VStack(spacing: 0) {
            searchField
            filterChips
            Divider()
            content
        }
        .navigationTitle("Work")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    // Individuals cannot post jobs, so the entry is company-only.
                    if authStore.user?.type == .company {
                        Button { path.append(MoreRoute.postJob) } label: {
                            Label("Post a job", systemImage: "plus.app")
                        }
                    }
                    Button { path.append(ManageWorkRoute()) } label: {
                        Label("Manage work", systemImage: "gearshape")
                    }
                    Button { path.append(MoreRoute.jobCredits) } label: {
                        Label("✦ Luxury", systemImage: "flame.fill")
                    }
                } label: {
                    Image(systemName: "ellipsis.circle")
                }
            }
        }
        .navigationDestination(for: ManageWorkRoute.self) { _ in
            ManageWorkView(path: $path)
        }
        .task { await load() }
        .refreshable { await load() }
        .onChange(of: query) { _, _ in scheduleSearch() }
        .onChange(of: modeFilter) { _, _ in Task { await load() } }
        .onChange(of: typeFilter) { _, _ in Task { await load() } }
        .onChange(of: hotOnly) { _, _ in /* client-side filter, no refetch */ }
        // An application submitted from a job detail pushed on top of this list
        // changes `hasApplied` on that row — re-read so it can't offer Apply again.
        .onReceive(NotificationCenter.default.publisher(for: .lokipsJobApplied)) { _ in
            Task { await load() }
        }
    }

    private var visibleJobs: [Job] {
        hotOnly ? jobs.filter(\.isHot) : jobs
    }

    // MARK: - Header

    private var searchField: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(.lokipsMuted)
            TextField("Search jobs", text: $query)
                .textInputAutocapitalization(.never)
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

    private var filterChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                chip("All", isOn: modeFilter == nil && typeFilter == nil && !hotOnly) {
                    modeFilter = nil; typeFilter = nil; hotOnly = false
                }
                chip("🔥 Hot", isOn: hotOnly) { hotOnly.toggle() }
                ForEach(JobMode.allCases, id: \.self) { mode in
                    chip(mode.rawValue.capitalized, isOn: modeFilter == mode) {
                        modeFilter = modeFilter == mode ? nil : mode
                    }
                }
                ForEach(JobType.allCases, id: \.self) { type in
                    chip(label(for: type), isOn: typeFilter == type) {
                        typeFilter = typeFilter == type ? nil : type
                    }
                }
            }
            .padding(.horizontal, 16).padding(.bottom, 8)
        }
    }

    private func chip(_ title: String, isOn: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(LokipsFont.sans(13, .semibold))
                .padding(.horizontal, 14).padding(.vertical, 8)
                .background(isOn ? Color(.label) : Color.lokipsHover)
                .foregroundStyle(isOn ? Color(.systemBackground) : Color(.label))
                .clipShape(Capsule())
        }
        .buttonStyle(.plain)
    }

    private func label(for type: JobType) -> String {
        switch type {
        case .fullTime: return "Full-time"
        case .partTime: return "Part-time"
        case .contract: return "Contract"
        case .internship: return "Internship"
        }
    }

    // MARK: - List

    @ViewBuilder
    private var content: some View {
        let list = visibleJobs
        if isLoading && jobs.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if list.isEmpty {
            EmptyStateView(
                systemImage: "briefcase",
                title: "No jobs match these filters",
                message: "Try clearing a filter or searching for something else.",
                action: ("Clear filters", { modeFilter = nil; typeFilter = nil; hotOnly = false })
            )
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(list) { job in
                        Button { path.append(MoreRoute.job(job.id)) } label: {
                            row(for: job)
                        }
                        .buttonStyle(.plain)
                        Divider().overlay(Color.lokipsBorder).padding(.leading, 16)
                    }
                }
            }
        }
    }

    private func row(for job: Job) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                if job.isHot {
                    Text("🔥 HOT JOB")
                        .font(LokipsFont.sans(10, .bold))
                        .padding(.horizontal, 6).padding(.vertical, 2)
                        .background(Color.orange.opacity(0.18))
                        .foregroundStyle(.orange)
                        .clipShape(Capsule())
                }
                Spacer()
                Text(RelativeTime.short(fromUnixMs: job.createdAt))
                    .font(.system(size: 11)).foregroundStyle(.lokipsMuted)
            }
            Text(job.title).font(LokipsFont.sans(16, .semibold))
            if let company = job.company, !company.isEmpty {
                Text(company).font(.system(size: 14)).foregroundStyle(.lokipsMuted)
            }
            if !job.locationLine.isEmpty {
                Text(job.locationLine).font(.system(size: 13)).foregroundStyle(.lokipsMuted)
            }
            HStack(spacing: 6) {
                if let type = job.type {
                    pill(label(for: type), color: .blue)
                }
                if let salary = job.salary, !salary.isEmpty {
                    pill(salary, color: .green)
                }
                // Already applied — the row still opens the job, but the state
                // is visible from the list so nobody taps in expecting to apply.
                if let applied = job.appliedLabel {
                    Spacer(minLength: 0)
                    HStack(spacing: 3) {
                        Image(systemName: "checkmark.circle.fill").font(.system(size: 10))
                        Text(applied).font(LokipsFont.sans(11, .semibold))
                    }
                    .foregroundStyle(.lokipsSuccess)
                    .padding(.horizontal, 8).padding(.vertical, 3)
                    .background(Color.lokipsSuccess.opacity(0.12))
                    .clipShape(Capsule())
                }
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .contentShape(Rectangle())
    }

    private func pill(_ text: String, color: Color) -> some View {
        Text(text)
            .font(LokipsFont.sans(11, .semibold))
            .padding(.horizontal, 8).padding(.vertical, 3)
            .background(color.opacity(0.12))
            .foregroundStyle(color)
            .clipShape(Capsule())
    }

    // MARK: - Loading

    private func load() async {
        isLoading = jobs.isEmpty
        defer { isLoading = false }
        do {
            jobs = try await service.list(
                query: query.isEmpty ? nil : query,
                mode: modeFilter,
                type: typeFilter
            )
        } catch let err as APIError {
            error = err
        } catch {
            // best-effort
        }
    }

    private func scheduleSearch() {
        searchTask?.cancel()
        searchTask = Task {
            try? await Task.sleep(nanoseconds: 300_000_000)
            if Task.isCancelled { return }
            await load()
        }
    }
}
