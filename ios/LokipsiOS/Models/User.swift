import Foundation

struct User: Codable, Identifiable, Hashable, Sendable {
    let id: String
    var name: String
    var username: String
    var email: String = ""
    var bio: String = ""

    var avatar: String?
    var banner: String?

    var type: UserType = .individual
    var isVerified: Bool = false
    var verifiedAt: Int64?
    var isOnboarded: Bool = false
    var allowMessages: Bool = false

    var emailVerified: Bool = false
    var emailVerifiedAt: Int64?
    var phone: String?
    var phoneVerified: Bool = false

    var joinedDate: String = ""
    var createdAt: Int64 = 0

    var tagline: String?
    var industry: String?
    var companySize: String?
    var country: String?
    var city: String?
    var address: String?
    var description: String?
    var currentRole: String?
    var professionalCompany: String?
    var companyLink: String?
    var website: String?
    var location: String?

    var status: String = "active"
    var deactivatedAt: Int64?
    var deletionScheduledAt: Int64?
    var isUnavailable: Bool = false


    var pinnedPostId: String?
    var birthday: String?
    var skills: [String] = []
    var isPrivate: Bool?

    var whoCanMessage: String?

    var hasBlockedYou: Bool = false
    var blockedByMe: Bool = false
    var isLocked: Bool = false

    var subscriptionTier: SubscriptionTier = .free
    var subscriptionStartedAt: Int64?

    var followers: Int = 0
    var following: Int = 0

    /// Total posts by this user INCLUDING their reposts, for the count beside
    /// the back button on the profile screen.
    ///
    /// Optional because the API does not send it yet: `GET /users/:username`
    /// returns follower/following counts but nothing for posts, and neither
    /// posts endpoint reports a total (both return only `posts` +
    /// `nextCursor`). Counting the loaded page instead would show "20" for an
    /// account with hundreds, so the label stays hidden until the server
    /// supplies a real total rather than displaying a wrong one.
    var postsCount: Int?
    var interests: [String] = []
    var followingList: [String] = []

    var suggestionReason: String?

    /// Sent only for an automated account while its badge is switched on.
    /// Views read `botBadgeLabel` rather than these.
    var isBot: Bool = false
    var botLabel: String?

    enum CodingKeys: String, CodingKey {
        case id, name, username, email, bio, avatar, banner
        case type, isVerified, verifiedAt, isOnboarded, allowMessages
        case emailVerified, emailVerifiedAt, phone, phoneVerified
        case joinedDate, createdAt
        case tagline, industry, companySize, country, city, address, description
        case currentRole, professionalCompany, companyLink, website, location
        case pinnedPostId, birthday, skills, isPrivate, whoCanMessage
        case hasBlockedYou, blockedByMe, isLocked
        case status, deactivatedAt, deletionScheduledAt, isUnavailable
        case subscriptionTier, subscriptionStartedAt
        case followers, following, interests, followingList, postsCount
        case suggestionReason
        case isBot, botLabel
    }
}

extension User {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = try c.decode(String.self, forKey: .name)
        username = try c.decode(String.self, forKey: .username)
        email = try c.decodeIfPresent(String.self, forKey: .email) ?? ""
        bio = try c.decodeIfPresent(String.self, forKey: .bio) ?? ""
        avatar = try c.decodeIfPresent(String.self, forKey: .avatar)
        banner = try c.decodeIfPresent(String.self, forKey: .banner)
        type = try c.decodeIfPresent(UserType.self, forKey: .type) ?? .individual
        isVerified = try c.decodeIfPresent(Bool.self, forKey: .isVerified) ?? false
        verifiedAt = try c.decodeIfPresent(Int64.self, forKey: .verifiedAt)
        isOnboarded = try c.decodeIfPresent(Bool.self, forKey: .isOnboarded) ?? false
        allowMessages = try c.decodeIfPresent(Bool.self, forKey: .allowMessages) ?? false
        emailVerified = try c.decodeIfPresent(Bool.self, forKey: .emailVerified) ?? false
        emailVerifiedAt = try c.decodeIfPresent(Int64.self, forKey: .emailVerifiedAt)
        phone = try c.decodeIfPresent(String.self, forKey: .phone)
        phoneVerified = try c.decodeIfPresent(Bool.self, forKey: .phoneVerified) ?? false
        joinedDate = try c.decodeIfPresent(String.self, forKey: .joinedDate) ?? ""
        createdAt = try c.decodeIfPresent(Int64.self, forKey: .createdAt) ?? 0
        tagline = try c.decodeIfPresent(String.self, forKey: .tagline)
        industry = try c.decodeIfPresent(String.self, forKey: .industry)
        companySize = try c.decodeIfPresent(String.self, forKey: .companySize)
        country = try c.decodeIfPresent(String.self, forKey: .country)
        city = try c.decodeIfPresent(String.self, forKey: .city)
        address = try c.decodeIfPresent(String.self, forKey: .address)
        description = try c.decodeIfPresent(String.self, forKey: .description)
        currentRole = try c.decodeIfPresent(String.self, forKey: .currentRole)
        professionalCompany = try c.decodeIfPresent(String.self, forKey: .professionalCompany)
        companyLink = try c.decodeIfPresent(String.self, forKey: .companyLink)
        website = try c.decodeIfPresent(String.self, forKey: .website)
        location = try c.decodeIfPresent(String.self, forKey: .location)
        pinnedPostId = try c.decodeIfPresent(String.self, forKey: .pinnedPostId)
        birthday = try c.decodeIfPresent(String.self, forKey: .birthday)
        skills = try c.decodeIfPresent([String].self, forKey: .skills) ?? []
        isPrivate = try c.decodeIfPresent(Bool.self, forKey: .isPrivate)
        whoCanMessage = try c.decodeIfPresent(String.self, forKey: .whoCanMessage)
        hasBlockedYou = try c.decodeIfPresent(Bool.self, forKey: .hasBlockedYou) ?? false
        blockedByMe = try c.decodeIfPresent(Bool.self, forKey: .blockedByMe) ?? false
        isLocked = try c.decodeIfPresent(Bool.self, forKey: .isLocked) ?? false
        status = try c.decodeIfPresent(String.self, forKey: .status) ?? "active"
        deactivatedAt = try c.decodeIfPresent(Int64.self, forKey: .deactivatedAt)
        deletionScheduledAt = try c.decodeIfPresent(Int64.self, forKey: .deletionScheduledAt)
        isUnavailable = try c.decodeIfPresent(Bool.self, forKey: .isUnavailable) ?? false
        subscriptionTier = try c.decodeIfPresent(SubscriptionTier.self, forKey: .subscriptionTier) ?? .free
        subscriptionStartedAt = try c.decodeIfPresent(Int64.self, forKey: .subscriptionStartedAt)
        followers = try c.decodeIfPresent(Int.self, forKey: .followers) ?? 0
        postsCount = try c.decodeIfPresent(Int.self, forKey: .postsCount)
        following = try c.decodeIfPresent(Int.self, forKey: .following) ?? 0
        interests = try c.decodeIfPresent([String].self, forKey: .interests) ?? []
        followingList = try c.decodeIfPresent([String].self, forKey: .followingList) ?? []
        suggestionReason = try c.decodeIfPresent(String.self, forKey: .suggestionReason)
        isBot = try c.decodeIfPresent(Bool.self, forKey: .isBot) ?? false
        botLabel = try c.decodeIfPresent(String.self, forKey: .botLabel)
    }
}

extension User {
    var hoursSinceSignup: Double {
        let now = Date().timeIntervalSince1970 * 1000
        return (now - Double(createdAt)) / 1000 / 3600
    }

    var mustVerifyPhone: Bool {
        !phoneVerified && hoursSinceSignup >= 24
    }

    var botBadgeLabel: String? { BotBadgeText.label(isBot: isBot, label: botLabel) }
}

struct UserStub: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let name: String
    let username: String
    var avatar: String?
    var subscriptionTier: SubscriptionTier?
    var lastDeliveredAt: Int64?
    // Optional: synthesized Decodable would throw on a missing non-optional
    // key, and the server omits both whenever the account isn't a badged bot.
    var isBot: Bool?
    var botLabel: String?

    var botBadgeLabel: String? { BotBadgeText.label(isBot: isBot, label: botLabel) }
}

struct UserProfileEnvelope: Decodable {
    let user: User
    var hasBlockedYou: Bool = false
    var isLocked: Bool = false

    enum CodingKeys: String, CodingKey {
        case user, hasBlockedYou, isLocked
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        user = try c.decode(User.self, forKey: .user)
        hasBlockedYou = try c.decodeIfPresent(Bool.self, forKey: .hasBlockedYou) ?? false
        isLocked = try c.decodeIfPresent(Bool.self, forKey: .isLocked) ?? false
    }
}
