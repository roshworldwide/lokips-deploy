import Foundation

public protocol DropsRepository: Sendable {
    func loadPeople() async throws -> [DropPerson]
    func loadEvents() async throws -> [DropEvent]
    func loadMine() async throws -> [DropSegment]
    func createEvent(name: String, coverJPEG: Data, location: String, hours: Int) async throws -> DropEvent
    func deleteEvent(id: String) async throws
    func postDrop(fileURL: URL, kind: DropMediaKind, eventId: String?) async throws -> [DropSegment]
    func deleteDrop(id: String, eventId: String?) async throws
    func sendReply(segmentId: String, text: String) async throws
    func setLiked(segmentId: String, liked: Bool) async throws
    func markSeen(ringId: String) async throws
}

public extension DropsRepository {
    func loadPeople() async throws -> [DropPerson] { [] }
    func loadEvents() async throws -> [DropEvent] { [] }
    func loadMine() async throws -> [DropSegment] { [] }
}
