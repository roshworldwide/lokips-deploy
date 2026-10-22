import Foundation
import Observation

@MainActor
@Observable
public final class DropsStore {
    public private(set) var people: [DropPerson] = []
    public private(set) var events: [DropEvent] = []
    public private(set) var mine: [DropSegment] = []
    /// Blue ring on "Your drop" until the user watches it. A new post turns it blue again.
    public private(set) var mineUnseen = false
    /// The first load has come back (so an empty screen means there's nothing, not "still loading").
    public private(set) var loaded = false
    public var notice: String?
    public var uploadingLabel: String?

    public let meId: String
    private let repository: DropsRepository
    private let defaults: UserDefaults

    public init(meId: String, repository: DropsRepository, defaults: UserDefaults = .standard) {
        self.meId = meId
        self.repository = repository
        self.defaults = defaults
    }

    /// The server doesn't track your views of your own drops, so the last one
    /// you watched is kept here, per account: blue again when a newer one is up.
    private var watchedMineKey: String { "drops.mine.watched.\(meId)" }

    /// A failed load keeps what's on screen rather than emptying it.
    public func refresh() async {
        let repo = repository
        async let peopleLoad = try? repo.loadPeople()
        async let eventsLoad = try? repo.loadEvents()
        async let mineLoad = try? repo.loadMine()
        let (loadedPeople, loadedEvents, loadedMine) = await (peopleLoad, eventsLoad, mineLoad)
        if let loadedPeople { people = loadedPeople }
        if let loadedEvents { events = loadedEvents }
        if let loadedMine {
            mine = loadedMine
            mineUnseen = mine.last.map { $0.id != defaults.string(forKey: watchedMineKey) } ?? false
        }
        loaded = true
    }

    public var orderedPeople: [DropPerson] {
        people.sorted { $0.unseen && !$1.unseen }
    }

    public func event(id: String) -> DropEvent? { events.first { $0.id == id } }

    /// The handle of someone whose drops are on screen, for opening their Lokips profile.
    public func handle(forUserId id: String) -> String? {
        if let person = people.first(where: { $0.id == id }) { return person.handle }
        let all = mine + events.flatMap(\.segments)
        return all.first { $0.authorId == id }?.authorHandle
    }

    @discardableResult
    public func createEvent(name: String, coverJPEG: Data, location: String, hours: Int) async throws -> DropEvent {
        let created = try await repository.createEvent(name: name, coverJPEG: coverJPEG, location: location, hours: hours)
        events.insert(created, at: 0)
        return created
    }

    public func deleteEvent(id: String) async {
        do {
            try await repository.deleteEvent(id: id)
            events.removeAll { $0.id == id }
            mine.removeAll { $0.eventId == id }
            notice = "Event removed."
        } catch {
            notice = "Couldn't remove the event. Try again."
        }
    }

    public func post(fileURL: URL, kind: DropMediaKind, eventId: String?) async throws {
        uploadingLabel = eventId == nil ? "Uploading your drop" : "Uploading to the event"
        defer { uploadingLabel = nil }
        let posted = try await repository.postDrop(fileURL: fileURL, kind: kind, eventId: eventId)
        if let eventId, let index = events.firstIndex(where: { $0.id == eventId }) {
            events[index].segments.append(contentsOf: posted)
            events[index].unseen = true
        }
        mine.append(contentsOf: posted)
        mineUnseen = true
        notice = eventId == nil ? "Your drop is up." : "Dropped in the event."
    }

    public func deleteDrop(id: String, eventId: String?) async {
        do {
            try await repository.deleteDrop(id: id, eventId: eventId)
            mine.removeAll { $0.id == id }
            if let eventId, let index = events.firstIndex(where: { $0.id == eventId }) {
                events[index].segments.removeAll { $0.id == id }
            }
        } catch {
            notice = "Couldn't delete the drop. Try again."
        }
    }

    public func sendReply(segmentId: String, text: String) async throws {
        try await repository.sendReply(segmentId: segmentId, text: text)
    }

    /// Whether you like this drop, as the server last said (or as you just set it).
    public func isLiked(_ segmentId: String) -> Bool {
        allSegments.first { $0.id == segmentId }?.isLiked ?? false
    }

    /// Shown at once; put back if the server refuses.
    public func setLiked(segmentId: String, liked: Bool) async {
        updateSegment(segmentId) { $0.isLiked = liked }
        do {
            try await repository.setLiked(segmentId: segmentId, liked: liked)
        } catch {
            updateSegment(segmentId) { $0.isLiked = !liked }
        }
    }

    public func viewers(segmentId: String) async throws -> [DropViewer] {
        try await repository.loadViewers(segmentId: segmentId)
    }

    public func replies(segmentId: String) async throws -> [DropReply] {
        try await repository.loadReplies(segmentId: segmentId)
    }

    public func markSeen(ringId: String) async {
        if ringId == "me" {
            mineUnseen = false
            if let latest = mine.last?.id { defaults.set(latest, forKey: watchedMineKey) }
            return
        }
        if ringId.hasPrefix("event:"), let index = events.firstIndex(where: { $0.id == String(ringId.dropFirst(6)) }) {
            events[index].unseen = false
        }
        if let index = people.firstIndex(where: { $0.id == ringId }) {
            people[index].unseen = false
        }
        try? await repository.markSeen(ringId: ringId)
    }

    private var allSegments: [DropSegment] {
        mine + people.flatMap(\.segments) + events.flatMap(\.segments)
    }

    private func updateSegment(_ id: String, _ change: (inout DropSegment) -> Void) {
        for p in people.indices {
            for s in people[p].segments.indices where people[p].segments[s].id == id { change(&people[p].segments[s]) }
        }
        for e in events.indices {
            for s in events[e].segments.indices where events[e].segments[s].id == id { change(&events[e].segments[s]) }
        }
        for s in mine.indices where mine[s].id == id { change(&mine[s]) }
    }
}
