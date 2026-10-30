import Foundation

/// One row in the Send video / Send post "Search people" list.
///
/// Spec: "Lokips — Send video & inbox share (v2)", §4. The backend has already
/// applied the eligibility rules (block, `allow_messages`, `is_private`,
/// `who_can_message`) and ordered followers first, so the client renders this
/// list as given — it must not re-filter or re-sort, or it will disagree with
/// the send API about who can be messaged.
struct ShareRecipient: Identifiable, Decodable, Equatable {
    let id: String
    let name: String
    let username: String
    let avatar: String?
    /// Additive (C1): `false` from a server that doesn't send it.
    var isVerified: Bool = false
    /// Additive (C1): the row shows the plan badge after the seal. `.free`
    /// from a server that doesn't send it.
    var plan: SubscriptionTier = .free
    /// True when this person follows the sender. §4 puts those first; the flag
    /// rides along so the list can show a "Followers" grouping without a
    /// second request.
    var followsMe: Bool = false
    /// Present only for a bot while the badge setting is on — the backend omits
    /// these entirely rather than sending false/null, so both stay optional.
    let isBot: Bool?
    let botLabel: String?
    /// Private accounts v2 (C2): whether this viewer may start a chat with
    /// them, and why not. nil from a server without `private_account_v2`,
    /// which leaves the row as it is (`MessageablePerson`).
    var isPrivate: Bool?
    var viewerCanMessage: Bool?
    var messageBlockReason: String?

    var avatarURL: URL? { avatar.flatMap(URL.init(string:)) }

    enum CodingKeys: String, CodingKey {
        case id, name, username, avatar, isVerified, plan, followsMe, isBot, botLabel
        case isPrivate, viewerCanMessage, messageBlockReason
    }

    /// Decoded by hand, because **a default value on a property does not
    /// make the synthesised decoder treat the key as optional** — Swift
    /// ignores defaults in `init(from:)`. `plan` and `isVerified` were
    /// added for the badges work with defaults and a comment promising
    /// `.free` "from a server that doesn't send it", and that promise was
    /// simply not true: against today's backend, which sends neither, every
    /// recipient failed to decode and the New message list came back empty.
    ///
    /// Only `id` is required. Everything else falls back, so one new field
    /// on the wire can never cost the whole list again (the additive rule
    /// in the root `CLAUDE.md`).
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        username = (try? c.decodeIfPresent(String.self, forKey: .username)).flatMap { $0 } ?? ""
        name = (try? c.decodeIfPresent(String.self, forKey: .name)).flatMap { $0 } ?? username
        avatar = (try? c.decodeIfPresent(String.self, forKey: .avatar)).flatMap { $0 }
        isVerified = (try? c.decodeIfPresent(Bool.self, forKey: .isVerified)).flatMap { $0 } ?? false
        plan = (try? c.decodeIfPresent(SubscriptionTier.self, forKey: .plan)).flatMap { $0 } ?? .free
        followsMe = (try? c.decodeIfPresent(Bool.self, forKey: .followsMe)).flatMap { $0 } ?? false
        isBot = (try? c.decodeIfPresent(Bool.self, forKey: .isBot)).flatMap { $0 }
        botLabel = (try? c.decodeIfPresent(String.self, forKey: .botLabel)).flatMap { $0 }
        isPrivate = (try? c.decodeIfPresent(Bool.self, forKey: .isPrivate)).flatMap { $0 }
        viewerCanMessage = (try? c.decodeIfPresent(Bool.self, forKey: .viewerCanMessage)).flatMap { $0 }
        messageBlockReason = (try? c.decodeIfPresent(String.self, forKey: .messageBlockReason)).flatMap { $0 }
    }

    init(id: String, name: String, username: String, avatar: String? = nil,
         isVerified: Bool = false, plan: SubscriptionTier = .free,
         followsMe: Bool = false, isBot: Bool? = nil, botLabel: String? = nil,
         isPrivate: Bool? = nil, viewerCanMessage: Bool? = nil, messageBlockReason: String? = nil) {
        self.id = id
        self.name = name
        self.username = username
        self.avatar = avatar
        self.isVerified = isVerified
        self.plan = plan
        self.followsMe = followsMe
        self.isBot = isBot
        self.botLabel = botLabel
        self.isPrivate = isPrivate
        self.viewerCanMessage = viewerCanMessage
        self.messageBlockReason = messageBlockReason
    }
}

/// `GET /share-recipients`. `nextCursor` is nil on the last page, which is how
/// the list knows to stop asking rather than firing one more request to find out.
struct ShareRecipientsEnvelope: Decodable {
    let recipients: [ShareRecipient]
    let nextCursor: String?
}
