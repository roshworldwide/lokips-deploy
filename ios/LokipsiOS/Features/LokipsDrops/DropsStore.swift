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

    func post(fileURL: URL, kind: DropKind, eventId: String?, seconds: Int,
              meta: DropPostMeta? = nil, stickers: [DropSticker] = []) async throws {
        uploading = true
        defer { uploading = false }
        let posted = try await api.postDrop(fileURL: fileURL, kind: kind, eventId: eventId,
                                            seconds: seconds, meta: meta, stickers: stickers)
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

    /// A5: who saw and who liked one of your own drops. Kept per drop, so
    /// stepping back to a drop the sheet already loaded opens on real rows
    /// instead of a spinner.
    private(set) var activity: [String: DropActivity] = [:]

    func activity(for segmentId: String) -> DropActivity { activity[segmentId] ?? DropActivity() }

    /// Loads it once per drop unless `force` — the sheet asks on open, and
    /// again after a like comes in.
    func loadActivity(segmentId: String, force: Bool = false) async {
        if !force, activity[segmentId]?.loaded == true { return }
        guard let viewers = try? await api.viewers(segmentId: segmentId) else {
            // A backend without the route: an empty, *loaded* list, so the
            // sheet says "No views yet" rather than spinning for ever.
            activity[segmentId] = DropActivity(viewers: [], loaded: true)
            return
        }
        activity[segmentId] = DropActivity(viewers: viewers, loaded: true)
    }

    func markSeen(_ ringId: String) async {
        if ringId == "me" { mineUnseen = false }
        if ringId.hasPrefix("event:"), let index = events.firstIndex(where: { "event:\($0.id)" == ringId }) {
            events[index].unseen = false
        }
        if let index = people.firstIndex(where: { $0.id == ringId }) { people[index].unseen = false }
        try? await api.markSeen(ringId: ringId)
    }

    // MARK: Loading one person or one drop

    /// Loads a person's drops into the store if they aren't there, so the
    /// viewer can open on them — the profile ring's "View drop", and a
    /// mention that the viewer couldn't otherwise reach.
    ///
    /// Returns false when nothing is live, which is the signal to drop the
    /// ring rather than open an empty viewer.
    @discardableResult
    func ensurePerson(userId: String) async -> Bool {
        if userId == meId { return !mine.isEmpty }
        if let existing = people.first(where: { $0.id == userId }), !existing.segments.isEmpty {
            return true
        }
        guard let person = try? await api.loadPerson(userId: userId), !person.segments.isEmpty else {
            // Nothing visible any more: forget what we had, so no ring shows.
            people.removeAll { $0.id == userId }
            return false
        }
        if let index = people.firstIndex(where: { $0.id == userId }) {
            people[index] = person
        } else {
            people.append(person)
        }
        return true
    }

    /// Loads one drop and the person or event it belongs to, so a message
    /// card or a notification can open the viewer on it. The route to pass
    /// the viewer comes back with it.
    func ensureDrop(id: String) async -> (route: DropRoute, available: Bool, canReshare: Bool)? {
        guard let lookup = try? await api.loadDrop(id: id) else { return nil }
        guard lookup.available else {
            return (route(for: lookup), false, false)
        }
        if let person = lookup.person {
            if let index = people.firstIndex(where: { $0.id == person.id }) {
                people[index] = person
            } else {
                people.append(person)
            }
        }
        if let event = lookup.event {
            if let index = events.firstIndex(where: { $0.id == event.id }) {
                events[index] = event
            } else {
                events.append(event)
            }
        }
        return (route(for: lookup), true, lookup.canReshare)
    }

    // MARK: Reporting, and hiding what was reported

    /// Sends the report (C2). The viewer owns the retry, reusing one
    /// `clientReportId`, so a second attempt is never a second report.
    func report(segment: DropSegment, reason: DropReportReason, details: String?,
                eventId: String?, clientReportId: UUID) async throws -> DropReportResult {
        try await api.reportDrop(segmentId: segment.id, reason: reason, details: details,
                                 eventId: eventId, clientReportId: clientReportId)
    }

    /// Takes reported segments out of every list for this session (A5). A
    /// ring left with nothing in it goes with them; the server won't send it
    /// again either (C4).
    func hide(segmentIds: Set<String>) {
        guard !segmentIds.isEmpty else { return }
        for index in people.indices {
            people[index].segments.removeAll { segmentIds.contains($0.id) }
        }
        people.removeAll { $0.segments.isEmpty }
        for index in events.indices {
            events[index].segments.removeAll { segmentIds.contains($0.id) }
        }
        mine.removeAll { segmentIds.contains($0.id) }
    }

    /// Puts people in the store without a network round trip, for the
    /// tests that exercise `hide(segmentIds:)`.
    func seedForTest(people seeded: [DropPerson]) { people = seeded }

    /// The viewer's notice line, which `DropsFeature` already shows.
    func flash(notice text: String) { flash(text) }

    /// One drop on its own, with whether the viewer may still see or
    /// reshare it — the reshare composer asks twice, once to open and once
    /// before it posts.
    func loadDrop(id: String) async throws -> DropLookup? {
        try await api.loadDrop(id: id)
    }

    /// People to offer in the mention sheet, before anything is typed.
    func mentionSuggestions() async throws -> [MentionCandidate] {
        try await api.suggestedMentions()
    }

    func searchMentions(query: String) async throws -> [MentionCandidate] {
        try await api.searchMentions(query: query)
    }

    /// GIPHY stickers for the GIF tab (`.off` when the server has no key).
    func gifs(query: String, offset: Int) async throws -> DropGifPage {
        try await api.gifs(query: query, offset: offset)
    }

    private func route(for lookup: DropLookup) -> DropRoute {
        if let event = lookup.event { return .event(event.id) }
        if lookup.segment.isMine { return .mine }
        return .person(lookup.segment.authorId)
    }

    /// The ring a person should show on their profile, from what the store
    /// already knows. Nil when the store has nothing to say, so the profile
    /// keeps the server's answer.
    func ring(for userId: String) -> DropRingState? {
        if userId == meId { return mine.isEmpty ? DropRingState.none : (mineUnseen ? .unseen : .seen) }
        guard let person = people.first(where: { $0.id == userId }) else { return nil }
        if person.segments.isEmpty { return DropRingState.none }
        return person.unseen ? .unseen : .seen
    }

    private func flash(_ text: String) {
        notice = text
        Task { try? await Task.sleep(for: .seconds(2.8)); if notice == text { notice = nil } }
    }
}
