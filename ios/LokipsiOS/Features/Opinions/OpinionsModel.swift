import Foundation
import Observation

public enum VoteDir: String, Codable {
    case up, down
}

// Lokips app copy of the LokipsOpinions package ("ios_opinions file/"), kept
// line for line. The only changes: Topic and Opinion are Sendable, and
// OpinionsStore.init isn't public (see there); both are needed to build here.

// Sendable because SampleOpinions keeps them in static lets, which the app's
// strict concurrency checking otherwise warns about.
public struct Topic: Identifiable, Equatable, Sendable {
    public var id: String
    public var slug: String
    public var name: String
    public var description: String
    public var opinionCount: Int
    public var views: Int
    public var featured: Bool
    public var createdAt: Date
    public var logoData: Data?
    public var creatorHandle: String
}

public struct Opinion: Identifiable, Equatable, Sendable {
    public var id: String
    public var topicId: String
    public var authorId: String
    public var text: String
    public var upvotes: Int
    public var downvotes: Int
    public var views: Int
    public var createdAt: Date
    public var avatarSeed: String
}

public struct Viewer {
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
}

@Observable
public final class OpinionsStore {
    public static let myID = "opnion7X9K2M"
    public static let myHandle = "bapu"
    public static let site = "https://www.lokips.com"

    public var topics: [Topic]
    public var opinions: [Opinion]
    public var viewer = Viewer(opinionId: myID, handle: myHandle)
    public var votes: [String: VoteDir] = [:]
    public var savedOpinions: Set<String> = []
    public var savedTopics: Set<String> = []
    public var toast: String?
    /// Lokips: a thread the Saved page asked to open (OpinionsRootView takes it).
    var openRequest: OpenRequest?

    struct OpenRequest: Equatable {
        let topicId: String
        let opinionId: String?
    }

    private let cooldown: TimeInterval = 60 * 60
    private let defaults = UserDefaults.standard
    private let seenKey = "lokips.opinion.viewCooldown"

    // Not public: its defaults are the internal SampleOpinions, which a public
    // initializer can't use as default arguments (the package didn't compile).
    init(topics: [Topic] = SampleOpinions.topics, opinions: [Opinion] = SampleOpinions.opinions) {
        self.topics = topics
        self.opinions = opinions
    }

    public var featuredTopics: [Topic] {
        topics.filter(\.featured).sorted { $0.createdAt > $1.createdAt }
    }

    public func topic(id: String) -> Topic? { topics.first { $0.id == id } }

    public func rankedOpinions(topicId: String) -> [Opinion] {
        opinions
            .filter { $0.topicId == topicId }
            .sorted { a, b in
                let av = votes[a.id]
                let bv = votes[b.id]
                let ascore = a.upvotes + (av == .up ? 1 : 0) - (a.downvotes + (av == .down ? 1 : 0))
                let bscore = b.upvotes + (bv == .up ? 1 : 0) - (b.downvotes + (bv == .down ? 1 : 0))
                if ascore != bscore { return ascore > bscore }
                return a.createdAt > b.createdAt
            }
    }

    public var mine: [Opinion] {
        opinions.filter { $0.authorId == viewer.opinionId }.sorted { $0.createdAt > $1.createdAt }
    }

    public func toggleVote(_ id: String, _ dir: VoteDir) {
        if votes[id] == dir { votes[id] = nil } else { votes[id] = dir }
    }

    public func toggleSaveOpinion(_ id: String) {
        if savedOpinions.contains(id) { savedOpinions.remove(id) } else { savedOpinions.insert(id) }
    }

    public func toggleSaveTopic(_ id: String) {
        if savedTopics.contains(id) { savedTopics.remove(id) } else { savedTopics.insert(id) }
    }

    public func recordTopicView(_ id: String) { bump(key: "t:\(id)") { topic in
        guard topic.id == id else { return topic }
        var next = topic
        next.views += 1
        return next
    }}

    public func recordOpinionView(_ id: String) {
        let stamp = "o:\(id)"
        guard !cooling(stamp) else { return }
        mark(stamp)
        opinions = opinions.map { item in
            guard item.id == id else { return item }
            var next = item
            next.views += 1
            return next
        }
    }

    public func createTopic(slug raw: String, description: String, logo: Data?) -> String? {
        let slug = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        let desc = description.trimmingCharacters(in: .whitespacesAndNewlines)
        guard slug.range(of: "^[A-Za-z0-9]{1,50}$", options: .regularExpression) != nil else { return nil }
        guard !desc.isEmpty, description.count <= 200 else { return nil }
        guard !topics.contains(where: { $0.slug.lowercased() == slug.lowercased() }) else { return nil }
        let topic = Topic(
            id: "topic-\(slug.lowercased())",
            slug: slug,
            name: "L.\(slug)",
            description: desc,
            opinionCount: 0,
            views: 0,
            featured: true,
            createdAt: .now,
            logoData: logo,
            creatorHandle: viewer.handle
        )
        topics.insert(topic, at: 0)
        toast = "Topic created"
        return topic.id
    }

    public func postOpinion(topicId: String, text: String) -> String? {
        let body = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !body.isEmpty, text.count <= 5000 else { return nil }
        guard let index = topics.firstIndex(where: { $0.id == topicId }) else { return nil }
        let id = "op-\(Int(Date().timeIntervalSince1970))"
        opinions.insert(
            Opinion(
                id: id,
                topicId: topicId,
                authorId: viewer.opinionId,
                text: body,
                upvotes: 0,
                downvotes: 0,
                views: 0,
                createdAt: .now,
                avatarSeed: id
            ),
            at: 0
        )
        topics[index].opinionCount += 1
        toast = "Opinion posted"
        return id
    }

    public func shareURL(topic: Topic, opinionId: String? = nil) -> URL {
        var path = "/opinions/\(topic.slug)"
        if let opinionId { path += "/\(opinionId)" }
        return URL(string: Self.site + path.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed)!)!
    }

    private func bump(key: String, change: (Topic) -> Topic) {
        guard !cooling(key) else { return }
        mark(key)
        let id = String(key.dropFirst(2))
        topics = topics.map { $0.id == id ? change($0) : $0 }
    }

    private func cooling(_ key: String) -> Bool {
        let map = defaults.dictionary(forKey: seenKey) as? [String: Double] ?? [:]
        guard let at = map[key] else { return false }
        return Date().timeIntervalSince1970 - at < cooldown
    }

    private func mark(_ key: String) {
        var map = defaults.dictionary(forKey: seenKey) as? [String: Double] ?? [:]
        map[key] = Date().timeIntervalSince1970
        defaults.set(map, forKey: seenKey)
    }
}

enum SampleOpinions {
    private static let ago = Date(timeIntervalSince1970: 1_759_228_020)
    private static func hours(_ n: Int) -> Date { ago.addingTimeInterval(TimeInterval(-n * 3600)) }
    private static func days(_ n: Int) -> Date { ago.addingTimeInterval(TimeInterval(-n * 86400)) }

    static let topics: [Topic] = [
        Topic(id: "delhi", slug: "delhiprotest2026", name: "L.Delhiprotest2026", description: "Farmer protests near Jantar Mantar this week. What do you think about how the government is handling it? Share your take.", opinionCount: 247, views: 18420, featured: true, createdAt: days(3), creatorHandle: "meera"),
        Topic(id: "genz", slug: "genzvoice", name: "L.GenZvoice", description: "What do people over 30 not understand about our generation? Speak freely, no judgment.", opinionCount: 1203, views: 90210, featured: true, createdAt: days(14), creatorHandle: "arjun"),
        Topic(id: "diwali", slug: "diwali2026", name: "L.Diwali2026", description: "Diwali plans, family drama, sweet recipes, or fireworks debate — whatever's on your mind this festival season.", opinionCount: 89, views: 6400, featured: true, createdAt: days(5), creatorHandle: "diya"),
        Topic(id: "wfh", slug: "workfromhome", name: "L.WorkFromHome", description: "Is WFH still a thing in your company? Are they forcing you back? How's the fight going?", opinionCount: 512, views: 22150, featured: true, createdAt: days(7), creatorHandle: "kabir"),
        Topic(id: "cricket", slug: "cricketvsfootball", name: "L.CricketvsFootball", description: "Cricket or football — which one actually owns the weekend, and why is this argument never finished?", opinionCount: 156, views: 11880, featured: false, createdAt: days(4), creatorHandle: "rohan"),
    ]

    static let opinions: [Opinion] = [
        op("d-media", "delhi", "opnion4K2X9P", "The way this is being covered makes the protest look like a traffic problem. It is about prices and broken promises.", 210, 8, 4820, hours(2)),
        op("d-middle", "delhi", "opnionM3Q8L1", "I walked past yesterday. Most people were sitting quietly. The loud part is only what reaches the cameras.", 140, 6, 3104, hours(5)),
        op("d-mine", "delhi", OpinionsStore.myID, "If the government wants this to end, it has to answer the price question in public, not in a closed meeting.", 70, 5, 980, hours(11)),
        op("g-rent", "genz", "opnionG4M8Q1", "You tell us to move out and be independent, then act shocked that rent is the whole salary.", 640, 20, 24080, hours(3)),
        op("g-mine", "genz", OpinionsStore.myID, "We are not lazy. We are refusing to call unpaid overtime a personality.", 300, 12, 12110, hours(9)),
        op("w-katli", "diwali", "opnionK9J2V6", "Mom's kaju katli recipe just hits different. No shop can match it.", 145, 3, 5102, hours(1)),
        op("w-mine", "diwali", OpinionsStore.myID, "The best part of Diwali is the four days before when nobody expects productivity.", 89, 4, 2210, hours(7)),
        op("f-pass", "wfh", OpinionsStore.myID, "My company just quietly stopped renewing coworking passes. Nobody said 'come back' but the pressure is real.", 234, 11, 7340, hours(2)),
        op("c-mine", "cricket", OpinionsStore.myID, "Football has the better ninety minutes. Cricket has the better whole day. I am not choosing.", 88, 7, 3220, hours(6)),
        op("c-sunday", "cricket", "opnionB8V3Q7", "A Sunday without a cricket broadcast still feels like the wifi is down.", 19, 2, 540, days(2)),
    ]

    private static func op(_ id: String, _ topic: String, _ author: String, _ text: String, _ up: Int, _ down: Int, _ views: Int, _ at: Date) -> Opinion {
        Opinion(id: id, topicId: topic, authorId: author, text: text, upvotes: up, downvotes: down, views: views, createdAt: at, avatarSeed: id)
    }
}
