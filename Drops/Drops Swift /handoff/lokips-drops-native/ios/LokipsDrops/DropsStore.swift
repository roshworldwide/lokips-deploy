import Foundation
import Observation

@MainActor
@Observable
public final class DropsStore {
    public private(set) var people: [DropPerson] = []
    public private(set) var events: [DropEvent] = []
    public private(set) var mine: [DropSegment] = []
    public var notice: String?
    public var uploadingLabel: String?

    public let meId: String
    private let repository: DropsRepository

    public init(meId: String, repository: DropsRepository) {
        self.meId = meId
        self.repository = repository
    }

    public func refresh() async {
        people = (try? await repository.loadPeople()) ?? []
        events = (try? await repository.loadEvents()) ?? []
        mine = (try? await repository.loadMine()) ?? []
    }

    public var orderedPeople: [DropPerson] {
        people.sorted { $0.unseen && !$1.unseen }
    }

    public func event(id: String) -> DropEvent? { events.first { $0.id == id } }

    public func createEvent(name: String, coverJPEG: Data, location: String, hours: Int) async throws {
        let created = try await repository.createEvent(name: name, coverJPEG: coverJPEG, location: location, hours: hours)
        events.insert(created, at: 0)
        notice = "\(created.name) is live."
    }

    public func deleteEvent(id: String) async {
        try? await repository.deleteEvent(id: id)
        events.removeAll { $0.id == id }
        mine.removeAll { $0.eventId == id }
        notice = "Event removed."
    }

    public func post(fileURL: URL, kind: DropMediaKind, eventId: String?) async throws {
        uploadingLabel = eventId == nil ? "Uploading your drop" : "Uploading to the event"
        let posted = try await repository.postDrop(fileURL: fileURL, kind: kind, eventId: eventId)
        uploadingLabel = nil
        if let eventId {
            if let index = events.firstIndex(where: { $0.id == eventId }) {
                events[index].segments.append(contentsOf: posted)
                events[index].unseen = true
            }
            mine.append(contentsOf: posted)
            notice = "Dropped in the event."
        } else {
            mine.append(contentsOf: posted)
            notice = "Your drop is live."
        }
    }

    public func deleteDrop(id: String, eventId: String?) async {
        try? await repository.deleteDrop(id: id, eventId: eventId)
        mine.removeAll { $0.id == id }
        if let eventId, let index = events.firstIndex(where: { $0.id == eventId }) {
            events[index].segments.removeAll { $0.id == id }
        }
    }

    public func sendReply(segmentId: String, text: String) async throws {
        try await repository.sendReply(segmentId: segmentId, text: text)
    }

    public func markSeen(ringId: String) async {
        if ringId == "me" { return }
        if ringId.hasPrefix("event:"), let index = events.firstIndex(where: { $0.id == String(ringId.dropFirst(6)) }) {
            events[index].unseen = false
        }
        if let index = people.firstIndex(where: { $0.id == ringId }) {
            people[index].unseen = false
        }
        try? await repository.markSeen(ringId: ringId)
    }
}
