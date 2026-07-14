import Foundation

/// Mirrors the backend `publicUser(...)` serializer in
/// `backend/src/lib/serializers.ts`. Fields whose default on the backend is
/// "null" are Optional here.
///
/// Backend sends `joinedDate` as an ISO8601 string AND `createdAt` as a
/// Unix-ms number. We keep both — `joinedDate` for display, `createdAt` for
/// math (e.g., 24-hour grace window).
struct User: Codable, Identifiable, Hashable, Sendable {
    let id: String
    var name: String
    var username: String
    var email: String
    var bio: String

    var avatar: String?
    var banner: String?

    var type: UserType
    var isVerified: Bool
    var verifiedAt: Int64?
    var isOnboarded: Bool
    var allowMessages: Bool

    var emailVerified: Bool
    var emailVerifiedAt: Int64?
    var phone: String?
    var phoneVerified: Bool

    var joinedDate: String       // ISO8601
    var createdAt: Int64         // Unix ms

    var tagline: String?
    var industry: String?
    var companySize: String?
    var country: String?
    var city: String?
    var description: String?
    var currentRole: String?
    var professionalCompany: String?
    var companyLink: String?
    var website: String?
    var location: String?

    var openToWork: Bool
    var isHiring: Bool
    var isPrivate: Bool?   // optional for backward-compatible decode of cached users

    var subscriptionTier: SubscriptionTier
    var subscriptionStartedAt: Int64?

    var followers: Int
    var following: Int
    var interests: [String]
    var followingList: [String]
}

extension User {
    /// Hours since signup (used by the phone-verify 24h grace gate).
    var hoursSinceSignup: Double {
        let now = Date().timeIntervalSince1970 * 1000
        return (now - Double(createdAt)) / 1000 / 3600
    }

    /// True if the user must complete phone verification before using the app.
    /// Matches the web app's PhoneVerificationBlock gate.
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
}
