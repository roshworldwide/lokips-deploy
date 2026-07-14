import Foundation

/// A mini user embedded in collaboration payloads.
struct CollabUser: Codable, Hashable, Sendable {
    let id: String
    let name: String
    let username: String
    let avatar: String?
}

/// An incoming collaboration request on a tool the viewer owns (web ManageProjects
/// "Collaboration Requests" tab).
struct IncomingCollabRequest: Identifiable, Codable, Hashable, Sendable {
    let requestId: String
    let toolId: String
    let toolName: String
    let message: String?
    let createdAt: Int64
    let requester: CollabUser
    var id: String { requestId }
}

/// An accepted collaborator on one of the viewer's tools.
struct ToolCollaborator: Identifiable, Codable, Hashable, Sendable {
    let requestId: String
    let userId: String
    let userName: String
    let userHandle: String
    let userAvatar: String?
    var id: String { requestId }
}

/// A submitted tool version (web "Version Updates"). Owner sees all; a
/// collaborator sees only their own uploads.
struct ToolVersion: Identifiable, Codable, Hashable, Sendable {
    let id: String
    let toolId: String
    let uploaderId: String
    let version: String
    let notes: String?
    let fileUrl: String?
    let status: String      // pending | approved | rejected
    let createdAt: Int64
    let respondedAt: Int64?
    let uploaderName: String?
    let uploaderHandle: String?
    let uploaderAvatar: String?
}

/// GET /tools/collaborations/me.
struct MyCollaborations: Codable, Sendable {
    let incoming: [IncomingCollabRequest]
    let collaborating: [Tool]
    let collaboratorsByTool: [String: [ToolCollaborator]]
}

struct ToolVersionsEnvelope: Decodable { let versions: [ToolVersion] }
struct ToolVersionEnvelope: Decodable { let version: ToolVersion }
