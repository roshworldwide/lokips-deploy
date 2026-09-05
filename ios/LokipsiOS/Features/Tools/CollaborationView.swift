import SwiftUI

/// Collaboration project-management page — port of the web
/// `CollaborationSection` (Android `CollaborationScreen`). Header ("Back to
/// Project" · Collaboration · Project: {name} · owner-only Invite
/// Collaborator), a Main Library card (Version/Files/Last Updated/Owner +
/// Download and owner Update Main Library), and a "Collaborators (N)" list
/// where each item shows the collaborator + a Working-Library sub-card with
/// status/visibility badges, stats, and role-gated actions.
///
/// The web page is a mock/preview: the "library files" concept is not backed by
/// the tools API, so each collaborator's working library is derived from their
/// latest version submission (status pending → Ready for Review, approved →
/// Published) and library/main-library management actions surface a
/// "coming soon" toast to mirror the web's non-functional buttons.
struct CollaborationView: View {
    let toolId: String

    @Environment(\.dismiss) private var dismiss
    @Environment(\.authStore) private var authStore

    @State private var tool: Tool?
    @State private var collaborators: [ToolCollaborator] = []
    /// Each collaborator's version submissions (most-recent first) → working library.
    @State private var versionsByUser: [String: [ToolVersion]] = [:]
    @State private var mainVersion = "1.0"
    @State private var isLoading = false

    private let service = ToolService()

    private var meId: String { authStore.user?.id ?? "" }
    private var isOwner: Bool { tool != nil && tool?.ownerId == meId }

    var body: some View {
        VStack(spacing: 0) {
            header
            Divider().overlay(Color.lokipsBorder)

            if let tool {
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        mainLibraryCard(tool)

                        VStack(alignment: .leading, spacing: 12) {
                            HStack(spacing: 8) {
                                Image(systemName: "person.2.fill").font(.system(size: 18)).foregroundStyle(.lokipsInk)
                                Text("Collaborators (\(collaborators.count))")
                                    .font(LokipsFont.sans(18, .bold)).foregroundStyle(.lokipsInk)
                            }
                            if collaborators.isEmpty {
                                Text("No collaborators have joined this project yet.")
                                    .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                            } else {
                                ForEach(collaborators) { c in
                                    collaboratorCard(c, latestVersion: versionsByUser[c.userId]?.first)
                                }
                            }
                        }
                    }
                    .padding(16)
                }
            } else if isLoading {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                EmptyStateView(
                    systemImage: "person.2",
                    title: "Couldn't load project",
                    message: "This project may have been removed."
                )
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            }
        }
        .background(Color.lokipsBackground)
        .toolbar(.hidden, for: .navigationBar)
        .task {
            await Analytics.shared.track(.wnLibraryOpened, ["tool_id": .string(toolId)])
            await load()
        }
    }

    // MARK: - Header

    private var header: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button { dismiss() } label: {
                HStack(spacing: 6) {
                    Image(systemName: "arrow.left").font(.system(size: 14)).foregroundStyle(.lokipsMuted)
                    Text("Back to Project").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                }
                .contentShape(Rectangle())
            }.buttonStyle(.plain)

            HStack(spacing: 8) {
                Image(systemName: "person.2.fill").font(.system(size: 22)).foregroundStyle(.lokipsInk)
                Text("Collaboration").font(LokipsFont.sans(24, .bold)).foregroundStyle(.lokipsInk)
            }
            if let tool {
                HStack(spacing: 0) {
                    Text("Project: ").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                    Text(tool.name).font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
                }
                if isOwner {
                    outlineActionButton("Invite Collaborator", icon: "person.2.fill") { comingSoon() }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
    }

    // MARK: - Main Library

    private func mainLibraryCard(_ tool: Tool) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                HStack(spacing: 10) {
                    ZStack {
                        Circle().fill(Color.lokipsBlue.opacity(0.1)).frame(width: 44, height: 44)
                        Image(systemName: "star.fill").font(.system(size: 20)).foregroundStyle(.lokipsBlue)
                    }
                    VStack(alignment: .leading, spacing: 1) {
                        Text("Main Library").font(LokipsFont.sans(17, .bold)).foregroundStyle(.lokipsInk)
                        Text("Official project library").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                    }
                }
                Spacer()
                visibilityBadge(tool.isPublished)
            }
            statGrid([
                ("Version", "v\(mainVersion)"),
                ("Files", "—"),
                ("Last Updated", RelativeTime.absolute(fromUnixMs: tool.createdAt)),
                ("Owner", tool.publisherName ?? "Owner"),
            ])
            HStack(spacing: 8) {
                outlineActionButton("Download", icon: "arrow.down.circle") { comingSoon() }
                if isOwner {
                    outlineActionButton("Update Main Library", icon: "arrow.up.circle") { comingSoon() }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(Color.lokipsSurface)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsBlue.opacity(0.2), lineWidth: 2))
    }

    // MARK: - Collaborator card

    private func collaboratorCard(_ collaborator: ToolCollaborator, latestVersion: ToolVersion?) -> some View {
        // Map the version submission status onto the web working-library statuses.
        let status: String = {
            switch latestVersion?.status {
            case "approved": return "published"
            case "pending":  return "ready-for-review"
            default:         return "in-progress"
            }
        }()
        let isMe = collaborator.userId == meId

        return VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .top) {
                HStack(spacing: 12) {
                    UserAvatar(name: collaborator.userName, imageURL: collaborator.userAvatar, size: 44)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(collaborator.userName).font(LokipsFont.sans(16, .bold)).foregroundStyle(.lokipsInk)
                        Text("@\(collaborator.userHandle)").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                    }
                }
                Spacer()
                if isOwner {
                    Button { comingSoon() } label: {
                        Image(systemName: "ellipsis").font(.system(size: 16)).foregroundStyle(.lokipsMuted)
                            .padding(4).contentShape(Rectangle())
                    }.buttonStyle(.plain)
                }
            }

            // Working Library sub-card
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    HStack(spacing: 6) {
                        Image(systemName: "chevron.left.forwardslash.chevron.right")
                            .font(.system(size: 16)).foregroundStyle(.lokipsBlue)
                        Text((latestVersion?.notes?.isEmpty == false) ? latestVersion!.notes! : "Working Library")
                            .font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                    }
                    Spacer()
                    statusBadge(status)
                }
                statGrid([
                    ("Version", "v\(latestVersion?.version ?? "1.0")"),
                    ("Files", "—"),
                    ("Last Updated", latestVersion.map { RelativeTime.absolute(fromUnixMs: $0.createdAt) } ?? "—"),
                ])

                if isOwner && status == "ready-for-review" {
                    Divider().overlay(Color.lokipsBorder)
                    filledActionButton("Merge Changes into Main", icon: "arrow.triangle.merge") { comingSoon() }
                    HStack(spacing: 8) {
                        outlineActionButton("Make This Main Library", icon: "star.fill", expand: true) { comingSoon() }
                        outlineActionButton("Publish", icon: "eye", expand: true) { comingSoon() }
                    }
                } else if !isOwner && isMe {
                    Divider().overlay(Color.lokipsBorder)
                    HStack(spacing: 8) {
                        filledActionButton("Update Library", icon: "arrow.up.circle", expand: true) { comingSoon() }
                        outlineActionButton("Mark Ready for Review", icon: "checkmark.circle", expand: true) { comingSoon() }
                    }
                } else if !isOwner && !isMe {
                    Divider().overlay(Color.lokipsBorder)
                    Text("Only visible to owner and collaborator")
                        .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(14)
            .background(Color.lokipsHover)
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(Color.lokipsSurface)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsBorder, lineWidth: 1))
    }

    // MARK: - Pieces

    private func statGrid(_ stats: [(String, String)]) -> some View {
        HStack(spacing: 12) {
            ForEach(Array(stats.enumerated()), id: \.offset) { _, stat in
                VStack(alignment: .leading, spacing: 2) {
                    Text(stat.0).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                    Text(stat.1).font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }

    private func visibilityBadge(_ isPublic: Bool) -> some View {
        HStack(spacing: 3) {
            Image(systemName: isPublic ? "eye" : "eye.slash").font(.system(size: 10)).foregroundStyle(.lokipsMuted)
            Text(isPublic ? "Public" : "Private").font(LokipsFont.sans(11, .semibold)).foregroundStyle(.lokipsMuted)
        }
        .padding(.horizontal, 8).padding(.vertical, 3)
        .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
    }

    private func statusBadge(_ status: String) -> some View {
        let (label, color): (String, Color) = {
            switch status {
            case "ready-for-review": return ("Ready for Review", .lokipsBlue)
            case "published":        return ("Published", .lokipsSuccess)
            default:                 return ("In Progress", .lokipsMuted)
            }
        }()
        return Text(label)
            .font(LokipsFont.sans(11, .semibold)).foregroundStyle(color)
            .padding(.horizontal, 8).padding(.vertical, 3)
            .background(color.opacity(0.12)).clipShape(Capsule())
    }

    private func outlineActionButton(_ text: String, icon: String, expand: Bool = false,
                                     action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Image(systemName: icon).font(.system(size: 13)).foregroundStyle(.lokipsInk)
                Text(text).font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
            }
            .padding(.horizontal, 14)
            .frame(maxWidth: expand ? .infinity : nil, minHeight: 42)
            .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }

    private func filledActionButton(_ text: String, icon: String, expand: Bool = true,
                                    action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Image(systemName: icon).font(.system(size: 13)).foregroundStyle(.white)
                Text(text).font(LokipsFont.sans(13, .semibold)).foregroundStyle(.white).lineLimit(1)
            }
            .padding(.horizontal, 14)
            .frame(maxWidth: expand ? .infinity : nil, minHeight: 42)
            .background(Color.lokipsBlue)
            .clipShape(Capsule())
        }
        .buttonStyle(.plain)
    }

    /// Library/main-library management is not backed by the tools API yet —
    /// mirror the web's non-functional buttons with a deliberate toast.
    private func comingSoon() {
        ToastCenter.shared.show("Library management is coming soon",
                                systemImage: "sparkles", tint: .lokipsBlue)
    }

    // MARK: - Data

    private func load() async {
        guard tool == nil else { return }
        isLoading = true
        defer { isLoading = false }
        async let toolTask = try? service.fetch(toolId)
        async let collabsTask = try? service.myCollaborations()
        async let versionsTask = (try? service.versions(toolId: toolId)) ?? []
        let (t, collab, rawVersions) = await (toolTask, collabsTask, versionsTask)
        tool = t
        collaborators = collab?.collaboratorsByTool[toolId] ?? []
        let versions = rawVersions.sorted { $0.createdAt > $1.createdAt }
        versionsByUser = Dictionary(grouping: versions, by: \.uploaderId)
        // Newest approved version drives the "main library" version number.
        mainVersion = versions.first { $0.status == "approved" }?.version ?? "1.0"
    }
}
