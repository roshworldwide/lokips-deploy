import Foundation

// MARK: - Wire types (C1.1)

struct SettingsSummaries: Decodable, Sendable {
    var two_step: String?
    var passkeys: Int?
    var sessions: Int?
    var identities: [String]?
    var plan: String?
    var verification: String?
    var lists: [String: Int]?
    var muted_words: Int?
    var interests: Int?
    var account_status: String?

    init() {}
}

struct SettingsAnswer: Decodable, Sendable {
    let values: [String: JSONValue]
    let supported: [String]
    let summaries: SettingsSummaries
    let timeZone: String?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        values = try c.decodeIfPresent([String: JSONValue].self, forKey: .values) ?? [:]
        supported = try c.decodeIfPresent([String].self, forKey: .supported) ?? []
        summaries = try c.decodeIfPresent(SettingsSummaries.self, forKey: .summaries) ?? SettingsSummaries()
        timeZone = try c.decodeIfPresent(String.self, forKey: .timeZone)
    }

    init(values: [String: JSONValue], supported: [String],
         summaries: SettingsSummaries = SettingsSummaries(), timeZone: String? = nil) {
        self.values = values
        self.supported = supported
        self.summaries = summaries
        self.timeZone = timeZone
    }

    enum CodingKeys: String, CodingKey { case values, supported, summaries, timeZone }
}

struct SettingsSnapshot: Codable, Sendable {
    var values: [String: JSONValue]
    var supported: [String]
}

// MARK: - Errors

/// What the settings screens have to tell apart. Everything else is "it
/// didn't work", which the screens show as one message.
enum SettingsError: Error, Sendable, Equatable {
    /// 401 `reauth_required` (C4.1): show "Confirm it's you" and retry.
    case reauthRequired
    /// 404 or 501: this endpoint isn't deployed yet (A3.4). Only `load()`
    /// acts on it, by handing the session back to today's screen.
    case notDeployed(status: Int)
    /// The password or code was wrong.
    case wrongSecret
    /// 429: too many tries.
    case locked(retryAfter: TimeInterval?)
    case invalidValue(key: String?)
    case notAllowed
    case emailTaken
    case lastSignInMethod
    case offline
    case server(String?)

    /// The `error` string the server sent, for `setting_save_failed`. Never a
    /// description, which could carry data.
    var code: String {
        switch self {
        case .reauthRequired: return "reauth_required"
        case .notDeployed: return "not_deployed"
        case .wrongSecret: return "wrong_secret"
        case .locked: return "locked"
        case .invalidValue: return "invalid_value"
        case .notAllowed: return "not_allowed"
        case .emailTaken: return "email_taken"
        case .lastSignInMethod: return "last_sign_in_method"
        case .offline: return "offline"
        case .server(let s): return s ?? "unknown"
        }
    }
}

// MARK: - The client

/// Part C, on its own `URLRequest`s rather than the shared `HTTPClient`.
///
/// Two reasons. `HTTPClient` turns **every** 401 into a sign-out: it deletes
/// the token and posts `.lokipsUnauthorized`. Half of Part C answers
/// `401 {"error":"reauth_required"}` as a normal step in a flow (A1.8), and
/// routing that through the shared client would log the person out for
/// opening Change email. And several calls have to tell 409 `email_taken`
/// from 409 `last_sign_in_method`, which the shared client flattens into one
/// message. A real 401 is still a sign-out here — the same notification, with
/// the same payload, so `AuthStore` behaves exactly as it does everywhere else.
struct SettingsAPI: Sendable {
    var baseURL: URL = BuildConfig.apiBaseURL
    var token: @Sendable () async -> String? = { await TokenStore.shared.read() }
    /// Injected by the tests, which stub it with a `URLProtocol`.
    var session: URLSession = .shared

    // MARK: Settings (C1.1)

    func getSettings() async throws -> SettingsAnswer {
        try await send(path: "me/settings", method: "GET", as: SettingsAnswer.self)
    }

    func patchSettings(_ changes: [String: JSONValue], timeZone: String? = nil) async throws -> SettingsAnswer {
        var body: [String: JSONValue] = ["changes": .object(changes)]
        if let timeZone { body["timeZone"] = .string(timeZone) }
        return try await send(path: "me/settings", method: "PATCH", body: .object(body), as: SettingsAnswer.self)
    }

    func setTimeZone(_ identifier: String) async throws {
        _ = try await patchSettings([:], timeZone: identifier)
    }

    // MARK: People lists (C2)

    struct ListPage: Decodable, Sendable {
        let people: [SettingsPerson]
        let cursor: String?

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            people = try c.decodeIfPresent([SettingsPerson].self, forKey: .people) ?? []
            cursor = try c.decodeIfPresent(String.self, forKey: .cursor)
        }
        enum CodingKeys: String, CodingKey { case people, cursor }
    }

    func list(_ list: String, query: String?, cursor: String?) async throws -> ListPage {
        var items: [URLQueryItem] = []
        if let query, !query.isEmpty { items.append(URLQueryItem(name: "q", value: query)) }
        if let cursor { items.append(URLQueryItem(name: "cursor", value: cursor)) }
        return try await send(path: "me/lists/\(list)", method: "GET", query: items, as: ListPage.self)
    }

    func addToList(_ list: String, userId: String) async throws {
        try await sendVoid(path: "me/lists/\(list)/\(userId)", method: "PUT")
    }

    func removeFromList(_ list: String, userId: String) async throws {
        try await sendVoid(path: "me/lists/\(list)/\(userId)", method: "DELETE")
    }

    // MARK: Confirm it's you (C4.1)

    struct ReauthAnswer: Decodable, Sendable {
        let challenge: String?
        let confirmed: Bool?
    }

    func reauth(password: String) async throws -> ReauthAnswer {
        try await send(path: "auth/reauth", method: "POST",
                       body: .object(["password": .string(password)]), as: ReauthAnswer.self)
    }

    func reauth(provider: String, idToken: String) async throws -> ReauthAnswer {
        try await send(path: "auth/reauth", method: "POST",
                       body: .object(["provider": .string(provider), "idToken": .string(idToken)]),
                       as: ReauthAnswer.self)
    }

    func reauth(totp: String?, backupCode: String?) async throws -> ReauthAnswer {
        var body: [String: JSONValue] = [:]
        if let totp { body["totp"] = .string(totp) }
        if let backupCode { body["backupCode"] = .string(backupCode) }
        return try await send(path: "auth/reauth", method: "POST", body: .object(body), as: ReauthAnswer.self)
    }

    // MARK: Two-step (C4.2)

    struct TwoStepState: Decodable, Sendable {
        let enabled: Bool
        let enabledAt: String?
        let backupCodesLeft: Int?
    }

    struct TwoStepSetup: Decodable, Sendable {
        let secret: String
        let otpauthUrl: String?
        let qrSvg: String?
    }

    struct BackupCodes: Decodable, Sendable { let backupCodes: [String] }

    func twoStep() async throws -> TwoStepState {
        try await send(path: "me/two-step", method: "GET", as: TwoStepState.self)
    }

    func twoStepSetup() async throws -> TwoStepSetup {
        try await send(path: "me/two-step/setup", method: "POST", as: TwoStepSetup.self)
    }

    func twoStepConfirm(code: String) async throws -> BackupCodes {
        try await send(path: "me/two-step/confirm", method: "POST",
                       body: .object(["code": .string(code)]), as: BackupCodes.self)
    }

    func twoStepNewBackupCodes() async throws -> BackupCodes {
        try await send(path: "me/two-step/backup-codes", method: "POST", as: BackupCodes.self)
    }

    func twoStepDisable() async throws {
        try await sendVoid(path: "me/two-step", method: "DELETE")
    }

    // MARK: Email change (C4.3)

    func startEmailChange(newEmail: String) async throws {
        try await sendVoid(path: "me/email-change", method: "POST",
                           body: .object(["newEmail": .string(newEmail)]))
    }

    func confirmEmailChange(code: String) async throws {
        try await sendVoid(path: "me/email-change/confirm", method: "POST",
                           body: .object(["code": .string(code)]))
    }

    // MARK: Passkeys (C4.4)

    struct PasskeyUser: Decodable, Sendable { let id: String; let name: String; let displayName: String? }
    struct PasskeyRegistrationOptions: Decodable, Sendable { let challenge: String; let user: PasskeyUser }
    struct PasskeyAssertionOptions: Decodable, Sendable { let challenge: String }
    struct Passkey: Decodable, Identifiable, Sendable {
        let id: String
        let name: String?
        let createdAt: String?
        let lastUsedAt: String?
    }
    struct AuthConfig: Decodable, Sendable { let passkeys: Bool? }

    func passkeys() async throws -> [Passkey] {
        try await send(path: "me/passkeys", method: "GET", as: [Passkey].self)
    }

    func passkeyRegistrationOptions() async throws -> PasskeyRegistrationOptions {
        try await send(path: "me/passkeys/options", method: "POST", as: PasskeyRegistrationOptions.self)
    }

    func addPasskey(_ credential: JSONValue) async throws -> Passkey {
        try await send(path: "me/passkeys", method: "POST", body: credential, as: Passkey.self)
    }

    func removePasskey(id: String) async throws {
        try await sendVoid(path: "me/passkeys/\(id)", method: "DELETE")
    }

    func authConfig() async throws -> AuthConfig {
        try await send(path: "auth/config", method: "GET", authenticated: false, as: AuthConfig.self)
    }

    // MARK: Sessions (C4.5)

    struct LoginSession: Decodable, Identifiable, Sendable {
        let id: String
        let current: Bool?
        let device: String?
        let app: String?
        let place: String?
        let lastActiveAt: String?
    }

    func sessions() async throws -> [LoginSession] {
        try await send(path: "me/sessions", method: "GET", as: [LoginSession].self)
    }

    func revokeSession(id: String) async throws {
        try await sendVoid(path: "me/sessions/\(id)", method: "DELETE")
    }

    func revokeOtherSessions() async throws {
        try await sendVoid(path: "me/sessions/revoke-others", method: "POST")
    }

    // MARK: Linked sign-ins (C4.6)

    struct Identity: Decodable, Identifiable, Sendable {
        let provider: String
        let email: String?
        var id: String { provider }
    }

    func identities() async throws -> [Identity] {
        try await send(path: "me/identities", method: "GET", as: [Identity].self)
    }

    func connectIdentity(provider: String, idToken: String) async throws {
        try await sendVoid(path: "me/identities/\(provider)", method: "POST",
                           body: .object(["idToken": .string(idToken)]))
    }

    func disconnectIdentity(provider: String) async throws {
        try await sendVoid(path: "me/identities/\(provider)", method: "DELETE")
    }

    // MARK: Download your data (C5)

    struct DataExport: Decodable, Sendable {
        let status: String
        let readyAt: String?
        let expiresAt: String?
        let emailMasked: String?
    }
    struct ExportLink: Decodable, Sendable { let url: String; let expiresAt: String? }

    func latestExport() async throws -> DataExport {
        try await send(path: "me/exports/latest", method: "GET", as: DataExport.self)
    }

    func requestExport() async throws {
        try await sendVoid(path: "me/exports", method: "POST")
    }

    func exportLink() async throws -> ExportLink {
        try await send(path: "me/exports/latest/link", method: "POST", as: ExportLink.self)
    }

    // MARK: Muted words v2 (C6)

    struct MutedWord: Decodable, Identifiable, Sendable {
        let id: String
        let text: String
        let expiresAt: String?
        let scope: [String]?
    }

    func mutedWords() async throws -> [MutedWord] {
        try await send(path: "me/muted-words", method: "GET", as: [MutedWord].self)
    }

    func addMutedWord(text: String, duration: String, scope: [String]) async throws -> MutedWord {
        try await send(path: "me/muted-words", method: "POST", body: .object([
            "text": .string(text),
            "duration": .string(duration),
            "scope": .array(scope.map { .string($0) }),
        ]), as: MutedWord.self)
    }

    func updateMutedWord(id: String, duration: String?, scope: [String]?) async throws {
        var body: [String: JSONValue] = [:]
        if let duration { body["duration"] = .string(duration) }
        if let scope { body["scope"] = .array(scope.map { .string($0) }) }
        try await sendVoid(path: "me/muted-words/\(id)", method: "PATCH", body: .object(body))
    }

    func deleteMutedWord(id: String) async throws {
        try await sendVoid(path: "me/muted-words/\(id)", method: "DELETE")
    }

    // MARK: Interests catalog (C7)

    struct InterestGroup: Decodable, Identifiable, Sendable {
        struct Topic: Decodable, Identifiable, Sendable { let id: String; let title: String }
        let id: String
        let title: String
        let topics: [Topic]
    }

    func interestsCatalog() async throws -> [InterestGroup] {
        try await send(path: "interests", method: "GET", as: [InterestGroup].self)
    }

    // MARK: Safety and support (C9)

    struct FiledReport: Decodable, Identifiable, Sendable {
        let id: String
        let target: String?
        let targetLabel: String?
        let reason: String?
        let createdAt: String?
        let status: String?
        let updatedAt: String?
        let outcome: String?
    }

    struct AccountStatus: Decodable, Sendable {
        struct Appeal: Decodable, Sendable {
            let state: String?
            let until: String?
            let reviewDays: Int?
            let result: String?
        }
        struct Item: Decodable, Identifiable, Sendable {
            let id: String
            let kind: String?
            let rule: String?
            let createdAt: String?
            let contentPreview: String?
            let appeal: Appeal?
        }
        let standing: String?
        let explanation: String?
        let items: [Item]?
    }

    struct GrievanceOfficer: Decodable, Sendable {
        let name: String?
        let designation: String?
        let email: String?
        let address: String?
        let acknowledgeHours: Int?
        let resolveDays: Int?
    }

    struct ProblemReceipt: Decodable, Sendable { let reference: String }

    func myReports() async throws -> [FiledReport] {
        try await send(path: "me/reports", method: "GET", as: [FiledReport].self)
    }

    func accountStatus() async throws -> AccountStatus {
        try await send(path: "me/account-status", method: "GET", as: AccountStatus.self)
    }

    func appeal(itemId: String, text: String) async throws {
        try await sendVoid(path: "me/account-status/\(itemId)/appeal", method: "POST",
                           body: .object(["text": .string(text)]))
    }

    func reportProblem(category: String, description: String, screenshotKey: String?,
                       appVersion: String, platform: String, osVersion: String,
                       device: String) async throws -> ProblemReceipt {
        var body: [String: JSONValue] = [
            "category": .string(category),
            "description": .string(description),
            "appVersion": .string(appVersion),
            "platform": .string(platform),
            "osVersion": .string(osVersion),
            "device": .string(device),
        ]
        if let screenshotKey { body["screenshotKey"] = .string(screenshotKey) }
        return try await send(path: "support/problems", method: "POST", body: .object(body),
                              as: ProblemReceipt.self)
    }

    func grievanceOfficer() async throws -> GrievanceOfficer {
        try await send(path: "legal/grievance-officer", method: "GET", as: GrievanceOfficer.self)
    }

    // MARK: Plan and verification (C10)

    struct Subscription: Decodable, Sendable {
        struct Invoice: Decodable, Identifiable, Sendable {
            let id: String
            let date: String?
            let amount: String?
            let url: String?
        }
        let plan: String?
        let status: String?
        let renewsAt: String?
        let endsAt: String?
        let store: String?
        let productId: String?
        let manageUrl: String?
        let invoices: [Invoice]?
    }

    struct Verification: Decodable, Sendable {
        let state: String?
        let since: String?
        let applyUrl: String?
    }

    func subscription() async throws -> Subscription {
        try await send(path: "me/subscription", method: "GET", as: Subscription.self)
    }

    func verification() async throws -> Verification {
        try await send(path: "me/verification", method: "GET", as: Verification.self)
    }

    // MARK: Actions (C11)

    struct JobStarted: Decodable, Sendable { let jobId: String }
    struct JobState: Decodable, Sendable { let status: String; let count: Int? }

    func removePastLocations() async throws -> JobStarted {
        try await send(path: "me/posts/remove-location", method: "POST", as: JobStarted.self)
    }

    func job(_ id: String) async throws -> JobState {
        try await send(path: "me/jobs/\(id)", method: "GET", as: JobState.self)
    }

    func resetNotInterested() async throws {
        try await sendVoid(path: "me/feed/not-interested", method: "DELETE")
    }

    func removeContacts() async throws {
        try await sendVoid(path: "me/contacts", method: "DELETE")
    }

    // MARK: - Plumbing

    private func send<T: Decodable>(path: String, method: String, query: [URLQueryItem] = [],
                                    body: JSONValue? = nil, authenticated: Bool = true,
                                    as type: T.Type) async throws -> T {
        let data = try await perform(path: path, method: method, query: query,
                                     body: body, authenticated: authenticated)
        if data.isEmpty, let empty = SettingsEmpty() as? T { return empty }
        do {
            // A plain decoder: the settings body's keys contain dots (C1.1).
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            throw SettingsError.server("decoding")
        }
    }

    private func sendVoid(path: String, method: String, body: JSONValue? = nil) async throws {
        _ = try await perform(path: path, method: method, query: [], body: body, authenticated: true)
    }

    private func perform(path: String, method: String, query: [URLQueryItem],
                         body: JSONValue?, authenticated: Bool) async throws -> Data {
        var components = URLComponents(url: baseURL.appendingPathComponent(path),
                                       resolvingAgainstBaseURL: false)
        if !query.isEmpty { components?.queryItems = query }
        guard let url = components?.url else { throw SettingsError.server(nil) }

        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let sentToken = authenticated ? await token() : nil
        if let sentToken { request.setValue("Bearer \(sentToken)", forHTTPHeaderField: "Authorization") }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try? JSONEncoder().encode(body)
        }

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch let urlError as URLError {
            throw urlError.code == .notConnectedToInternet ? SettingsError.offline : SettingsError.server("network")
        }

        guard let http = response as? HTTPURLResponse else { throw SettingsError.server(nil) }
        if (200..<300).contains(http.statusCode) { return data }

        let envelope = try? JSONDecoder().decode(ErrorEnvelope.self, from: data)
        let code = envelope?.error ?? envelope?.code

        switch http.statusCode {
        // A3.4: the endpoint isn't there yet. Told apart from every other
        // failure because it means the whole screen has no backend, not
        // that one call went wrong.
        case 404, 501:
            throw SettingsError.notDeployed(status: http.statusCode)
        case 401:
            if code == "reauth_required" { throw SettingsError.reauthRequired }
            if code == "wrong_password" || code == "wrong_code" { throw SettingsError.wrongSecret }
            await Self.signOut(sentToken: sentToken)
            throw SettingsError.server(code)
        case 400:
            if code == "not_allowed" { throw SettingsError.notAllowed }
            throw SettingsError.invalidValue(key: envelope?.key)
        case 403:
            throw SettingsError.notAllowed
        case 409:
            if code == "email_taken" { throw SettingsError.emailTaken }
            if code == "last_sign_in_method" { throw SettingsError.lastSignInMethod }
            throw SettingsError.server(code)
        case 429:
            let retry = http.value(forHTTPHeaderField: "Retry-After").flatMap { TimeInterval($0) }
            throw SettingsError.locked(retryAfter: retry)
        default:
            throw SettingsError.server(code)
        }
    }

    /// The same sign-out `HTTPClient` performs, so a genuinely dead session
    /// behaves here exactly as it does on every other screen.
    private static func signOut(sentToken: String?) async {
        var wasCurrent = false
        if let sentToken { wasCurrent = await TokenStore.shared.deleteIfCurrent(sentToken) }
        await MainActor.run { [wasCurrent] in
            NotificationCenter.default.post(
                name: .lokipsUnauthorized, object: nil,
                userInfo: sentToken.map {
                    [HTTPClient.rejectedTokenKey: $0, HTTPClient.rejectedWasCurrentKey: wasCurrent] as [String: Any]
                }
            )
        }
    }

    /// The error code for `setting_save_failed` (D1). Never a description.
    static func errorCode(_ error: Error) -> String {
        if let settings = error as? SettingsError { return settings.code }
        if let urlError = error as? URLError {
            switch urlError.code {
            case .notConnectedToInternet: return "offline"
            case .timedOut: return "timeout"
            default: return "network"
            }
        }
        return "unknown"
    }

    private struct ErrorEnvelope: Decodable {
        let error: String?
        let code: String?
        let key: String?
    }
}

/// Lets `send` answer a call with no body.
struct SettingsEmpty: Decodable, Sendable {}

/// A person on one of the five lists (C2), in the shape every other person
/// row in the app uses.
struct SettingsPerson: Decodable, Identifiable, Hashable, Sendable {
    let id: String
    let name: String
    let handle: String
    let avatarUrl: String?
    let isVerified: Bool
    let plan: String?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        handle = try c.decodeIfPresent(String.self, forKey: .handle) ?? ""
        avatarUrl = try c.decodeIfPresent(String.self, forKey: .avatarUrl)
        isVerified = try c.decodeIfPresent(Bool.self, forKey: .isVerified) ?? false
        plan = try c.decodeIfPresent(String.self, forKey: .plan)
    }

    init(id: String, name: String, handle: String, avatarUrl: String? = nil,
         isVerified: Bool = false, plan: String? = nil) {
        self.id = id
        self.name = name
        self.handle = handle
        self.avatarUrl = avatarUrl
        self.isVerified = isVerified
        self.plan = plan
    }

    enum CodingKeys: String, CodingKey { case id, name, handle, avatarUrl, isVerified, plan }

    var tier: SubscriptionTier { SubscriptionTier(raw: plan) }
}
