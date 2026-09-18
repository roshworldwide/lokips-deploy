import Foundation

struct CollabUser: Codable, Hashable, Sendable {
    let id: String
    let name: String
    let username: String
    let avatar: String?
}

struct IncomingCollabRequest: Identifiable, Codable, Hashable, Sendable {
    let requestId: String
    let toolId: String
    let toolName: String
    let message: String?
    let createdAt: Int64
    let requester: CollabUser
    var id: String { requestId }
}

struct ToolCollaborator: Identifiable, Codable, Hashable, Sendable {
    let requestId: String
    let userId: String
    let userName: String
    let userHandle: String
    let userAvatar: String?
    var id: String { requestId }
}

struct ToolVersion: Identifiable, Codable, Hashable, Sendable {
    let id: String
    let toolId: String
    let uploaderId: String
    let version: String
    let notes: String?
    let fileUrl: String?
    let status: String
    let createdAt: Int64
    let respondedAt: Int64?
    let uploaderName: String?
    let uploaderHandle: String?
    let uploaderAvatar: String?
}

struct MyCollaborations: Codable, Sendable {
    let incoming: [IncomingCollabRequest]
    let collaborating: [Tool]
    let collaboratorsByTool: [String: [ToolCollaborator]]
}

struct ToolVersionsEnvelope: Decodable {
    let versions: [ToolVersion]
    var locked: Bool = false

    enum CodingKeys: String, CodingKey { case versions, locked }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        versions = try c.decode([ToolVersion].self, forKey: .versions)
        locked = try c.decodeIfPresent(Bool.self, forKey: .locked) ?? false
    }
}
struct ToolVersionEnvelope: Decodable { let version: ToolVersion }
