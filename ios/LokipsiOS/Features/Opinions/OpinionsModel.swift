import Foundation
import Observation
import UIKit

public enum VoteDir: String, Codable, Sendable {
    case up, down
}

// Lokips app copy of the LokipsOpinions package ("ios_opinions file/"). The
// screens keep the package's look; since Blank 67 (2026-10-05) the data is the
// Opinions API (`OpinionsService`, backend `routes/opinions.routes.ts`) — the
// same one web and Android use — instead of the package's sample data. The
// types below decode the API's JSON; OpinionsStore is rewritten around it.

/// An L.Topic: public and attributed — its creator's handle is shown.
public struct Topic: Identifiable, Equatable, Sendable {
    public var id: String
    public var slug: String
    public var name: String
    public var description: String
    public var opinionCount: Int
    public var views: Int
    public var createdAt: Date
    /// The logo's bytes, from the API's small `data:` URL; nil = the gradient letter mark.
    public var logoData: Data?
    public var creatorHandle: String
    /// The viewer's own state: they saved it; they created it (so may delete it).
    public var isSaved: Bool
    public var isMine: Bool
}

/// The topic an opinion sits in, as `GET /opinions/me` and `/opinions/saved` send it.
public struct TopicRef: Equatable, Sendable, Decodable {
    public var id: String
    public var slug: String
    public var name: String
    public var description: String

    init(id: String, slug: String, name: String, description: String) {
        self.id = id
        self.slug = slug
        self.name = name
        self.description = description
    }

    init(_ topic: Topic) {
        self.init(id: topic.id, slug: topic.slug, name: topic.name, description: topic.description)
    }

    private enum CodingKeys: String, CodingKey { case id, slug, name, description }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        slug = try c.decode(String.self, forKey: .slug)
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? "L.\(slug)"
        description = try c.decodeIfPresent(String.self, forKey: .description) ?? ""
    }
}

/// An anonymous opinion. Its author is only ever `authorOpinionId`, their
/// pseudonym; `myVote` / `isSaved` / `isMine` are the viewer's own state, and
/// the counts already include the viewer's vote.
public struct Opinion: Identifiable, Equatable, Sendable {
    public var id: String
    public var topicId: String
    public var authorOpinionId: String
    public var text: String
    public var upvotes: Int
    public var downvotes: Int
    public var views: Int
    public var createdAt: Date
    public var avatarSeed: String
    public var myVote: VoteDir?
    public var isSaved: Bool
    public var isMine: Bool
    /// Only on My Opinions and Saved rows.
    public var topic: TopicRef?

    /// The thread's sort key (the API's `score`).
    public var score: Int { upvotes - downvotes }

    /// The viewer's one vote moved to `next`: the counts change by the
    /// difference — the server's counts already hold the old vote.
    func voting(_ next: VoteDir?) -> Opinion {
        var o = self
        o.upvotes += (next == .up ? 1 : 0) - (myVote == .up ? 1 : 0)
        o.downvotes += (next == .down ? 1 : 0) - (myVote == .down ? 1 : 0)
        o.myVote = next
        return o
    }
}

// Lenient on purpose: this binary can't be patched alongside the server, so a
// missing optional field (`isMine` on an older server) reads as its default
// rather than failing the whole list.
extension Topic: Decodable {
    private enum CodingKeys: String, CodingKey {
        case id, slug, name, description, logo, createdAt, opinionCount, views, creatorHandle, isSaved, isMine
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        slug = try c.decode(String.self, forKey: .slug)
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? "L.\(slug)"
        description = try c.decodeIfPresent(String.self, forKey: .description) ?? ""
        opinionCount = try c.decodeIfPresent(Int.self, forKey: .opinionCount) ?? 0
        views = try c.decodeIfPresent(Int.self, forKey: .views) ?? 0
        createdAt = OpinionsFormat.date(ms: try c.decodeIfPresent(Double.self, forKey: .createdAt) ?? 0)
        logoData = try c.decodeIfPresent(String.self, forKey: .logo).flatMap(OpinionsLogo.data(fromDataURL:))
        creatorHandle = try c.decodeIfPresent(String.self, forKey: .creatorHandle) ?? ""
        isSaved = try c.decodeIfPresent(Bool.self, forKey: .isSaved) ?? false
        isMine = try c.decodeIfPresent(Bool.self, forKey: .isMine) ?? false
    }
}

extension Opinion: Decodable {
    private enum CodingKeys: String, CodingKey {
        case id, topicId, authorOpinionId, text, upvotes, downvotes, views, createdAt, avatarSeed
        case myVote, isSaved, isMine, topic
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        topicId = try c.decode(String.self, forKey: .topicId)
        authorOpinionId = try c.decodeIfPresent(String.self, forKey: .authorOpinionId) ?? ""
        text = try c.decodeIfPresent(String.self, forKey: .text) ?? ""
        upvotes = try c.decodeIfPresent(Int.self, forKey: .upvotes) ?? 0
        downvotes = try c.decodeIfPresent(Int.self, forKey: .downvotes) ?? 0
        views = try c.decodeIfPresent(Int.self, forKey: .views) ?? 0
        createdAt = OpinionsFormat.date(ms: try c.decodeIfPresent(Double.self, forKey: .createdAt) ?? 0)
        avatarSeed = try c.decodeIfPresent(String.self, forKey: .avatarSeed) ?? id
        // An unknown direction reads as no vote rather than failing the row.
        myVote = (try? c.decodeIfPresent(VoteDir.self, forKey: .myVote)) ?? nil
        isSaved = try c.decodeIfPresent(Bool.self, forKey: .isSaved) ?? false
        isMine = try c.decodeIfPresent(Bool.self, forKey: .isMine) ?? false
        topic = try c.decodeIfPresent(TopicRef.self, forKey: .topic)
    }
}

/// The signed-in account's own opinion ID (from `GET /opinions/me`) — shown
/// only to that account: "You'll appear as …", "My ID: …".
public struct Viewer: Equatable, Sendable {
    public var opinionId: String
    public var handle: String
}

public enum OpinionsFormat {
    public static func count(_ n: Int) -> String {
        let f = NumberFormatter()
        f.numberStyle = .decimal
        f.groupingSeparator = ","
        return f.string(from: NSNumber(value: n)) ?? "\(n)"
    }

    public static func ago(_ date: Date, now: Date = .now) -> String {
        let seconds = max(0, now.timeIntervalSince(date))
        let min = Int(seconds / 60)
        if min < 1 { return "Just now" }
        if min < 60 { return min == 1 ? "1 minute ago" : "\(min) minutes ago" }
        let hr = min / 60
        if hr < 24 { return hr == 1 ? "1 hour ago" : "\(hr) hours ago" }
        let day = hr / 24
        if day < 7 { return day == 1 ? "1 day ago" : "\(day) days ago" }
        let week = day / 7
        if week < 5 { return week == 1 ? "1 week ago" : "\(week) weeks ago" }
        let month = max(1, day / 30)
        return month == 1 ? "1 month ago" : "\(month) months ago"
    }

    public static func score(up: Int, down: Int) -> Int { up - down }

    /// Lokips (client 2026-10-08): a topic card's second line, "1 opinion ·
    /// Created just now" — singular for one, the time lower-case mid-line, and
    /// "Created …" kept on one line (no-break spaces) when the line wraps.
    public static func topicMeta(opinions: Int, createdAt: Date, now: Date = .now) -> String {
        let when = ago(createdAt, now: now)
        let lowered = when.prefix(1).lowercased() + when.dropFirst()
        let created = "Created \(lowered)".replacingOccurrences(of: " ", with: "\u{00A0}")
        return "\(count(opinions)) \(opinions == 1 ? "opinion" : "opinions") · \(created)"
    }

    /// The API's epoch milliseconds.
    static func date(ms: Double) -> Date { Date(timeIntervalSince1970: ms / 1000) }
}

/// A topic logo the way the API takes it (`CreateTopicBody.logo`): a
/// `data:image/(png|jpeg);base64,…` URL of at most 200,000 characters. The
/// clients crop to a 160 px square, which comes to a few tens of kilobytes.
enum OpinionsLogo {
    static let side: CGFloat = 160
    static let maxDataURLLength = 200_000

    struct Encoded: Equatable, Sendable {
        /// The JPEG itself, for the form's preview.
        let jpeg: Data
        let dataURL: String
    }

    /// A picked image (any format UIKit reads — HEIC included) as a logo:
    /// centre-cropped to a `side`-pixel square, flattened onto white so a
    /// transparent PNG doesn't turn black, JPEG, stepping the quality down
    /// until the `data:` URL fits `maxLength`. Nil when the bytes aren't an
    /// image or nothing fits.
    static func encode(_ data: Data, side: CGFloat = side, maxLength: Int = maxDataURLLength) -> Encoded? {
        guard let image = UIImage(data: data), image.size.width > 0, image.size.height > 0 else { return nil }
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let size = CGSize(width: side, height: side)
        let square = UIGraphicsImageRenderer(size: size, format: format).image { context in
            UIColor.white.setFill()
            context.fill(CGRect(origin: .zero, size: size))
            let scale = max(side / image.size.width, side / image.size.height)
            let width = image.size.width * scale
            let height = image.size.height * scale
            image.draw(in: CGRect(x: (side - width) / 2, y: (side - height) / 2, width: width, height: height))
        }
        for quality in [0.86, 0.7, 0.5, 0.3, 0.1] {
            guard let jpeg = square.jpegData(compressionQuality: quality) else { return nil }
            let url = "data:image/jpeg;base64," + jpeg.base64EncodedString()
            if url.utf8.count <= maxLength { return Encoded(jpeg: jpeg, dataURL: url) }
        }
        return nil
    }

    /// The bytes of a base64 `data:` URL (what the API sends as `logo`).
    static func data(fromDataURL url: String) -> Data? {
        guard url.hasPrefix("data:"), let comma = url.firstIndex(of: ",") else { return nil }
        guard url[..<comma].hasSuffix(";base64") else { return nil }
        return Data(base64Encoded: String(url[url.index(after: comma)...]))
    }
}

/// The Opinions screens' state for one signed-in account (MainTabView makes a
/// new one per account), on the Opinions API.
///
/// Topics and opinions live once each, by id, so a vote, save, view or delete
/// shows on every screen holding that item — home, a thread, My Opinions,
/// Saved → Opinions — at once; the lists keep only ids (web's store works the
/// same way). Writes are optimistic where the package's were instant (votes,
/// saves) and roll back with a toast when the server says no.
@Observable
@MainActor
public final class OpinionsStore {
    public static let site = "https://www.lokips.com"

    /// Where a list stands. `missing` is a thread whose topic is gone (404).
    enum Phase: Equatable {
        case idle, loading, loaded, missing
        case failed(String)
    }

    struct ThreadState: Equatable {
        var ids: [String] = []
        /// The next page's offset, nil on the last page.
        var cursor: String?
        var phase: Phase = .idle
        /// Why the next page didn't load — the end of the thread shows it with
        /// Try again instead of its spinner; nil otherwise.
        var moreError: String?
    }

    struct OpenRequest: Equatable {
        let topicId: String
        let opinionId: String?
    }

    // MARK: - State

    private(set) var topicsById: [String: Topic] = [:]
    private(set) var opinionsById: [String: Opinion] = [:]

    private(set) var homeIds: [String] = []
    private(set) var homeCursor: String?
    private(set) var homePhase: Phase = .idle
    /// Why home's next page didn't load (the list offers Try again), nil otherwise.
    private(set) var homeMoreError: String?

    private(set) var threads: [String: ThreadState] = [:]

    private(set) var mineIds: [String] = []
    private(set) var mineCursor: String?
    private(set) var minePhase: Phase = .idle
    /// Why My Opinions' next page didn't load, nil otherwise.
    private(set) var mineMoreError: String?

    private(set) var savedTopicIds: [String] = []
    private(set) var savedOpinionIds: [String] = []
    private(set) var savedPhase: Phase = .idle

    /// Lokips (client 2026-10-08): the L.Topics each profile's tab lists — the
    /// ones that account created, newest first — by user id.
    struct UserTopicsState: Equatable {
        var ids: [String] = []
        var cursor: String?
        var phase: Phase = .idle
        var moreError: String?
    }
    private(set) var userTopicLists: [String: UserTopicsState] = [:]

    /// The account's own opinion ID, from `GET /opinions/me`; nil until it loads.
    private(set) var viewer: Viewer?

    public var toast: String?
    /// Lokips: a thread the Saved page asked to open (OpinionsRootView takes it).
    var openRequest: OpenRequest?
    /// The Opinions navigation stack (OpinionsRootView binds to it). Here, not
    /// in the view, so deleting a topic can take every screen of it away.
    var path: [OpinionsRoute] = []

    @ObservationIgnored private let service: OpinionsService
    @ObservationIgnored private var viewerLoading = false
    /// The next-page loads on their way, one per list (see `loadMore`).
    @ObservationIgnored private var moreLoads: [MoreList: (cursor: String, task: Task<Void, Never>)] = [:]
    /// Bumped per tap, so only the latest vote / save on an item settles it —
    /// an earlier request finishing late can't undo a later tap.
    @ObservationIgnored private var generations: [String: Int] = [:]

    /// Views: when each id last went out, and what's waiting for the next batch.
    @ObservationIgnored private var lastSeen: [String: Date] = [:]
    @ObservationIgnored private var pendingTopicViews: [String] = []
    @ObservationIgnored private var pendingOpinionViews: [String] = []
    @ObservationIgnored private var viewFlush: Task<Void, Never>?
    @ObservationIgnored private let viewDelay: Duration

    init(service: OpinionsService = OpinionsService(), viewDelay: Duration = .milliseconds(1500)) {
        self.service = service
        self.viewDelay = viewDelay
    }

    // MARK: - Reading

    /// Opinions home: every topic, newest first. The server has no "featured"
    /// flag (the package's sample data had one), so all of them show.
    var homeTopics: [Topic] { homeIds.compactMap { topicsById[$0] } }

    public func topic(id: String) -> Topic? { topicsById[id] }

    func thread(_ topicId: String) -> ThreadState? { threads[topicId] }

    /// A thread's opinions in the server's order — best score, then more
    /// upvotes, then newest — with one you just posted on top.
    func threadOpinions(_ topicId: String) -> [Opinion] {
        threads[topicId]?.ids.compactMap { opinionsById[$0] } ?? []
    }

    /// My Opinions, newest first.
    var mine: [Opinion] { mineIds.compactMap { opinionsById[$0] } }

    /// The L.Topics `userId` created (their profile's tab), newest first.
    func userTopics(_ userId: String) -> [Topic] {
        userTopicLists[userId]?.ids.compactMap { topicsById[$0] } ?? []
    }

    /// Saved → Opinions. Unsaving one drops it from here at once.
    var savedTopics: [Topic] { savedTopicIds.compactMap { topicsById[$0] }.filter(\.isSaved) }
    var savedOpinions: [Opinion] { savedOpinionIds.compactMap { opinionsById[$0] }.filter(\.isSaved) }

    /// The slug an opinion's share link uses, from its own topic reference or
    /// the topic it was loaded with.
    func slug(for opinion: Opinion) -> String? {
        opinion.topic?.slug ?? topicsById[opinion.topicId]?.slug
    }

    // MARK: - Loading

    /// The home list. The first call loads; later ones (the home showing
    /// again, pull to refresh) re-read the first page and merge it in, so a
    /// refresh brings new topics without cutting off what was paged in below.
    func loadHome() async {
        if homePhase != .loaded { homePhase = .loading }
        do {
            let page = try await service.topics()
            put(page.topics)
            let ids = page.topics.map(\.id)
            if let last = page.topics.last, page.nextCursor != nil {
                // The page now *is* everything down to its last topic; what
                // was paged in below that stays, with the cursor that got it.
                let below = homeIds.filter { id in
                    guard !ids.contains(id), let t = topicsById[id] else { return false }
                    return (t.createdAt, t.id) < (last.createdAt, last.id)
                }
                homeIds = ids + below
                if below.isEmpty { homeCursor = page.nextCursor }
            } else {
                homeIds = ids
                homeCursor = page.nextCursor
            }
            homePhase = .loaded
            // A fresh start: the end of the list tries its page again.
            homeMoreError = nil
        } catch {
            if Self.isCancellation(error) {
                if homePhase == .loading { homePhase = .idle }
            } else if homePhase != .loaded {
                homePhase = .failed(Self.message(error, fallback: "Couldn't load opinions."))
            }
        }
    }

    /// Home's next page (the end of the list came into view). A failure is
    /// kept in `homeMoreError` for the list to show with Try again.
    func loadMoreHome() async {
        await loadMore(.home, cursor: homeCursor)
    }

    /// A profile's L.Topics: the first page, each time the tab shows (topics
    /// made or deleted since come and go).
    func loadUserTopics(_ userId: String) async {
        if userTopicLists[userId]?.phase != .loaded {
            userTopicLists[userId, default: UserTopicsState()].phase = .loading
        }
        do {
            let page = try await service.topics(userId: userId)
            put(page.topics)
            userTopicLists[userId] = UserTopicsState(ids: page.topics.map(\.id), cursor: page.nextCursor, phase: .loaded)
        } catch {
            if Self.isCancellation(error) {
                if userTopicLists[userId]?.phase == .loading { userTopicLists[userId]?.phase = .idle }
            } else if userTopicLists[userId]?.phase != .loaded {
                userTopicLists[userId]?.phase = .failed(Self.message(error, fallback: "Couldn't load L.Topics."))
            }
        }
    }

    func loadMoreUserTopics(_ userId: String) async {
        await loadMore(.user(userId), cursor: userTopicLists[userId]?.cursor)
    }

    /// Loads the viewer's opinion ID unless it's here already. Never throws:
    /// without it the compose sheet says it without the ID.
    func ensureViewer() async {
        guard viewer == nil, !viewerLoading else { return }
        viewerLoading = true
        defer { viewerLoading = false }
        if let page = try? await service.mine(), let viewer = Self.viewer(from: page) {
            self.viewer = viewer
        }
    }

    /// A topic's thread from the top, with `focus` — an opinion to land on —
    /// included even when it isn't on the first page.
    func loadThread(_ topicId: String, focus: String? = nil) async {
        if threads[topicId]?.phase != .loaded {
            var state = threads[topicId] ?? ThreadState()
            state.phase = .loading
            threads[topicId] = state
        }
        do {
            let page = try await service.thread(topicId, focus: focus)
            put([page.topic])
            let list = page.opinions + (page.focus.map { [$0] } ?? [])
            put(list)
            threads[page.topic.id] = ThreadState(
                ids: ranked(Self.unique(list.map(\.id))), cursor: page.nextCursor, phase: .loaded
            )
            // Asked for by slug: the thread lives under the topic's id.
            if page.topic.id != topicId { threads[topicId] = nil }
        } catch {
            if Self.isCancellation(error) {
                if threads[topicId]?.phase == .loading { threads[topicId]?.phase = .idle }
            } else if Self.isNotFound(error) {
                // Deleted (or its creator's account is gone): nothing can open it now.
                removeTopicLocally(topicId)
                threads[topicId] = ThreadState(phase: .missing)
            } else if threads[topicId]?.phase != .loaded {
                threads[topicId]?.phase = .failed(Self.message(error, fallback: "Couldn't load this topic."))
            }
        }
    }

    /// A thread's next page (the end of the thread came into view). A failure
    /// is kept in the thread's `moreError` for it to show with Try again.
    func loadMoreThread(_ topicId: String) async {
        await loadMore(.thread(topicId), cursor: threads[topicId]?.cursor)
    }

    /// My Opinions from the top (it also brings the viewer's opinion ID).
    func loadMine() async {
        if minePhase != .loaded { minePhase = .loading }
        do {
            let page = try await service.mine()
            if let viewer = Self.viewer(from: page) { self.viewer = viewer }
            put(page.opinions)
            mineIds = page.opinions.map(\.id)
            mineCursor = page.nextCursor
            minePhase = .loaded
            mineMoreError = nil
        } catch {
            if Self.isCancellation(error) {
                if minePhase == .loading { minePhase = .idle }
            } else if minePhase != .loaded {
                minePhase = .failed(Self.message(error, fallback: "Couldn't load your opinions."))
            }
        }
    }

    /// My Opinions' next page (the end of the list came into view). A failure
    /// is kept in `mineMoreError` for the list to show with Try again.
    func loadMoreMine() async {
        await loadMore(.mine, cursor: mineCursor)
    }

    /// The lists that page: home, My Opinions, a topic's thread.
    private enum MoreList: Hashable {
        case home, mine
        case thread(String)
        /// A profile's L.Topics, by user id.
        case user(String)
    }

    /// Loads `list`'s page at `cursor` — or waits for that load if it's already
    /// on its way. The load runs in a task of its own, not the caller's: the
    /// caller is often a spinner's `.task`, which SwiftUI cancels when the
    /// spinner scrolls away. Scrolling it away and back then neither cancels
    /// the page nor asks for it twice (the second `.task` waits for the first
    /// load), and nothing is left waiting on a load that was dropped.
    private func loadMore(_ list: MoreList, cursor: String?) async {
        guard let cursor else { return }
        if let running = moreLoads[list], running.cursor == cursor {
            await running.task.value
            return
        }
        let task = Task<Void, Never> { [weak self] in
            guard let self else { return }
            await fetchMore(list, cursor: cursor)
        }
        moreLoads[list] = (cursor: cursor, task: task)
        await task.value
        if moreLoads[list]?.cursor == cursor { moreLoads[list] = nil }
    }

    private func fetchMore(_ list: MoreList, cursor: String) async {
        // Try again: the spinner is back while it loads.
        setMoreError(list, nil)
        do {
            switch list {
            case .home:
                let page = try await service.topics(cursor: cursor)
                // A refresh moved the list on meanwhile: this page isn't its next one.
                guard homeCursor == cursor else { return }
                put(page.topics)
                homeIds = Self.unique(homeIds + page.topics.map(\.id))
                homeCursor = page.nextCursor
            case .mine:
                let page = try await service.mine(cursor: cursor)
                guard mineCursor == cursor else { return }
                put(page.opinions)
                mineIds = Self.unique(mineIds + page.opinions.map(\.id))
                mineCursor = page.nextCursor
            case .thread(let topicId):
                let page = try await service.thread(topicId, cursor: cursor)
                // Deleted meanwhile (don't bring it back), or started over.
                guard let current = threads[topicId], current.cursor == cursor else { return }
                put(page.opinions)
                threads[topicId]?.ids = ranked(Self.unique(current.ids + page.opinions.map(\.id)))
                threads[topicId]?.cursor = page.nextCursor
            case .user(let userId):
                let page = try await service.topics(userId: userId, cursor: cursor)
                guard let current = userTopicLists[userId], current.cursor == cursor else { return }
                put(page.topics)
                userTopicLists[userId]?.ids = Self.unique(current.ids + page.topics.map(\.id))
                userTopicLists[userId]?.cursor = page.nextCursor
            }
        } catch {
            guard !Self.isCancellation(error), self.cursor(of: list) == cursor else { return }
            let fallback: String
            switch list {
            case .home, .user: fallback = "Couldn't load more topics."
            case .mine: fallback = "Couldn't load more of your opinions."
            case .thread: fallback = "Couldn't load more opinions."
            }
            setMoreError(list, Self.message(error, fallback: fallback))
        }
    }

    private func cursor(of list: MoreList) -> String? {
        switch list {
        case .home: return homeCursor
        case .mine: return mineCursor
        case .thread(let topicId): return threads[topicId]?.cursor
        case .user(let userId): return userTopicLists[userId]?.cursor
        }
    }

    /// Written only when it changes: every write redraws the screens that read it.
    private func setMoreError(_ list: MoreList, _ error: String?) {
        switch list {
        case .home:
            if homeMoreError != error { homeMoreError = error }
        case .mine:
            if mineMoreError != error { mineMoreError = error }
        case .thread(let topicId):
            if let state = threads[topicId], state.moreError != error { threads[topicId]?.moreError = error }
        case .user(let userId):
            if let state = userTopicLists[userId], state.moreError != error { userTopicLists[userId]?.moreError = error }
        }
    }

    /// Saved → Opinions: the saved L.Topics and opinions, newest save first.
    func loadSaved() async {
        if savedPhase != .loaded { savedPhase = .loading }
        do {
            let page = try await service.saved()
            put(page.topics)
            put(page.opinions)
            savedTopicIds = page.topics.map(\.id)
            savedOpinionIds = page.opinions.map(\.id)
            savedPhase = .loaded
        } catch {
            if Self.isCancellation(error) {
                if savedPhase == .loading { savedPhase = .idle }
            } else if savedPhase != .loaded {
                savedPhase = .failed(Self.message(error, fallback: "Couldn't load your saved opinions."))
            }
        }
    }

    // MARK: - Votes and saves

    /// The viewer's one vote on an opinion: the same arrow again takes it
    /// back, the other one replaces it. The counts move at once by the
    /// difference (the server's counts already include the viewer's vote —
    /// the package added +1 on top of its sample counts) and settle on the
    /// server's answer; a failure puts them back and says so. The thread
    /// re-ranks on that answer only, so the row doesn't jump from under the
    /// finger. The returned task is the request (tests await it).
    @discardableResult
    func vote(_ id: String, _ dir: VoteDir) -> Task<Void, Never> {
        guard let before = opinionsById[id] else { return Task {} }
        let next: VoteDir? = before.myVote == dir ? nil : dir
        opinionsById[id] = before.voting(next)
        let generation = bump("vote:\(id)")
        return Task {
            do {
                let fresh = try await service.vote(id, dir: next)
                guard generations["vote:\(id)"] == generation, opinionsById[id] != nil else { return }
                // Only the vote: a save still on its way keeps its bookmark.
                opinionsById[id]?.myVote = fresh.myVote
                opinionsById[id]?.upvotes = fresh.upvotes
                opinionsById[id]?.downvotes = fresh.downvotes
                rerank(fresh.topicId)
            } catch {
                guard generations["vote:\(id)"] == generation, opinionsById[id] != nil else { return }
                opinionsById[id]?.myVote = before.myVote
                opinionsById[id]?.upvotes = before.upvotes
                opinionsById[id]?.downvotes = before.downvotes
                toast = Self.message(error, fallback: "Couldn't save your vote.")
            }
        }
    }

    @discardableResult
    func toggleSaveOpinion(_ id: String) -> Task<Void, Never> {
        guard let before = opinionsById[id] else { return Task {} }
        let saved = !before.isSaved
        opinionsById[id]?.isSaved = saved
        if saved, !savedOpinionIds.contains(id) { savedOpinionIds.insert(id, at: 0) }
        let generation = bump("save:o:\(id)")
        return Task {
            do {
                try await service.saveOpinion(id, saved: saved)
            } catch {
                guard generations["save:o:\(id)"] == generation, opinionsById[id] != nil else { return }
                opinionsById[id]?.isSaved = before.isSaved
                toast = Self.message(error, fallback: "Couldn't save the opinion.")
            }
        }
    }

    @discardableResult
    func toggleSaveTopic(_ id: String) -> Task<Void, Never> {
        guard let before = topicsById[id] else { return Task {} }
        let saved = !before.isSaved
        topicsById[id]?.isSaved = saved
        if saved, !savedTopicIds.contains(id) { savedTopicIds.insert(id, at: 0) }
        let generation = bump("save:t:\(id)")
        return Task {
            do {
                try await service.saveTopic(id, saved: saved)
            } catch {
                guard generations["save:t:\(id)"] == generation, topicsById[id] != nil else { return }
                topicsById[id]?.isSaved = before.isSaved
                toast = Self.message(error, fallback: "Couldn't save the topic.")
            }
        }
    }

    // MARK: - Views

    /// A topic card or thread came into view. Batched, see `flushViews`.
    func noteTopicSeen(_ id: String, at now: Date = .now) {
        guard fresh("t:\(id)", now) else { return }
        pendingTopicViews.append(id)
        scheduleViewFlush()
    }

    func noteOpinionSeen(_ id: String, at now: Date = .now) {
        guard fresh("o:\(id)", now) else { return }
        pendingOpinionViews.append(id)
        scheduleViewFlush()
    }

    /// Sends the views noted since the last batch — one request per 50
    /// topics / 100 opinions, the API's caps — and shows the fresh totals it
    /// answers with. The server counts one view per viewer per hour; the
    /// client only keeps the same id from going out twice within that hour.
    /// A lost view isn't worth an error.
    func flushViews() async {
        // Called directly (tests): the scheduled batch would find nothing left.
        viewFlush?.cancel()
        viewFlush = nil
        await sendPendingViews()
    }

    private func sendPendingViews() async {
        while !pendingTopicViews.isEmpty || !pendingOpinionViews.isEmpty {
            let topics = Array(pendingTopicViews.prefix(OpinionsService.maxTopicViews))
            let opinions = Array(pendingOpinionViews.prefix(OpinionsService.maxOpinionViews))
            pendingTopicViews.removeFirst(topics.count)
            pendingOpinionViews.removeFirst(opinions.count)
            guard let counts = try? await service.recordViews(topicIds: topics, opinionIds: opinions) else { continue }
            for (id, views) in counts.topics where topicsById[id] != nil { topicsById[id]?.views = views }
            for (id, views) in counts.opinions where opinionsById[id] != nil { opinionsById[id]?.views = views }
        }
    }

    private func fresh(_ key: String, _ now: Date) -> Bool {
        if let at = lastSeen[key], now.timeIntervalSince(at) < 60 * 60 { return false }
        lastSeen[key] = now
        return true
    }

    private func scheduleViewFlush() {
        guard viewFlush == nil else { return }
        // Weak: a store dropped meanwhile (another account signed in — MainTabView
        // makes a new one) mustn't report its views under the next account's token.
        viewFlush = Task { [weak self, viewDelay] in
            try? await Task.sleep(for: viewDelay)
            guard let self, !Task.isCancelled else { return }
            viewFlush = nil
            await sendPendingViews()
        }
    }

    // MARK: - Writing

    /// Starts an L.Topic and puts it first on home. Throws for the form to
    /// show — `APIError.conflict` when the name is taken.
    func createTopic(slug: String, description: String, logo: String?) async throws -> Topic {
        let topic = try await service.createTopic(
            slug: slug.trimmingCharacters(in: .whitespacesAndNewlines),
            description: description.trimmingCharacters(in: .whitespacesAndNewlines),
            logo: logo
        )
        put([topic])
        homeIds = [topic.id] + homeIds.filter { $0 != topic.id }
        toast = "Topic created"
        return topic
    }

    /// Create a Topic is done: back to the screen it was opened from — only
    /// if it's still the top of the stack. The request can outlive the form
    /// (Back mid-request, the stack emptied by a topic delete or by opening
    /// Opinions afresh), and taking another screen off then — or calling
    /// `removeLast` on an empty stack, which traps — is worse than staying.
    /// The topic is on home either way (`createTopic`).
    func closeCreate() {
        guard path.last == .create else { return }
        path.removeLast()
    }

    /// Posts an opinion as the viewer's opinion ID, on top of its thread and My
    /// Opinions. Throws for the compose sheet, which keeps the draft — the
    /// server rolls a failed post back, so trying again can't double it.
    func postOpinion(topicId: String, text: String, avatarSeed: String) async throws -> Opinion {
        var opinion = try await service.postOpinion(
            topicId: topicId, text: text.trimmingCharacters(in: .whitespacesAndNewlines), avatarSeed: avatarSeed
        )
        if let topic = topicsById[topicId] {
            opinion.topic = TopicRef(topic)
            topicsById[topicId]?.opinionCount += 1
        }
        put([opinion])
        if let ids = threads[topicId]?.ids { threads[topicId]?.ids = [opinion.id] + ids.filter { $0 != opinion.id } }
        if minePhase == .loaded { mineIds = [opinion.id] + mineIds.filter { $0 != opinion.id } }
        toast = "Opinion posted"
        return opinion
    }

    /// Deletes one of the viewer's own opinions (the server refuses anyone
    /// else's): it leaves the thread, My Opinions and Saved, and its topic's
    /// count drops. False after a failure, which toasts.
    @discardableResult
    func deleteOpinion(_ id: String) async -> Bool {
        do {
            try await service.deleteOpinion(id)
        } catch let error where Self.isNotFound(error) {
            // Already gone: drop it here too.
        } catch {
            toast = Self.message(error, fallback: "Couldn't delete the opinion.")
            return false
        }
        if let topicId = opinionsById[id]?.topicId, let count = topicsById[topicId]?.opinionCount {
            topicsById[topicId]?.opinionCount = max(0, count - 1)
        }
        removeOpinionsLocally([id])
        toast = "Opinion deleted"
        return true
    }

    /// The creator deleting their topic and every opinion in it (the server
    /// checks it's theirs). It leaves every list, and the Opinions screens go
    /// back to home — no screen is left showing it.
    @discardableResult
    func deleteTopic(_ id: String) async -> Bool {
        do {
            try await service.deleteTopic(id)
        } catch let error where Self.isNotFound(error) {
            // Already gone.
        } catch {
            toast = Self.message(error, fallback: "Couldn't delete the topic.")
            return false
        }
        removeTopicLocally(id)
        path = []
        toast = "Topic deleted"
        return true
    }

    /// Reports someone else's opinion (anonymous content needs a report path).
    @discardableResult
    func report(_ id: String) -> Task<Void, Never> {
        Task {
            do {
                try await service.report(id, reason: "inappropriate")
                toast = "Reported. Thanks for letting us know."
            } catch {
                toast = Self.message(error, fallback: "Couldn't report the opinion.")
            }
        }
    }

    /// The Create a Topic form's live check: false when the name is taken, nil
    /// when it couldn't be checked (the create call's 409 still catches it).
    func slugAvailable(_ slug: String) async -> Bool? {
        try? await service.slugAvailable(slug)
    }

    public func shareURL(topic: Topic, opinionId: String? = nil) -> URL {
        shareURL(slug: topic.slug, opinionId: opinionId)
    }

    public func shareURL(slug: String, opinionId: String? = nil) -> URL {
        var path = "/opinions/\(slug)"
        if let opinionId { path += "/\(opinionId)" }
        return URL(string: Self.site + path.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed)!)!
    }

    // MARK: - Helpers

    /// What to tell the user about a failed call: the server's own message for
    /// a 4xx it explained, the offline text when offline, else `fallback`.
    static func message(_ error: Error, fallback: String) -> String {
        guard let api = error as? APIError else { return fallback }
        switch api {
        case .server(let status, _, _) where status >= 500: return fallback
        case .decoding, .invalidResponse: return fallback
        default: return api.errorDescription ?? fallback
        }
    }

    static func isNotFound(_ error: Error) -> Bool {
        if case .notFound = error as? APIError { return true }
        return false
    }

    /// A screen's load cancelled because the screen went away — not a failure.
    static func isCancellation(_ error: Error) -> Bool {
        if error is CancellationError { return true }
        if case .network(let urlError) = error as? APIError, urlError.code == .cancelled { return true }
        return false
    }

    private static func viewer(from page: OpinionsService.MinePage) -> Viewer? {
        guard let id = page.opinionId?.trimmingCharacters(in: .whitespaces), !id.isEmpty else { return nil }
        return Viewer(opinionId: id, handle: page.handle ?? "")
    }

    private static func unique(_ ids: [String]) -> [String] {
        var seen = Set<String>()
        return ids.filter { seen.insert($0).inserted }
    }

    /// Thread order, as the server sorts it: best score, then more upvotes,
    /// then newest.
    static func ranksBefore(_ a: Opinion, _ b: Opinion) -> Bool {
        if a.score != b.score { return a.score > b.score }
        if a.upvotes != b.upvotes { return a.upvotes > b.upvotes }
        if a.createdAt != b.createdAt { return a.createdAt > b.createdAt }
        return a.id > b.id
    }

    private func ranked(_ ids: [String]) -> [String] {
        ids.compactMap { opinionsById[$0] }.sorted(by: Self.ranksBefore).map(\.id)
    }

    private func rerank(_ topicId: String) {
        guard let ids = threads[topicId]?.ids else { return }
        threads[topicId]?.ids = ranked(ids)
    }

    private func bump(_ key: String) -> Int {
        let next = (generations[key] ?? 0) + 1
        generations[key] = next
        return next
    }

    private func put(_ list: [Topic]) {
        guard !list.isEmpty else { return }
        var next = topicsById
        for topic in list { next[topic.id] = topic }
        topicsById = next
    }

    /// Only My Opinions and Saved rows carry `topic`; a thread page or a vote
    /// answer has the same opinion without it, so the one we have is kept.
    private func put(_ list: [Opinion]) {
        guard !list.isEmpty else { return }
        var next = opinionsById
        for var opinion in list {
            if opinion.topic == nil { opinion.topic = next[opinion.id]?.topic }
            next[opinion.id] = opinion
        }
        opinionsById = next
    }

    private func removeOpinionsLocally(_ ids: Set<String>) {
        guard !ids.isEmpty else { return }
        opinionsById = opinionsById.filter { !ids.contains($0.key) }
        for (topicId, state) in threads where state.ids.contains(where: ids.contains) {
            threads[topicId]?.ids = state.ids.filter { !ids.contains($0) }
        }
        mineIds.removeAll(where: ids.contains)
        savedOpinionIds.removeAll(where: ids.contains)
        pendingOpinionViews.removeAll(where: ids.contains)
    }

    private func removeTopicLocally(_ id: String) {
        topicsById[id] = nil
        threads[id] = nil
        homeIds.removeAll { $0 == id }
        savedTopicIds.removeAll { $0 == id }
        for (userId, state) in userTopicLists where state.ids.contains(id) {
            userTopicLists[userId]?.ids.removeAll { $0 == id }
        }
        pendingTopicViews.removeAll { $0 == id }
        removeOpinionsLocally(Set(opinionsById.values.filter { $0.topicId == id }.map(\.id)))
        if openRequest?.topicId == id { openRequest = nil }
    }
}
