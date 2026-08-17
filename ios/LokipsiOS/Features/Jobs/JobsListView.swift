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
    /// Inline quick-apply — the job whose apply sheet is open (web JobCard "Apply →").
    @State private var applyingJob: Job?

    private let service = JobService()

    /// Companies don't apply to jobs, so the inline Apply affordance is hidden
    /// for them (Android `showApplyButton = !ui.isCompany`).
    private var showApplyButton: Bool { authStore.user?.type != .company }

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
            // Declared first so it sits outermost — SwiftUI lays trailing items
            // out right-to-left, giving "✦ Luxury" · gear · ⋯ like the web header.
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
            // Manage-work shortcut — duplicated in the ⋯ menu on every client.
            ToolbarItem(placement: .topBarTrailing) {
                Button { path.append(ManageWorkRoute()) } label: {
                    Image(systemName: "gearshape")
                }
                .accessibilityLabel("Manage work")
            }
            // The monetization CTA both references promote out of the menu.
            ToolbarItem(placement: .topBarTrailing) {
                Button { path.append(MoreRoute.jobCredits) } label: {
                    Text("✦ Luxury")
                        .font(LokipsFont.sans(13, .bold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 12).padding(.vertical, 6)
                        .background(Color.orange)
                        .clipShape(Capsule())
                }
                .buttonStyle(.plain)
            }
        }
        .navigationDestination(for: ManageWorkRoute.self) { _ in
            ManageWorkView(path: $path)
        }
        // Inline quick-apply — hosts the same sheet JobDetailView uses so the
        // feed row can open the apply flow without a detour through the detail.
        .sheet(item: $applyingJob) { job in
            NavigationStack {
                ApplyJobView(job: job) { markApplied(job.id) }
            }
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
                    chip(mode.displayName, isOn: modeFilter == mode) {
                        modeFilter = modeFilter == mode ? nil : mode
                    }
                }
                // Full-time, Part-time, Internship, Contract — the web ordering.
                ForEach(JobType.displayOrder, id: \.self) { type in
                    chip(type.displayName, isOn: typeFilter == type) {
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

    // MARK: - List

    @ViewBuilder
    private var content: some View {
        let list = visibleJobs
        // Both non-list branches must be greedy (fill the leftover height):
        // otherwise the whole page column shrinks to fit and SwiftUI centers
        // it — search bar and chips float mid-screen over a huge blank gap.
        if isLoading && jobs.isEmpty {
            ProgressView().padding(40)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else if list.isEmpty {
            EmptyStateView(
                systemImage: "briefcase",
                title: "No jobs found",
                message: "Try adjusting your filters or search query",
                // Neither web nor Android offers this, but a one-tap recovery
                // beats re-tapping every chip by hand.
                action: ("Clear filters", { modeFilter = nil; typeFilter = nil; hotOnly = false })
            )
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(list) { job in
                        // A tap gesture, not a Button: the row now CONTAINS a
                        // button ("Apply →"), and a nested Button inside a
                        // Button's label never receives the tap.
                        row(for: job)
                            .onTapGesture { path.append(MoreRoute.job(job.id)) }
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
            // 2-line description preview (web JobCard line-clamp-2).
            if !job.description.isEmpty {
                Text(job.description)
                    .font(LokipsFont.sans(13))
                    .foregroundStyle(.lokipsMuted)
                    .lineLimit(2)
            }
            HStack(spacing: 6) {
                if let type = job.type {
                    pill(type.displayName, color: .blue)
                }
                if let salary = job.salary, !salary.isEmpty {
                    pill(salary, color: .green)
                }
            }
            // Tag chips — up to 5 (web JobCard tags.slice(0, 5)).
            if !job.tags.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(job.tags.prefix(5), id: \.self) { tag in
                            Text(tag)
                                .font(LokipsFont.sans(11, .medium))
                                .padding(.horizontal, 8).padding(.vertical, 3)
                                .background(Color.lokipsHover)
                                .clipShape(Capsule())
                        }
                    }
                }
            }
            // Inline "Apply →" quick-action (hidden for company accounts).
            // Already applied → a dead "✓ Applied [· Shortlisted]" capsule: the
            // row must never offer a second application.
            if showApplyButton {
                HStack {
                    Spacer(minLength: 0)
                    if let applied = job.appliedLabel {
                        HStack(spacing: 4) {
                            Image(systemName: "checkmark.circle.fill").font(.system(size: 11))
                            Text(applied).font(LokipsFont.sans(13, .semibold))
                        }
                        .foregroundStyle(.lokipsSuccess)
                        .padding(.horizontal, 16).padding(.vertical, 7)
                        .background(Color.lokipsSuccess.opacity(0.12))
                        .clipShape(Capsule())
                    } else {
                        Button { applyingJob = job } label: {
                            Text("Apply →")
                                .font(LokipsFont.sans(13, .semibold))
                                .foregroundStyle(.white)
                                .padding(.horizontal, 16).padding(.vertical, 7)
                                .background(Color.lokipsBlue)
                                .clipShape(Capsule())
                        }
                        .buttonStyle(.plain)
                    }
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

    /// Optimistic "I just applied" for one row. `.lokipsJobApplied` re-reads the
    /// whole list a moment later, but flipping locally first means the capsule
    /// is already correct when the apply sheet slides away.
    private func markApplied(_ jobId: String) {
        guard let i = jobs.firstIndex(where: { $0.id == jobId }) else { return }
        jobs[i].hasApplied = true
        jobs[i].applicationStatus = .pending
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
