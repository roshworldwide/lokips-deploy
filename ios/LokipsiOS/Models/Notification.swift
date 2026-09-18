import Foundation

struct LokipsNotification: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let type: NotificationType
    var actorId: String?
    var postId: String?
    var toolId: String?
    var clubId: String?
    var conversationId: String?
    var payload: Payload?
    var isRead: Bool
    var createdAt: Int64

    struct Payload: Codable, Hashable, Sendable {
        var userName: String?
        var userHandle: String?
        var userAvatar: String?
        var postPreview: String?
        var messagePreview: String?
        var toolName: String?
        var message: String?
        var requestId: String?
    }
}

extension LokipsNotification {
    var summary: String {
        let actor = payload?.userName ?? "Someone"
        switch type {
        case .follow:           return "\(actor) followed you"
        case .followRequest:    return "\(actor) requested to follow you"
        case .followAccepted:   return "\(actor) accepted your follow request"
        case .like:             return "\(actor) liked your post"
        case .repost:           return "\(actor) reposted your post"
        case .reply:            return "\(actor) replied to your post"
        case .message:          return "\(actor) sent you a message"
        case .collaborationRequest:
            let tool = payload?.toolName ?? "your tool"
            return "\(actor) wants to collaborate on \(tool)"
        case .collaborationAccepted:
            let tool = payload?.toolName ?? "a tool"
            return "\(actor) accepted your collaboration request on \(tool)"
        case .toolLike:         return "\(actor) liked your tool"
        case .unknown:          return "You have a new notification"
        }
    }

    var preview: String? {
        switch type {
        case .like, .repost, .reply, .toolLike:
            return payload?.postPreview
        case .message:
            return payload?.messagePreview
        case .collaborationRequest:
            return payload?.message
        case .collaborationAccepted:
            return nil
        case .follow, .followRequest, .followAccepted, .unknown:
            return nil
        }
    }

    var iconName: String {
        switch type {
        case .follow, .followAccepted: return "person.fill.badge.plus"
        case .followRequest:           return "person.fill.questionmark"
        case .like, .toolLike:         return "heart.fill"
        case .repost:                  return "arrow.2.squarepath"
        case .reply:                   return "bubble.left.fill"
        case .message:                 return "envelope.fill"
        case .collaborationRequest:    return "person.2.fill"
        case .collaborationAccepted:   return "checkmark.seal.fill"
        case .unknown:                 return "bell.fill"
        }
    }
}

struct NotificationListEnvelope: Decodable {
    let notifications: [LokipsNotification]
    let nextCursor: String?
}

enum NotificationFilter: String, CaseIterable, Sendable {
    case all
    case interactions
    case comments
    case follows
    case messages

    var label: String {
        switch self {
        case .all:          return "All"
        case .interactions: return "Likes & Reposts"
        case .comments:     return "Comments"
        case .follows:      return "Followers"
        case .messages:     return "Messages"
        }
    }
}
