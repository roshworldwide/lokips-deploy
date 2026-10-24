import Foundation
import Observation

@MainActor
@Observable
final class DropsStore {
    private(set) var people: [DropPerson] = []
    private(set) var events: [DropEvent] = []
    private(set) var mine: [DropSegment] = []
    private(set) var mineUnseen = true
    var notice: String?
    var uploading = false
    let meId: String
    private let api: DropsServing

    init(meId: String, api: DropsServing) {
        self.meId = meId
        self.api = api
    }

    var orderedPeople: [DropPerson] { people.sorted { $0.unseen && !$1.unseen } }
    var mineEvents: [DropEvent] { events.filter { $0.ownerId == meId } }
    var otherEvents: [DropEvent] { events.filter { $0.ownerId != meId } }
    func event(_ id: String) -> DropEvent? { events.first { $0.id == id } }

    func refresh() async {
        guard let feed = try? await api.loadFeed() else { return }
        people = feed.people
        events = feed.events
        mine = feed.mine
    }

    @discardableResult
    func createEvent(name: String, coverJPEG: Data, location: String, hours: Int) async throws -> DropEvent {
        let created = try await api.createEvent(name: name, coverJPEG: coverJPEG, location: location, hours: hours)
        events.insert(created, at: 0)
        flash("\(created.name) is live.")
        return created
    }

    func deleteEvent(_ id: String) async {
        try? await api.deleteEvent(id: id)
        events.removeAll { $0.id == id }
        mine.removeAll { $0.eventId == id }
        flash("Event removed.")
    }

    func post(fileURL: URL, kind: DropKind, eventId: String?, seconds: Int) async throws {
        uploading = true
        defer { uploading = false }
        let posted = try await api.postDrop(fileURL: fileURL, kind: kind, eventId: eventId, seconds: seconds)
        if let eventId, let index = events.firstIndex(where: { $0.id == eventId }) {
            events[index].segments.append(contentsOf: posted)
            events[index].unseen = true
        }
        mine.append(contentsOf: posted)
        mineUnseen = true
        flash(eventId == nil ? "Your drop is up." : "Dropped in the event.")
    }

    func deleteDrop(_ id: String, eventId: String?) async {
        try? await api.deleteDrop(id: id, eventId: eventId)
        mine.removeAll { $0.id == id }
        if let eventId, let index = events.firstIndex(where: { $0.id == eventId }) {
            events[index].segments.removeAll { $0.id == id }
        }
    }

    func sendReply(segmentId: String, text: String) async throws {
        try await api.sendReply(segmentId: segmentId, text: text)
    }

    func setLiked(segmentId: String, liked: Bool) async {
        try? await api.setLiked(segmentId: segmentId, liked: liked)
    }

    func markSeen(_ ringId: String) async {
        if ringId == "me" { mineUnseen = false }
        if ringId.hasPrefix("event:"), let index = events.firstIndex(where: { "event:\($0.id)" == ringId }) {
            events[index].unseen = false
        }
        if let index = people.firstIndex(where: { $0.id == ringId }) { people[index].unseen = false }
        try? await api.markSeen(ringId: ringId)
    }

    private func flash(_ text: String) {
        notice = text
        Task { try? await Task.sleep(for: .seconds(2.8)); if notice == text { notice = nil } }
    }
}
