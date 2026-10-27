import Foundation

enum DropKind: String, Codable, Hashable { case photo, video }

struct DropSegment: Identifiable, Hashable, Codable {
    var id: String
    var kind: DropKind
    var mediaURL: URL
    var start: Double
    var end: Double
    var postedAt: Date
    var authorId: String
    var authorName: String
    var authorHandle: String
    var eventId: String?
    var isMine: Bool
}

struct DropPerson: Identifiable, Hashable, Codable {
    var id: String
    var name: String
    var handle: String
    var avatarURL: URL?
    var segments: [DropSegment]
    var unseen: Bool
}

struct DropEvent: Identifiable, Hashable, Codable {
    var id: String
    var name: String
    var coverURL: URL?
    var location: String
    var hours: Int
    var createdAt: Date
    var ownerId: String
    var segments: [DropSegment]
    var unseen: Bool
    var dropCountLabel: String { segments.count == 1 ? "1 drop" : "\(segments.count) drops" }
}

struct DropsFeed: Codable {
    var people: [DropPerson]
    var events: [DropEvent]
    var mine: [DropSegment]
}

enum DropRoute: Identifiable, Hashable {
    case mine
    case person(String)
    case event(String)
    var id: String {
        switch self {
        case .mine: return "me"
        case .person(let id): return id
        case .event(let id): return "event:\(id)"
        }
    }
}

enum DropRules {
    static let videoChunk = 59.0
    static let maxBytes = 200 * 1024 * 1024
    static let photoSeconds = [15, 30, 45, 60]
    static let eventHours = [12, 18, 24, 36, 48]
    static let peoplePage = 8
    static func resultsLabel(_ count: Int, _ query: String) -> String {
        "\(count) results for “\(query)”"
    }
    static func ago(_ date: Date, now: Date = .now) -> String {
        let seconds = max(0, now.timeIntervalSince(date))
        let minutes = Int(seconds / 60)
        if minutes < 1 { return "Just now" }
        if minutes < 60 { return minutes == 1 ? "1 minute ago" : "\(minutes) minutes ago" }
        let hours = minutes / 60
        if hours < 24 { return hours == 1 ? "1 hour ago" : "\(hours) hours ago" }
        let days = hours / 24
        return days == 1 ? "1 day ago" : "\(days) days ago"
    }
}
