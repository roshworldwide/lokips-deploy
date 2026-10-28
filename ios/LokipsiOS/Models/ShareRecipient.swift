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
    let isVerified: Bool
    /// Additive (C1): the row shows the plan badge after the seal. `.free`
    /// from a server that doesn't send it.
    var plan: SubscriptionTier = .free
    /// True when this person follows the sender. §4 puts those first; the flag
    /// rides along so the list can show a "Followers" grouping without a
    /// second request.
    let followsMe: Bool
    /// Present only for a bot while the badge setting is on — the backend omits
    /// these entirely rather than sending false/null, so both stay optional.
    let isBot: Bool?
    let botLabel: String?

    var avatarURL: URL? { avatar.flatMap(URL.init(string:)) }
}

/// `GET /share-recipients`. `nextCursor` is nil on the last page, which is how
/// the list knows to stop asking rather than firing one more request to find out.
struct ShareRecipientsEnvelope: Decodable {
    let recipients: [ShareRecipient]
    let nextCursor: String?
}
