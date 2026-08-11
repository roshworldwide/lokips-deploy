import SwiftUI

/// Manage Projects — owner dashboard for tools + collaboration, port of the web
/// `ManageProjects` page (Android `ManageProjectsScreen`). Five tabs mirroring
/// web: Web Network (live) · Offline · Requests · Updates · My Collabs — each
/// with a live count. Live/Offline tool cards carry Edit / View / Make
/// Private-or-Publish / Delete actions plus a Collaborators section
/// (per-collaborator Remove). Pushed screen → back arrow.
struct ManageProjectsView: View {
    @Binding var path: NavigationPath
    @Environment(\.authStore) private var authStore

    enum Tab: String, CaseIterable {
        case live = "Web Network", offline = "Offline"
        case requests = "Requests", versions = "Updates", collab = "My Collabs"
    }
    @State private var tab: Tab = .live

    @State private var myTools: [Tool] = []
    @State private var collabs: MyCollaborations?
    @State private var pendingVersions: [ToolVersion] = []
    @State private var versionHistory: [ToolVersion] = []
    @State private var myUploadsByTool: [String: [ToolVersion]] = [:]
    @State private var isLoading = false

    // Upload-version still presents locally; Edit-Tool and Collaboration are
    // pushed via MoreRoute (`.editTool` / `.collaboration`), mirroring Android's
    // EditToolRoute / CollaborationRoute.
    @State private var uploadFor: Tool?

    // Confirmation dialogs.
    @State private var deleteTarget: Tool?
    @State private var showDeleteAlert = false
    /// Publish/make-offline confirm: the tool + intended new "live" state.
    @State private var moveTarget: Tool?
    @State private var moveToLive = false
    @State private var showMoveAlert = false

    private let service = ToolService()
    private var meId: String { authStore.user?.id ?? "" }

    private var liveTools: [Tool] { myTools.filter(\.isPublished) }
    private var offlineTools: [Tool] { myTools.filter { !$0.isPublished } }

    var body: some View {
        VStack(spacing: 0) {
            tabStrip
            Divider().overlay(Color.lokipsBorder)

            ScrollView {
                if isLoading && myTools.isEmpty && collabs == nil {
                    ProgressView().padding(40).frame(maxWidth: .infinity)
                } else {
                    switch tab {
                    case .live:     ownedToolsTab(liveTools, live: true)
                    case .offline:  ownedToolsTab(offlineTools, live: false)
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
                // Web renders a labelled "New Project" button; mirror the wording.
                Button { path.append(MoreRoute.publishTool) } label: {
                    HStack(spacing: 4) {
                        Image(systemName: "plus")
                        Text("New Project").font(LokipsFont.sans(14, .semibold))
                    }
                    .foregroundStyle(.lokipsBlue)
                }
            }
        }
        .task { await load() }
        .refreshable { await load() }
        .sheet(item: $uploadFor) { tool in
            NavigationStack { UploadVersionView(tool: tool) { Task { await load() } } }
        }
        .alert(moveToLive ? "Make Project Live?" : "Make Project Offline?",
               isPresented: $showMoveAlert, presenting: moveTarget) { tool in
            Button("Confirm") { Task { await moveTool(tool, toLive: moveToLive) } }
            Button("Cancel", role: .cancel) {}
        } message: { tool in
            Text(moveToLive
                 ? "This will make \"\(tool.name)\" visible to all users on Web Network. Make sure you've added all required information (keywords, pricing, contact info)."
                 : "This will hide \"\(tool.name)\" from Web Network. Only your followers will be able to see it on your profile.")
        }
        .alert("Delete Project?", isPresented: $showDeleteAlert, presenting: deleteTarget) { tool in
            Button("Delete", role: .destructive) { Task { await deleteTool(tool) } }
            Button("Cancel", role: .cancel) {}
        } message: { tool in
            Text("Are you sure you want to delete \"\(tool.name)\"? This action cannot be undone.")
        }
    }

    /// Chip-style tab strip with per-tab counts (web's tab row).
    private var tabStrip: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(Tab.allCases, id: \.self) { t in
                    let isSel = tab == t
                    Button { tab = t } label: {
                        Text("\(t.rawValue) (\(count(for: t)))")
                            .font(LokipsFont.sans(13, .semibold))
                            .lineLimit(1)
                            .foregroundStyle(isSel ? Color.white : Color.lokipsInk)
                            .padding(.horizontal, 14).padding(.vertical, 8)
                            .background(isSel ? Color.lokipsBlue : Color.lokipsHover)
                            .clipShape(Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(12)
        }
    }

    private func count(for t: Tab) -> Int {
        switch t {
        case .live:     return liveTools.count
        case .offline:  return offlineTools.count
        case .requests: return collabs?.incoming.count ?? 0
        case .versions: return pendingVersions.count
        case .collab:   return collabs?.collaborating.count ?? 0
        }
    }

    // MARK: - Tabs

    @ViewBuilder
    private func ownedToolsTab(_ tools: [Tool], live: Bool) -> some View {
        if tools.isEmpty {
            empty(live ? "globe" : "eye.slash",
                  live ? "No Live Projects" : "No Offline Projects",
                  live ? "You haven't published any projects to Web Network yet"
                       : "You haven't saved any projects to your profile yet",
                  live ? "Publish Your First Project" : "Create Private Project") {
                path.append(MoreRoute.publishTool)
            }
        } else {
            LazyVStack(spacing: 0) {
                ForEach(tools) { tool in
                    ownedToolCard(tool, live: live)
                    Divider().overlay(Color.lokipsBorder)
                }
            }
        }
    }

    @ViewBuilder private var requestsTab: some View {
        let reqs = collabs?.incoming ?? []
        if reqs.isEmpty {
            empty("tray", "No Pending Requests",
                  "You don't have any collaboration requests at the moment", nil, nil)
        } else {
            LazyVStack(spacing: 0) {
                ForEach(reqs) { req in
                    requestRow(req)
                    Divider().overlay(Color.lokipsBorder)
                }
            }
        }
    }

    @ViewBuilder private var versionsTab: some View {
        if pendingVersions.isEmpty && versionHistory.isEmpty {
            empty("clock.arrow.circlepath", "No Pending Updates",
                  "You don't have any version updates waiting for approval", nil, nil)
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
                    sectionHeader("Version History")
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
            empty("person.2", "No Collaboration Tasks",
                  "You haven't been accepted as a collaborator on any project yet.",
                  "Explore Projects") { path.append(MoreRoute.tools) }
        } else {
            LazyVStack(spacing: 0) {
                ForEach(tools) { tool in
                    collabRow(tool, uploads: myUploadsByTool[tool.id] ?? [])
                    Divider().overlay(Color.lokipsBorder)
                }
            }
        }
    }

    // MARK: - Rows / pieces

    /// A tool the viewer owns — name + status badge, description,
    /// likes/comments, Edit/View/Make-Private-or-Publish/Delete actions, and a
    /// Collaborators section (web ManageProjects live/offline cards).
    private func ownedToolCard(_ tool: Tool, live: Bool) -> some View {
        let collaborators = collabs?.collaboratorsByTool[tool.id] ?? []
        return VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 6) {
                Text(tool.name).font(LokipsFont.sans(17, .bold)).foregroundStyle(.lokipsInk).lineLimit(1)
                badge(live ? "Live" : "Private", live ? .lokipsSuccess : .lokipsMuted)
            }
            if !tool.description.isEmpty {
                Text(tool.description).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted).lineLimit(2)
            }
            HStack(spacing: 10) {
                if let cat = tool.category, !cat.isEmpty {
                    Text(cat).font(LokipsFont.sans(11, .semibold)).foregroundStyle(.lokipsMuted)
                        .padding(.horizontal, 8).padding(.vertical, 2)
                        .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
                }
                Text("\(tool.likes) likes • \(tool.comments) comments")
                    .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            }

            // Action buttons — Edit / View / Make Private-or-Publish / Delete.
            HStack(spacing: 8) {
                cardActionButton("Edit", icon: "pencil") { path.append(MoreRoute.editTool(tool.id)) }
                cardActionButton("View", icon: "eye") { path.append(MoreRoute.tool(tool.id)) }
                if live {
                    cardActionButton("Make Private", icon: "eye.slash") {
                        moveTarget = tool; moveToLive = false; showMoveAlert = true
                    }
                } else {
                    cardActionButton("Publish", icon: "globe") {
                        moveTarget = tool; moveToLive = true; showMoveAlert = true
                    }
                }
                Button { deleteTarget = tool; showDeleteAlert = true } label: {
                    Image(systemName: "trash").font(.system(size: 16)).foregroundStyle(.lokipsError)
                        .frame(width: 38, height: 38)
                        .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
                }.buttonStyle(.plain)
            }

            // Collaborators section.
            if !collaborators.isEmpty {
                Divider().overlay(Color.lokipsBorder)
                Button { path.append(MoreRoute.collaboration(tool.id)) } label: {
                    HStack(spacing: 6) {
                        Image(systemName: "person.2.fill").font(.system(size: 14)).foregroundStyle(.lokipsInk)
                        Text("Collaborators (\(collaborators.count))")
                            .font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
                    }
                    .contentShape(Rectangle())
                }.buttonStyle(.plain)
                ForEach(collaborators) { c in
                    HStack(spacing: 10) {
                        UserAvatar(name: c.userName, imageURL: c.userAvatar, size: 32)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(c.userName).font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                            Text("@\(c.userHandle)").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted).lineLimit(1)
                        }
                        Spacer()
                        Button { Task { await removeCollaborator(toolId: tool.id, c) } } label: {
                            HStack(spacing: 4) {
                                Image(systemName: "person.badge.minus").font(.system(size: 13))
                                Text("Remove").font(LokipsFont.sans(13, .semibold))
                            }
                            .foregroundStyle(.lokipsError)
                            .padding(6)
                            .contentShape(Rectangle())
                        }.buttonStyle(.plain)
                    }
                    .padding(10)
                    .background(Color.lokipsHover)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
    }

    private func cardActionButton(_ text: String, icon: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 4) {
                Image(systemName: icon).font(.system(size: 12)).foregroundStyle(.lokipsInk)
                Text(text).font(LokipsFont.sans(12, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
            }
            .frame(maxWidth: .infinity, minHeight: 38)
            .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }

    private func requestRow(_ req: IncomingCollabRequest) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 10) {
                UserAvatar(name: req.requester.name, imageURL: req.requester.avatar, size: 36)
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        Text(req.requester.name).font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                        // Request date badge.
                        HStack(spacing: 3) {
                            Image(systemName: "clock").font(.system(size: 10)).foregroundStyle(.lokipsMuted)
                            Text(RelativeTime.absolute(fromUnixMs: req.createdAt))
                                .font(LokipsFont.sans(10, .semibold)).foregroundStyle(.lokipsMuted)
                        }
                        .padding(.horizontal, 7).padding(.vertical, 2)
                        .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
                    }
                    Text((req.message?.isEmpty == false) ? req.message! : "Wants to collaborate on \"\(req.toolName)\"")
                        .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                    HStack(spacing: 4) {
                        Text("Project:").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                        Button { path.append(MoreRoute.tool(req.toolId)) } label: {
                            Text(req.toolName).font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsBlue)
                        }.buttonStyle(.plain)
                    }
                }
                Spacer()
            }
            HStack(spacing: 10) {
                Button("Accept") { Task { await accept(req) } }
                    .buttonStyle(LokipsPillButtonStyle(kind: .filled, height: 40))
                Button("Reject") { Task { await reject(req) } }
                    .buttonStyle(LokipsPillButtonStyle(kind: .outline, height: 40))
            }
        }
        .padding(16)
    }

    private func versionRow(_ v: ToolVersion, showActions: Bool) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 10) {
                UserAvatar(name: v.uploaderName ?? "User", imageURL: v.uploaderAvatar, size: 32)
                VStack(alignment: .leading, spacing: 1) {
                    Text("\(v.uploaderName ?? "Someone") · v\(v.version)")
                        .font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
                    Text(RelativeTime.short(fromUnixMs: v.createdAt)).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                }
                Spacer()
                if !showActions { statusBadge(v.status) }
            }
            if let n = v.notes, !n.isEmpty { Text(n).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted) }
            // You cannot judge an update you cannot open. The submitted file
            // was shown as a bare name with nothing behind it, so the owner had
            // to approve blind (client 2026-08-10). Tapping opens it in the
            // browser, which previews images/PDFs/text and downloads anything
            // else.
            if let fileUrl = v.fileUrl, !fileUrl.isEmpty, let url = URL(string: fileUrl) {
                Link(destination: url) {
                    HStack(spacing: 10) {
                        Image(systemName: "doc.text")
                            .font(.system(size: 16))
                            .foregroundStyle(.lokipsBlue)
                        Text(fileNameFromUrl(fileUrl))
                            .font(LokipsFont.sans(13, .medium))
                            .foregroundStyle(.lokipsBlue)
                            .lineLimit(1)
                            .truncationMode(.tail)
                        Spacer(minLength: 0)
                        Text("View")
                            .font(LokipsFont.sans(13, .semibold))
                            .foregroundStyle(.lokipsBlue)
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 10)
                    .background(Color.lokipsSurface)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            } else {
                Text("No file was attached to this submission.")
                    .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            }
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

    /// Last path segment of an upload URL, percent-decoded — mirrors the web.
    private func fileNameFromUrl(_ url: String) -> String {
        let last = url.split(separator: "/").last.map(String.init) ?? ""
        let decoded = last.removingPercentEncoding ?? last
        return decoded.isEmpty ? "attachment" : decoded
    }

    private func collabRow(_ tool: Tool, uploads: [ToolVersion]) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Button { path.append(MoreRoute.tool(tool.id)) } label: {
                VStack(alignment: .leading, spacing: 2) {
                    Text(tool.name).font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                    if !tool.description.isEmpty {
                        Text(tool.description).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted).lineLimit(2)
                    }
                    HStack(spacing: 8) {
                        if let cat = tool.category, !cat.isEmpty {
                            Text(cat).font(LokipsFont.sans(11, .semibold)).foregroundStyle(.lokipsMuted)
                                .padding(.horizontal, 8).padding(.vertical, 2)
                                .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
                        }
                        badge("Collaborator", .lokipsBlue)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }.buttonStyle(.plain)

            ForEach(uploads) { v in
                HStack(spacing: 8) {
                    Image(systemName: "doc").font(.system(size: 12)).foregroundStyle(.lokipsMuted)
                    Text("v\(v.version)").font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
                    Spacer()
                    statusBadge(v.status)
                }
                .padding(.leading, 16)
            }

            Button { uploadFor = tool } label: {
                HStack(spacing: 6) {
                    Image(systemName: "arrow.up.doc").font(.system(size: 15)).foregroundStyle(.lokipsBlue)
                    Text("Upload a version").font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsBlue)
                }
            }
            .buttonStyle(.plain)
            .padding(.top, 2)
        }
        .padding(16)
    }

    private func badge(_ text: String, _ color: Color) -> some View {
        Text(text).font(LokipsFont.sans(10, .bold)).foregroundStyle(color)
            .padding(.horizontal, 7).padding(.vertical, 2)
            .background(color.opacity(0.12)).clipShape(Capsule())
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
        do {
            try await service.acceptCollaboration(toolId: r.toolId, requestId: r.requestId)
            ToastCenter.shared.show("Accepted collaboration from \(r.requester.name)",
                                    systemImage: "checkmark.circle.fill", tint: .green)
        } catch {}
        await load()
    }

    private func reject(_ r: IncomingCollabRequest) async {
        do {
            try await service.rejectCollaboration(toolId: r.toolId, requestId: r.requestId)
            ToastCenter.shared.show("Declined request from \(r.requester.name)",
                                    systemImage: "xmark.circle", tint: .lokipsMuted)
        } catch {}
        await load()
    }

    private func approve(_ v: ToolVersion) async {
        do {
            try await service.approveVersion(toolId: v.toolId, versionId: v.id)
            ToastCenter.shared.show("Update approved", systemImage: "checkmark.circle.fill", tint: .green)
        } catch {}
        await load()
    }

    private func rejectVersion(_ v: ToolVersion) async {
        do {
            try await service.rejectVersion(toolId: v.toolId, versionId: v.id)
            ToastCenter.shared.show("Update rejected", systemImage: "xmark.circle", tint: .lokipsMuted)
        } catch {}
        await load()
    }

    private func deleteTool(_ tool: Tool) async {
        do {
            try await service.delete(tool.id)
            ToastCenter.shared.show("Project deleted", systemImage: "trash", tint: .red)
        } catch {}
        await load()
    }

    private func moveTool(_ tool: Tool, toLive: Bool) async {
        do {
            _ = try await service.update(tool.id, UpdateToolPayload(isPublished: toLive))
            ToastCenter.shared.show(toLive ? "Project is now live" : "Project made offline",
                                    systemImage: toLive ? "globe" : "eye.slash", tint: .lokipsBlue)
        } catch {}
        await load()
    }

    /// Removing an accepted collaborator reuses the reject endpoint (the
    /// request row is the collaboration record) — same as web/Android.
    private func removeCollaborator(toolId: String, _ c: ToolCollaborator) async {
        do {
            try await service.rejectCollaboration(toolId: toolId, requestId: c.requestId)
            ToastCenter.shared.show("Collaborator removed", systemImage: "person.badge.minus", tint: .lokipsMuted)
        } catch {}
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
