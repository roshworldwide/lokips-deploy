import Foundation

/// The only network boundary. Implemented by `LokipsDropsRepository` with the
/// Lokips API. The screens never invent users, likes, events or photos.
public protocol DropsRepository: Sendable {
    func loadPeople() async throws -> [DropPerson]
    func loadEvents() async throws -> [DropEvent]
    func loadMine() async throws -> [DropSegment]
    func createEvent(name: String, coverJPEG: Data, location: String, hours: Int) async throws -> DropEvent
    func deleteEvent(id: String) async throws
    /// Photos arrive as JPEG files. Videos longer than 59 seconds come back as several 59-second segments.
    func postDrop(fileURL: URL, kind: DropMediaKind, eventId: String?) async throws -> [DropSegment]
    func deleteDrop(id: String, eventId: String?) async throws
    func sendReply(segmentId: String, text: String) async throws
    func setLiked(segmentId: String, liked: Bool) async throws
    func markSeen(ringId: String) async throws
    /// Your own drop only: who saw it, and who liked it.
    func loadViewers(segmentId: String) async throws -> [DropViewer]
    /// Your own drop only: the replies people sent you.
    func loadReplies(segmentId: String) async throws -> [DropReply]
}

public extension DropsRepository {
    func loadPeople() async throws -> [DropPerson] { [] }
    func loadEvents() async throws -> [DropEvent] { [] }
    func loadMine() async throws -> [DropSegment] { [] }
    func loadViewers(segmentId: String) async throws -> [DropViewer] { [] }
    func loadReplies(segmentId: String) async throws -> [DropReply] { [] }
}
