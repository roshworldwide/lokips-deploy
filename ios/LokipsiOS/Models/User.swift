import Foundation

/// Mirrors the backend `publicUser(...)` serializer in
/// `backend/src/lib/serializers.ts`. Fields whose default on the backend is
/// "null" are Optional here.
///
/// Backend sends `joinedDate` as an ISO8601 string AND `createdAt` as a
/// Unix-ms number. We keep both — `joinedDate` for display, `createdAt` for
/// math (e.g., 24-hour grace window).
///
/// Decoding is TOLERANT: `GET /users/:username` returns a TRIMMED user
/// (id/username/name[/avatar] only) when that account has blocked the viewer
/// or is private and the viewer doesn't follow it. Every field beyond the
/// identity triple therefore decodes with a default so those responses don't
/// throw (mirrors the Android `User` defaults).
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

    var joinedDate: String = ""   // ISO8601
    var createdAt: Int64 = 0      // Unix ms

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

    /// Account lifecycle (client spec 2026-08-24). `status` drives the
    /// reactivation gate after login and the "account not available" state.
    var status: String = "active"
    var deactivatedAt: Int64?
    var deletionScheduledAt: Int64?
    /// True when the server collapsed this profile to the anonymous
    /// placeholder because the owner deactivated or scheduled deletion.
    var isUnavailable: Bool = false


    // migration 023 — pinned post + individual-profile fields.
    /// Post lifted to the top of this profile with the 📌 marker (one at a time).
    var pinnedPostId: String?
    var birthday: String?
    var skills: [String] = []
    var isPrivate: Bool?   // optional for backward-compatible decode of cached users

    /// Who may open a DM with this user: "everyone" | "following" | "followers".
    var whoCanMessage: String?

    /// migration 038 — Corporate View is published: professional content saved
    /// AND explicitly turned on. The ONLY thing the profile's Corporate View
    /// control may gate on; a saved role or a few skills is just a draft.
    var cvPublished: Bool = false

    /// True when THIS account has blocked the viewer (profile lookups only).
    var hasBlockedYou: Bool = false
    /// True when the VIEWER has blocked this account (profile lookups only).
    var blockedByMe: Bool = false
    /// True when this private account is hidden from the viewer (not a follower).
    var isLocked: Bool = false

    var subscriptionTier: SubscriptionTier = .free
    var subscriptionStartedAt: Int64?

    var followers: Int = 0
    var following: Int = 0
    var interests: [String] = []
    var followingList: [String] = []

    /// Only set by `GET /users/suggested`: why this account was recommended —
    /// `internal` (a Lokips account), `interest` (shared interests) or `random`
    /// (fallback fill). Lets the signup screen split the fixed Lokips accounts
    /// from the interest-based "Recommended accounts" below them.
    var suggestionReason: String?

    enum CodingKeys: String, CodingKey {
        case id, name, username, email, bio, avatar, banner
        case type, isVerified, verifiedAt, isOnboarded, allowMessages
        case emailVerified, emailVerifiedAt, phone, phoneVerified
        case joinedDate, createdAt
        case tagline, industry, companySize, country, city, address, description
        case currentRole, professionalCompany, companyLink, website, location
        case pinnedPostId, birthday, skills, isPrivate, whoCanMessage, cvPublished
        case hasBlockedYou, blockedByMe, isLocked
        case status, deactivatedAt, deletionScheduledAt, isUnavailable
        case subscriptionTier, subscriptionStartedAt
        case followers, following, interests, followingList
        case suggestionReason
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
        cvPublished = try c.decodeIfPresent(Bool.self, forKey: .cvPublished) ?? false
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
        following = try c.decodeIfPresent(Int.self, forKey: .following) ?? 0
        interests = try c.decodeIfPresent([String].self, forKey: .interests) ?? []
        followingList = try c.decodeIfPresent([String].self, forKey: .followingList) ?? []
        suggestionReason = try c.decodeIfPresent(String.self, forKey: .suggestionReason)
    }
}

extension User {
    /// Hours since signup (used by the phone-verify 24h grace gate).
    var hoursSinceSignup: Double {
        let now = Date().timeIntervalSince1970 * 1000
        return (now - Double(createdAt)) / 1000 / 3600
    }

    /// Whether the 24h phone-verify grace period has lapsed.
    ///
    /// No longer gates the app — `RootView` sends everyone straight in and phone
    /// verification is voluntary from Settings (matching Android). Kept so the
    /// gate can be restored by reinstating the branch in `RootView`.
    var mustVerifyPhone: Bool {
        !phoneVerified && hoursSinceSignup >= 24
    }
}

/// Slimmer user shape returned in some embedded contexts (e.g., a notification
/// actor or a club member). Decode-only.
struct UserStub: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let name: String
    let username: String
    var avatar: String?
    /// Tier insignia, so a stub can be badged like a full user. Absent on
    /// older payloads, in which case nothing renders.
    var subscriptionTier: SubscriptionTier?
    /// Only on DM-thread participants: epoch-ms of their last inbox/thread
    /// fetch — the "delivered" watermark for messages sent TO them.
    var lastDeliveredAt: Int64?
}

/// `GET /users/:username`. Same `{ user }` envelope as `UserEnvelope` but the
/// backend ALSO repeats the gate flags at the top level when the profile is
/// withheld — `hasBlockedYou` (that account blocked the viewer) and `isLocked`
/// (private account the viewer doesn't follow). `UserService.byUsername` folds
/// them onto the user so call sites read one place.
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
