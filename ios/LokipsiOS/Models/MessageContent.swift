import Foundation

/// What a message is (C1). The server has no `type` field yet — see
/// `docs/messages-api.md` — so `Message.kind` falls back to reading the shape
/// of what arrived. Everything here is additive and optional.
enum MessageKind: Decodable, Equatable, Hashable, Sendable {
    case text, image, video, voice, file, poll, gif
    /// The card the server posts into a 1:1 chat when someone mentions the
    /// viewer in a drop (`Lokips_Mentions_Previews_Ring_iOS.md` C2).
    case dropMention
    /// A type a build this old doesn't know. Renders as the A12 line with
    /// `fallbackText` under it, and never fails the decode.
    case unknown(String)

    init(from decoder: Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = MessageKind(raw: raw)
    }

    init(raw: String) {
        switch raw {
        case "text": self = .text
        case "image": self = .image
        case "video": self = .video
        case "voice": self = .voice
        case "file": self = .file
        case "poll": self = .poll
        case "gif": self = .gif
        case "drop_mention": self = .dropMention
        default: self = .unknown(raw)
        }
    }

    var wireValue: String {
        switch self {
        case .text: return "text"
        case .image: return "image"
        case .video: return "video"
        case .voice: return "voice"
        case .file: return "file"
        case .poll: return "poll"
        case .gif: return "gif"
        case .dropMention: return "drop_mention"
        case .unknown(let raw): return raw
        }
    }

    /// Anything this build can actually draw a bubble for.
    var isKnown: Bool {
        if case .unknown = self { return false }
        return true
    }
}

extension MessageKind: Encodable {
    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        try c.encode(wireValue)
    }
}

// MARK: - Voice

/// The `voice` block of C2.
struct VoiceInfo: Codable, Hashable, Sendable {
    var mediaId: String = ""
    /// `processing` until the server has the m4a, then `ready`.
    var status: String = "ready"
    var url: String?
    var durationSec: Double = 0
    /// `VOICE_WAVEFORM_BARS` values from 0 to 100, made on the device while
    /// recording, so the bubble draws before anything is downloaded.
    var waveform: [Int] = []

    var isReady: Bool { status == "ready" }
    var fileURL: URL? { url.flatMap(URL.init(string:)) }

    enum CodingKeys: String, CodingKey { case mediaId, status, url, durationSec, waveform }

    init(mediaId: String = "", status: String = "ready", url: String? = nil,
         durationSec: Double = 0, waveform: [Int] = []) {
        self.mediaId = mediaId
        self.status = status
        self.url = url
        self.durationSec = durationSec
        self.waveform = waveform
    }

    /// Lenient: a voice message missing a field it can do without still plays.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        mediaId = (try? c.decodeIfPresent(String.self, forKey: .mediaId)) ?? ""
        status = (try? c.decodeIfPresent(String.self, forKey: .status)) ?? "ready"
        url = try? c.decodeIfPresent(String.self, forKey: .url)
        durationSec = (try? c.decodeIfPresent(Double.self, forKey: .durationSec)) ?? 0
        waveform = (try? c.decodeIfPresent([Int].self, forKey: .waveform)).flatMap { $0 } ?? []
    }

    /// "0:07" — the bubble's duration and the A11 preview.
    static func durationLabel(_ seconds: Double) -> String {
        let total = max(0, Int(seconds.rounded()))
        return String(format: "%d:%02d", total / 60, total % 60)
    }

    var durationLabel: String { Self.durationLabel(durationSec) }
}

// MARK: - File

/// The `file` block of C2. There is deliberately no URL here: the app asks for
/// one with C5 when the file is tapped, and only once the scan is clean.
struct FileInfo: Codable, Hashable, Sendable {
    enum ScanStatus: String, Codable, Sendable {
        case pending, clean, removed
        /// A status this build doesn't know is treated as still being checked,
        /// never as clean.
        init(raw: String?) { self = ScanStatus(rawValue: raw ?? "") ?? .pending }
    }

    var mediaId: String = ""
    var name: String = ""
    var ext: String = ""
    var mimeType: String?
    var sizeBytes: Int = 0
    var scanStatus: ScanStatus = .pending

    enum CodingKeys: String, CodingKey { case mediaId, name, ext, mimeType, sizeBytes, scanStatus }

    init(mediaId: String = "", name: String = "", ext: String = "", mimeType: String? = nil,
         sizeBytes: Int = 0, scanStatus: ScanStatus = .pending) {
        self.mediaId = mediaId
        self.name = name
        self.ext = ext.lowercased()
        self.mimeType = mimeType
        self.sizeBytes = sizeBytes
        self.scanStatus = scanStatus
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        mediaId = (try? c.decodeIfPresent(String.self, forKey: .mediaId)) ?? ""
        name = (try? c.decodeIfPresent(String.self, forKey: .name)) ?? ""
        let rawExt = (try? c.decodeIfPresent(String.self, forKey: .ext)) ?? ""
        ext = (rawExt.isEmpty ? (name as NSString).pathExtension : rawExt).lowercased()
        mimeType = try? c.decodeIfPresent(String.self, forKey: .mimeType)
        sizeBytes = (try? c.decodeIfPresent(Int.self, forKey: .sizeBytes)) ?? 0
        scanStatus = ScanStatus(raw: try? c.decodeIfPresent(String.self, forKey: .scanStatus))
    }

    /// "2.4 MB · PDF"
    var sizeAndType: String {
        let f = ByteCountFormatter()
        f.allowedUnits = [.useKB, .useMB, .useGB]
        f.countStyle = .file
        let size = f.string(fromByteCount: Int64(sizeBytes))
        return ext.isEmpty ? size : "\(size) · \(ext.uppercased())"
    }

    /// "Physics notes…unit 3.pdf" — long names are cut in the middle, never at
    /// the end, so the extension stays readable.
    static func middleTruncated(_ name: String, limit: Int = 28) -> String {
        guard name.count > limit else { return name }
        let keepTail = 10
        let keepHead = max(limit - keepTail - 1, 4)
        return name.prefix(keepHead) + "…" + name.suffix(keepTail)
    }

    var displayName: String { Self.middleTruncated(name) }
}

// MARK: - Poll

/// The `poll` block of C2.
struct PollInfo: Codable, Hashable, Sendable, Identifiable {
    var id: String = ""
    var question: String = ""
    var multiple: Bool = false
    var closed: Bool = false
    /// People who voted, not votes: an option's bar is its share of this.
    var totalVoters: Int = 0
    var options: [Option] = []

    struct Option: Codable, Hashable, Sendable, Identifiable {
        var id: String = ""
        var text: String = ""
        var votes: Int = 0
        /// Whether the signed-in user chose this one.
        var mine: Bool = false
        /// At most 3, the most recent voters. The full list comes from C7.
        var voters: [Voter] = []

        enum CodingKeys: String, CodingKey { case id, text, votes, mine, voters }

        init(id: String = "", text: String = "", votes: Int = 0, mine: Bool = false, voters: [Voter] = []) {
            self.id = id
            self.text = text
            self.votes = votes
            self.mine = mine
            self.voters = voters
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            id = try c.decode(String.self, forKey: .id)
            text = (try? c.decodeIfPresent(String.self, forKey: .text)) ?? ""
            votes = (try? c.decodeIfPresent(Int.self, forKey: .votes)) ?? 0
            mine = (try? c.decodeIfPresent(Bool.self, forKey: .mine)) ?? false
            voters = (try? c.decodeIfPresent([Voter].self, forKey: .voters)).flatMap { $0 } ?? []
        }
    }

    struct Voter: Codable, Hashable, Sendable, Identifiable {
        var id: String = ""
        var name: String = ""
        var handle: String = ""
        var avatarUrl: String?

        enum CodingKeys: String, CodingKey { case id, name, handle, avatarUrl }

        init(id: String = "", name: String = "", handle: String = "", avatarUrl: String? = nil) {
            self.id = id
            self.name = name
            self.handle = handle
            self.avatarUrl = avatarUrl
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            id = try c.decode(String.self, forKey: .id)
            name = (try? c.decodeIfPresent(String.self, forKey: .name)) ?? ""
            handle = (try? c.decodeIfPresent(String.self, forKey: .handle)) ?? ""
            avatarUrl = try? c.decodeIfPresent(String.self, forKey: .avatarUrl)
        }
    }

    enum CodingKeys: String, CodingKey { case id, question, multiple, closed, totalVoters, options }

    init(id: String = "", question: String = "", multiple: Bool = false, closed: Bool = false,
         totalVoters: Int = 0, options: [Option] = []) {
        self.id = id
        self.question = question
        self.multiple = multiple
        self.closed = closed
        self.totalVoters = totalVoters
        self.options = options
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        question = (try? c.decodeIfPresent(String.self, forKey: .question)) ?? ""
        multiple = (try? c.decodeIfPresent(Bool.self, forKey: .multiple)) ?? false
        closed = (try? c.decodeIfPresent(Bool.self, forKey: .closed)) ?? false
        totalVoters = (try? c.decodeIfPresent(Int.self, forKey: .totalVoters)) ?? 0
        options = (try? c.decodeIfPresent([Option].self, forKey: .options)).flatMap { $0 } ?? []
    }

    var selectionHint: String { multiple ? MessagesCopy.selectOneOrMore : MessagesCopy.selectOne }

    var votesLabel: String { totalVoters == 0 ? MessagesCopy.noVotesYet : MessagesCopy.votes(totalVoters) }

    /// An option's share of the people who voted. With multiple answers the
    /// shares can add up to more than 100% — that is expected.
    func share(of option: Option) -> Double {
        guard totalVoters > 0 else { return 0 }
        return min(1, Double(option.votes) / Double(totalVoters))
    }

    var myOptionIds: [String] { options.filter(\.mine).map(\.id) }

    /// What a tap on `optionId` should send: a single-answer poll moves the
    /// vote, a multiple-answer poll adds or removes one, and tapping your own
    /// single choice again clears it.
    func optionIdsAfterTapping(_ optionId: String) -> [String] {
        let mine = Set(myOptionIds)
        if mine.contains(optionId) {
            return myOptionIds.filter { $0 != optionId }
        }
        return multiple ? myOptionIds + [optionId] : [optionId]
    }

    /// The same change applied locally, so the card moves under the finger and
    /// the server's answer only settles it (A9).
    func applyingLocalVote(optionIds: [String]) -> PollInfo {
        var copy = self
        let chosen = Set(optionIds)
        let votedBefore = !myOptionIds.isEmpty
        let votesNow = !chosen.isEmpty
        copy.options = options.map { option in
            var o = option
            let wasMine = option.mine
            o.mine = chosen.contains(option.id)
            if o.mine && !wasMine { o.votes += 1 }
            if !o.mine && wasMine { o.votes = max(0, o.votes - 1) }
            return o
        }
        if votesNow && !votedBefore { copy.totalVoters += 1 }
        if !votesNow && votedBefore { copy.totalVoters = max(0, copy.totalVoters - 1) }
        return copy
    }
}


// MARK: - Drop mentions

/// The `dropMention` block of a `drop_mention` message (C2).
///
/// `available` and `canReshare` are computed by the server for whoever is
/// reading, never stored: a drop that expired is no longer available, and
/// only the mentioned person can reshare one, while its author's account is
/// public and neither has blocked the other.
struct DropMentionInfo: Codable, Hashable, Sendable {
    var dropId: String = ""
    var authorId: String = ""
    var authorHandle: String = ""
    var mentionedUserId: String = ""
    var mentionedHandle: String = ""
    var eventId: String?
    var eventName: String?
    /// `photo` or `video`.
    var kind: String = "photo"
    var thumbnailUrl: String?
    var available: Bool = true
    var canReshare: Bool = false

    var thumbnailURL: URL? { thumbnailUrl.flatMap(URL.init(string:)) }

    enum CodingKeys: String, CodingKey {
        case dropId, authorId, authorHandle, mentionedUserId, mentionedHandle
        case eventId, eventName, kind, thumbnailUrl, available, canReshare
    }

    init(dropId: String = "", authorId: String = "", authorHandle: String = "",
         mentionedUserId: String = "", mentionedHandle: String = "",
         eventId: String? = nil, eventName: String? = nil, kind: String = "photo",
         thumbnailUrl: String? = nil, available: Bool = true, canReshare: Bool = false) {
        self.dropId = dropId
        self.authorId = authorId
        self.authorHandle = authorHandle
        self.mentionedUserId = mentionedUserId
        self.mentionedHandle = mentionedHandle
        self.eventId = eventId
        self.eventName = eventName
        self.kind = kind
        self.thumbnailUrl = thumbnailUrl
        self.available = available
        self.canReshare = canReshare
    }

    /// Lenient, like every other message block: a card missing a field it can
    /// do without still draws.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        dropId = (try? c.decodeIfPresent(String.self, forKey: .dropId)) ?? ""
        authorId = (try? c.decodeIfPresent(String.self, forKey: .authorId)) ?? ""
        authorHandle = (try? c.decodeIfPresent(String.self, forKey: .authorHandle)) ?? ""
        mentionedUserId = (try? c.decodeIfPresent(String.self, forKey: .mentionedUserId)) ?? ""
        mentionedHandle = (try? c.decodeIfPresent(String.self, forKey: .mentionedHandle)) ?? ""
        eventId = try? c.decodeIfPresent(String.self, forKey: .eventId)
        eventName = try? c.decodeIfPresent(String.self, forKey: .eventName)
        kind = (try? c.decodeIfPresent(String.self, forKey: .kind)) ?? "photo"
        thumbnailUrl = try? c.decodeIfPresent(String.self, forKey: .thumbnailUrl)
        available = (try? c.decodeIfPresent(Bool.self, forKey: .available)) ?? true
        canReshare = (try? c.decodeIfPresent(Bool.self, forKey: .canReshare)) ?? false
    }
}

// MARK: - Reactions

/// One emoji's tally on a message, computed for whoever is reading (C2).
struct MessageReaction: Codable, Hashable, Sendable, Identifiable {
    var emoji: String
    var count: Int
    /// Whether the signed-in user is one of them.
    var mine: Bool

    var id: String { emoji }

    enum CodingKeys: String, CodingKey { case emoji, count, mine }

    init(emoji: String, count: Int, mine: Bool) {
        self.emoji = emoji
        self.count = count
        self.mine = mine
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        emoji = try c.decode(String.self, forKey: .emoji)
        count = (try? c.decodeIfPresent(Int.self, forKey: .count)).flatMap { $0 } ?? 0
        mine = (try? c.decodeIfPresent(Bool.self, forKey: .mine)).flatMap { $0 } ?? false
    }
}

/// The five quick reactions (A4) — WhatsApp's first five, in its order. One
/// constant, so the set changes in one place.
enum QuickReactions {
    /// The heart is spelled out, so it renders as the red emoji rather than
    /// the black text heart `U+2764` draws on its own.
    static let all: [(emoji: String, name: String)] = [
        ("\u{1F44D}", "thumbs up"),
        ("\u{2764}\u{FE0F}", "red heart"),
        ("\u{1F602}", "face with tears of joy"),
        ("\u{1F62E}", "face with open mouth"),
        ("\u{1F622}", "crying face"),
    ]

    /// Emojis differ only by a variation selector surprisingly often —
    /// "❤" and "❤️" are the same reaction, and the server stores one form.
    static func sameEmoji(_ a: String, _ b: String) -> Bool {
        canonical(a) == canonical(b)
    }

    static func canonical(_ emoji: String) -> String {
        emoji.replacingOccurrences(of: "\u{FE0F}", with: "")
    }

    static func name(for emoji: String) -> String {
        all.first { sameEmoji($0.emoji, emoji) }?.name ?? "reaction"
    }

    /// 1 to 5 for the tracking property, nil for anything not in the set.
    static func slot(of emoji: String) -> Int? {
        all.firstIndex { sameEmoji($0.emoji, emoji) }.map { $0 + 1 }
    }
}

extension Array where Element == MessageReaction {
    /// The viewer's own reaction, if they have one.
    var mine: MessageReaction? { first { $0.mine } }

    /// What this list becomes when the viewer taps `emoji` (A4): a new
    /// reaction, a replacement, or — tapping their current one — none.
    ///
    /// Other people's counts are never touched, only the viewer's own
    /// contribution to each tally.
    func togglingMine(_ emoji: String) -> [MessageReaction] {
        var out = self
        let existing = out.firstIndex { $0.mine }

        if let existing, QuickReactions.sameEmoji(out[existing].emoji, emoji) {
            out[existing].count -= 1
            out[existing].mine = false
            return out.filter { $0.count > 0 }
        }
        if let existing {
            out[existing].count -= 1
            out[existing].mine = false
        }
        if let index = out.firstIndex(where: { QuickReactions.sameEmoji($0.emoji, emoji) }) {
            out[index].count += 1
            out[index].mine = true
        } else {
            out.append(MessageReaction(emoji: emoji, count: 1, mine: true))
        }
        return out.filter { $0.count > 0 }
    }

    /// Highest count first, and the order they arrived in for ties — the
    /// same order the server sends (C2), kept for a local change too.
    var pillOrder: [MessageReaction] {
        enumerated().sorted {
            $0.element.count != $1.element.count
                ? $0.element.count > $1.element.count
                : $0.offset < $1.offset
        }.map(\.element)
    }

    var totalCount: Int { reduce(0) { $0 + $1.count } }
}
