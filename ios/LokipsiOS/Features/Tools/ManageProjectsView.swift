import SwiftUI

/// Manage Projects — owner dashboard for published tools + collaboration
/// (web `ManageProjects.tsx`). Tabs: My Tools · Requests · Versions · Collaborating.
struct ManageProjectsView: View {
    @Binding var path: NavigationPath
    @Environment(\.authStore) private var authStore

    enum Tab: String, CaseIterable { case mine = "My Tools", requests = "Requests", versions = "Versions", collab = "Collaborating" }
    @State private var tab: Tab = .mine

    @State private var myTools: [Tool] = []
    @State private var collabs: MyCollaborations?
    @State private var pendingVersions: [ToolVersion] = []
    @State private var versionHistory: [ToolVersion] = []
    @State private var myUploadsByTool: [String: [ToolVersion]] = [:]
    @State private var isLoading = false
    @State private var uploadFor: Tool?

    private let service = ToolService()
    private var meId: String { authStore.user?.id ?? "" }

    var body: some View {
        VStack(spacing: 0) {
            Picker("", selection: $tab) {
                ForEach(Tab.allCases, id: \.self) { t in
                    Text(t.rawValue).tag(t)
                        .badge(t == .requests ? (collabs?.incoming.count ?? 0) : (t == .versions ? pendingVersions.count : 0))
                }
            }
            .pickerStyle(.segmented)
            .padding(12)
            Divider().overlay(Color.lokipsBorder)

            ScrollView {
                if isLoading && myTools.isEmpty && collabs == nil {
                    ProgressView().padding(40).frame(maxWidth: .infinity)
                } else {
                    switch tab {
                    case .mine:     myToolsTab
                    case .requests: requestsTab
                    case .versions: versionsTab
                    case .collab:   collabTab
                    }
                }
            }
        }
        .background(Color.lokipsBackground)
        .navigationTitle("Manage Projects")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { path.append(MoreRoute.publishTool) } label: { Label("New", systemImage: "plus") }
            }
        }
        .task { await load() }
        .refreshable { await load() }
        .sheet(item: $uploadFor) { tool in
            NavigationStack { UploadVersionView(tool: tool) { Task { await load() } } }
        }
    }

    // MARK: - Tabs

    @ViewBuilder private var myToolsTab: some View {
        if myTools.isEmpty {
            empty("globe", "No Live Projects", "You haven't published any projects to Web Network yet.", "Publish Your First Project") { path.append(MoreRoute.publishTool) }
        } else {
            LazyVStack(spacing: 0) {
                ForEach(myTools) { tool in
                    Button { path.append(MoreRoute.tool(tool.id)) } label: { toolRow(tool, badge: tool.isPublished ? "Live" : "Private", badgeColor: tool.isPublished ? .lokipsSuccess : .lokipsMuted) }
                        .buttonStyle(.plain)
                    Divider().overlay(Color.lokipsBorder)
                }
            }
        }
    }

    @ViewBuilder private var requestsTab: some View {
        let reqs = collabs?.incoming ?? []
        if reqs.isEmpty {
            empty("tray", "No Pending Requests", "Collaboration requests on your tools show up here.", nil, nil)
        } else {
            LazyVStack(spacing: 0) {
                ForEach(reqs) { req in
                    VStack(alignment: .leading, spacing: 10) {
                        HStack(spacing: 10) {
                            UserAvatar(name: req.requester.name, imageURL: req.requester.avatar, size: 36)
                            VStack(alignment: .leading, spacing: 1) {
                                Text(req.requester.name).font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                                Text("wants to collaborate on \(req.toolName)").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                            }
                            Spacer()
                        }
                        if let m = req.message, !m.isEmpty {
                            Text(m).font(LokipsFont.sans(14)).foregroundStyle(.lokipsInk)
                        }
                        HStack(spacing: 10) {
                            Button("Accept") { Task { await accept(req) } }
                                .buttonStyle(LokipsPillButtonStyle(kind: .filled, height: 40))
                            Button("Reject") { Task { await reject(req) } }
                                .buttonStyle(LokipsPillButtonStyle(kind: .outline, height: 40))
                        }
                    }
                    .padding(16)
                    Divider().overlay(Color.lokipsBorder)
                }
            }
        }
    }

    @ViewBuilder private var versionsTab: some View {
        if pendingVersions.isEmpty && versionHistory.isEmpty {
            empty("clock.arrow.circlepath", "No Version Updates", "Version submissions from collaborators show up here.", nil, nil)
        } else {
            LazyVStack(alignment: .leading, spacing: 0) {
                if !pendingVersions.isEmpty {
                    sectionHeader("Pending review")
                    ForEach(pendingVersions) { v in
                        versionRow(v, showActions: true)
                        Divider().overlay(Color.lokipsBorder)
                    }
                }
                if !versionHistory.isEmpty {
                    sectionHeader("History")
                    ForEach(versionHistory) { v in
                        versionRow(v, showActions: false)
                        Divider().overlay(Color.lokipsBorder)
                    }
                }
            }
        }
    }

    @ViewBuilder private var collabTab: some View {
        let tools = collabs?.collaborating ?? []
        if tools.isEmpty {
            empty("person.2", "No Collaboration Tasks", "Tools you collaborate on appear here.", nil, nil)
        } else {
            LazyVStack(spacing: 0) {
                ForEach(tools) { tool in
                    VStack(alignment: .leading, spacing: 8) {
                        Button { path.append(MoreRoute.tool(tool.id)) } label: {
                            toolRow(tool, badge: "Collaborator", badgeColor: .lokipsBlue)
                        }.buttonStyle(.plain)
                        if let ups = myUploadsByTool[tool.id], !ups.isEmpty {
                            ForEach(ups) { v in
                                HStack(spacing: 8) {
                                    Image(systemName: "doc").font(.system(size: 12)).foregroundStyle(.lokipsMuted)
                                    Text("v\(v.version)").font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
                                    Spacer()
                                    statusBadge(v.status)
                                }
                                .padding(.leading, 16)
                            }
                        }
                        Button { uploadFor = tool } label: {
                            Label("Upload a version", systemImage: "arrow.up.doc")
                                .font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsBlue)
                        }
                        .padding(.top, 2)
                    }
                    .padding(16)
                    Divider().overlay(Color.lokipsBorder)
                }
            }
        }
    }

    // MARK: - Rows

    private func toolRow(_ tool: Tool, badge: String, badgeColor: Color) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text(tool.name).font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                    Text(badge).font(LokipsFont.sans(10, .bold)).foregroundStyle(badgeColor)
                        .padding(.horizontal, 7).padding(.vertical, 2).background(badgeColor.opacity(0.12)).clipShape(Capsule())
                }
                Text(tool.category ?? "").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
            }
            Spacer()
            Image(systemName: "chevron.right").font(.system(size: 13)).foregroundStyle(.lokipsMuted)
        }
        .contentShape(Rectangle())
    }

    private func versionRow(_ v: ToolVersion, showActions: Bool) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 10) {
                UserAvatar(name: v.uploaderName ?? "User", imageURL: v.uploaderAvatar, size: 32)
                VStack(alignment: .leading, spacing: 1) {
                    Text("\(v.uploaderName ?? "Someone") · v\(v.version)").font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
                    Text(RelativeTime.short(fromUnixMs: v.createdAt)).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                }
                Spacer()
                if !showActions { statusBadge(v.status) }
            }
            if let n = v.notes, !n.isEmpty { Text(n).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted) }
            if showActions {
                HStack(spacing: 10) {
                    Button("Approve") { Task { await approve(v) } }
                        .buttonStyle(LokipsPillButtonStyle(kind: .filled, height: 38))
                    Button("Reject") { Task { await rejectVersion(v) } }
                        .buttonStyle(LokipsPillButtonStyle(kind: .outline, height: 38))
                }
            }
        }
        .padding(16)
    }

    private func statusBadge(_ status: String) -> some View {
        let (label, color): (String, Color) = {
            switch status {
            case "approved": return ("✓ Approved", .lokipsSuccess)
            case "rejected": return ("✗ Rejected", .lokipsError)
            default: return ("⏳ Pending", .lokipsMuted)
            }
        }()
        return Text(label).font(LokipsFont.sans(11, .semibold)).foregroundStyle(color)
            .padding(.horizontal, 8).padding(.vertical, 3).background(color.opacity(0.12)).clipShape(Capsule())
    }

    private func sectionHeader(_ t: String) -> some View {
        Text(t).font(LokipsFont.sans(13, .bold)).foregroundStyle(.lokipsMuted)
            .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 16).padding(.vertical, 8)
    }

    private func empty(_ icon: String, _ title: String, _ msg: String, _ cta: String?, _ action: (() -> Void)?) -> some View {
        EmptyStateView(systemImage: icon, title: title, message: msg, action: (cta != nil && action != nil) ? (cta!, action!) : nil)
            .padding(.top, 50)
    }

    // MARK: - Data

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        async let toolsTask = try? service.list(ownerId: meId)
        async let collabTask = try? service.myCollaborations()
        let tools = await toolsTask ?? []
        let collab = await collabTask
        myTools = tools
        collabs = collab

        // Aggregate version queues across owned tools.
        var pending: [ToolVersion] = [], history: [ToolVersion] = []
        await withTaskGroup(of: [ToolVersion].self) { group in
            for t in tools { group.addTask { (try? await service.versions(toolId: t.id)) ?? [] } }
            for await vs in group {
                pending.append(contentsOf: vs.filter { $0.status == "pending" })
                history.append(contentsOf: vs.filter { $0.status != "pending" })
            }
        }
        pendingVersions = pending.sorted { $0.createdAt > $1.createdAt }
        versionHistory = history.sorted { ($0.respondedAt ?? 0) > ($1.respondedAt ?? 0) }

        // My uploads on tools I collaborate on.
        var uploads: [String: [ToolVersion]] = [:]
        await withTaskGroup(of: (String, [ToolVersion]).self) { group in
            for t in (collab?.collaborating ?? []) { group.addTask { (t.id, (try? await service.versions(toolId: t.id)) ?? []) } }
            for await (tid, vs) in group { uploads[tid] = vs }
        }
        myUploadsByTool = uploads
    }

    private func accept(_ r: IncomingCollabRequest) async {
        try? await service.acceptCollaboration(toolId: r.toolId, requestId: r.requestId)
        await load()
    }
    private func reject(_ r: IncomingCollabRequest) async {
        try? await service.rejectCollaboration(toolId: r.toolId, requestId: r.requestId)
        await load()
    }
    private func approve(_ v: ToolVersion) async {
        try? await service.approveVersion(toolId: v.toolId, versionId: v.id)
        await load()
    }
    private func rejectVersion(_ v: ToolVersion) async {
        try? await service.rejectVersion(toolId: v.toolId, versionId: v.id)
        await load()
    }
}

/// A collaborator submits a new version of a tool (POST /tools/:id/versions).
struct UploadVersionView: View {
    let tool: Tool
    var onUploaded: () -> Void = {}
    @Environment(\.dismiss) private var dismiss

    @State private var version = ""
    @State private var notes = ""
    @State private var fileUrl = ""
    @State private var isSubmitting = false

    private let service = ToolService()

    var body: some View {
        Form {
            Section("New version of \(tool.name)") {
                TextField("Version (e.g. 1.2.0)", text: $version)
                TextField("File URL (optional)", text: $fileUrl).textInputAutocapitalization(.never).autocorrectionDisabled()
                TextField("What changed?", text: $notes, axis: .vertical).lineLimit(3...6)
            }
            Section {
                Text("The owner reviews your submission before it goes live.")
                    .font(.footnote).foregroundStyle(.lokipsMuted)
            }
        }
        .navigationTitle("Upload version")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) { Button("Cancel") { dismiss() } }
            ToolbarItem(placement: .topBarTrailing) {
                Button { Task { await submit() } } label: {
                    if isSubmitting { ProgressView() } else { Text("Submit").bold() }
                }
                .disabled(version.trimmingCharacters(in: .whitespaces).isEmpty || isSubmitting)
            }
        }
    }

    private func submit() async {
        isSubmitting = true
        defer { isSubmitting = false }
        do {
            _ = try await service.uploadVersion(toolId: tool.id, version: version,
                                                notes: notes.isEmpty ? nil : notes,
                                                fileUrl: fileUrl.isEmpty ? nil : fileUrl)
            ToastCenter.shared.show("Version submitted for review", systemImage: "checkmark.circle.fill", tint: .green)
            dismiss()
            onUploaded()
        } catch {
            ToastCenter.shared.show("Couldn't submit. Check the version + file URL.", systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }
}
