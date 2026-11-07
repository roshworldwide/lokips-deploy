import Foundation

struct LokipsNotification: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let type: NotificationType
    var actorId: String?
    var postId: String?
    var toolId: String?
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
        /// `mention_in_drop` only (A2.2): the drop's still, shown at the end
        /// of the row, and the drop to open. Both optional and additive.
        var dropThumbnailUrl: String?
        var dropId: String?
        /// The actor's badges (C1). Additive — a server that doesn't send
        /// them shows none, which is `docs/badges-backend-todo.md`.
        var userIsVerified: Bool?
        var userPlan: SubscriptionTier?
    }
}

extension LokipsNotification {
    /// The first person's name, for the inline badges (A5). Only the first
    /// one gets them, even when the line names several people.
    var actorName: String { payload?.userName ?? "Someone" }
    var actorIsVerified: Bool { payload?.userIsVerified ?? false }
    var actorPlan: SubscriptionTier { payload?.userPlan ?? .free }

    /// `summary` with the leading name taken off, so the row can draw the
    /// name itself, add the badges, and then put this back. Empty when the
    /// line doesn't start with the actor's name — the row then falls back to
    /// the whole summary with no badges.
    var summaryAfterActor: String? {
        let whole = summary
        let name = actorName
        guard whole.hasPrefix(name) else { return nil }
        return String(whole.dropFirst(name.count))
    }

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
        case .collaborationInvite:
            let tool = payload?.toolName ?? "a tool"
            return "\(actor) invited you to collaborate on \(tool)"
        case .toolVersion:
            let tool = payload?.toolName ?? "a tool you follow"
            return "\(actor) shipped a new version of \(tool)"
        case .toolVersionApproved:
            return "Your update to \(payload?.toolName ?? "your tool") was approved"
        case .toolVersionRejected:
            return "Your update to \(payload?.toolName ?? "your tool") needs changes"
        case .resumeParseFailed:
            return "We couldn't read your resume — try uploading it again"
        case .subscriptionCancelled:
            return "Your subscription has been cancelled"
        case .dropMention:
            // A2.2: the handle, not the display name — "@riya mentioned you
            // in their drop". The name is still the avatar beside it.
            if let handle = payload?.userHandle, !handle.isEmpty {
                return "@\(handle) mentioned you in their drop"
            }
            return "\(actor) mentioned you in their drop"
        // Push-only. Filtered out of the list by `persistsInApp`, so these
        // strings are a fallback that should never reach the screen.
        case .campaign, .postLowReach, .collabPending, .videoFollowDispatched:
            return payload?.message ?? "Lokips update"
        case .referFriendJoined, .referFriendFollowed, .referReady, .referGiftSent,
             .unknown:          return "You have a new notification"
        }
    }

    var preview: String? {
        switch type {
        case .like, .repost, .reply, .toolLike:
            return payload?.postPreview
        case .message:
            return payload?.messagePreview
        case .collaborationRequest, .collaborationInvite:
            return payload?.message
        case .collaborationAccepted:
            return nil
        case .toolVersion, .toolVersionApproved, .toolVersionRejected:
            return payload?.toolName
        case .follow, .followRequest, .followAccepted,
             .resumeParseFailed, .subscriptionCancelled, .dropMention,
             .campaign, .postLowReach, .collabPending, .videoFollowDispatched,
             .referFriendJoined, .referFriendFollowed, .referReady, .referGiftSent,
             .unknown:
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
        case .collaborationRequest,
             .collaborationInvite:     return "person.2.fill"
        case .collaborationAccepted:   return "checkmark.seal.fill"
        case .toolVersion:             return "shippingbox.fill"
        case .toolVersionApproved:     return "checkmark.seal.fill"
        case .toolVersionRejected:     return "exclamationmark.triangle.fill"
        case .resumeParseFailed:       return "doc.badge.exclamationmark"
        case .subscriptionCancelled:   return "creditcard.fill"
        case .dropMention:             return "drop.fill"
        case .campaign, .postLowReach,
             .collabPending,
             .videoFollowDispatched,
             .referFriendJoined, .referFriendFollowed, .referReady, .referGiftSent,
             .unknown:                 return "bell.fill"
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
