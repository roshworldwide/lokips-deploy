import Foundation

/// Mirrors the backend `notifications` row decorated by GET /notifications.
/// `payload` is a union of fields across all notification types — modeled
/// as a single optional-rich struct rather than an enum-with-associated-values
/// because the JSON shape is flat and the type dispatching happens in the
/// `type` field (`NotificationType` from EnumTypes).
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
    /// Short human-readable summary line ("alice liked your post").
    /// Used in the list row and in APNs banner copy.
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
        case .toolLike:         return "\(actor) liked your tool"
        case .unknown:          return "You have a new notification"
        }
    }

    /// Optional preview snippet shown under the summary line.
    var preview: String? {
        switch type {
        case .like, .repost, .reply, .toolLike:
            return payload?.postPreview
        case .message:
            return payload?.messagePreview
        case .collaborationRequest:
            return payload?.message
        case .follow, .followRequest, .followAccepted, .unknown:
            return nil
        }
    }

    /// SF Symbol that matches the notification type.
    var iconName: String {
        switch type {
        case .follow, .followAccepted: return "person.fill.badge.plus"
        case .followRequest:           return "person.fill.questionmark"
        case .like, .toolLike:         return "heart.fill"
        case .repost:                  return "arrow.2.squarepath"
        case .reply:                   return "bubble.left.fill"
        case .message:                 return "envelope.fill"
        case .collaborationRequest:    return "person.2.fill"
        case .unknown:                 return "bell.fill"
        }
    }
}

/// Backend list envelope.
struct NotificationListEnvelope: Decodable {
    let notifications: [LokipsNotification]
    let nextCursor: String?
}

/// Filter chip values mirror the backend `filter` query param.
enum NotificationFilter: String, CaseIterable, Sendable {
    case all
    case interactions   // like, repost, tool_like
    case comments       // reply
    case follows        // follow, follow_request, follow_accepted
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
