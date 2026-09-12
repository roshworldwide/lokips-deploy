import Foundation
#if canImport(KeychainAccess)
import KeychainAccess
#endif

/// Sole entry point for talking to the Lokips REST API.
/// - Owns a single URLSession + JSON coders.
/// - Reads the JWT from Keychain on every request that requires auth.
/// - Decodes the backend error envelope into typed `APIError` cases.
/// - On 401 it clears the JWT and posts `.lokipsUnauthorized` so the AuthStore
///   can react globally (sign-out, bounce to /auth landing).
actor HTTPClient {
    static let shared = HTTPClient()

    private let session: URLSession
    private let baseURL: URL
    private let decoder: JSONDecoder
    private let encoder: JSONEncoder

    /// Keychain handle; falls back to a memory-only token store in tests.
    private let tokenStore: TokenStore

    init(
        baseURL: URL = BuildConfig.apiBaseURL,
        session: URLSession = .shared,
        tokenStore: TokenStore = .shared
    ) {
        self.baseURL = baseURL
        self.session = session
        self.tokenStore = tokenStore
        let dec = JSONDecoder()
        // Backend uses ISO8601 for some date strings and Unix-ms for others.
        // Most decoded models choose explicitly, so the default policy is
        // intentionally `deferredToDate`.
        self.decoder = dec
        let enc = JSONEncoder()
        self.encoder = enc
    }

    // MARK: - Public surface

    /// Make a request and decode the response into `T`.
    func request<T: Decodable>(_ endpoint: Endpoint, as type: T.Type) async throws -> T {
        do {
            let (data, response) = try await perform(endpoint)
            return try await decode(T.self, from: data, response: response)
        } catch {
            await Self.reportAPIError(endpoint, error)
            throw error
        }
    }

    /// Make a request that returns no useful body (e.g., a 204 or `{ ok: true }`
    /// you don't care about).
    func request(_ endpoint: Endpoint) async throws {
        do {
            _ = try await perform(endpoint)
        } catch {
            await Self.reportAPIError(endpoint, error)
            throw error
        }
    }

    /// The spec's P2 `api_error`, recorded once at the transport rather than
    /// at every call site.
    ///
    /// `screen` is the endpoint path with ids stripped — a raw path would make
    /// every request to /posts/<id> its own bucket and the property useless
    /// for grouping. The analytics ingest route is excluded so a failing
    /// ingest cannot generate events describing its own failure.
    private static func reportAPIError(_ endpoint: Endpoint, _ error: Error) async {
        guard !endpoint.path.hasPrefix("/analytics/events") else { return }
        // The user backing out of a request is not an API error.
        if error is CancellationError { return }
        if case .network(let urlError) = error as? APIError, urlError.code == .cancelled { return }
        await Analytics.shared.track(.apiError, [
            "screen": .string(apiErrorScreen(for: endpoint.path)),
            "code": .string(AnalyticsReason.of(error)),
        ])
    }

    /// The endpoint path with identifiers masked, for grouping.
    ///
    /// Every server-minted id is `prefix_time_random` (underscore, digits),
    /// so those are unmistakable. Beyond that: route words are short or
    /// hyphenated (`notifications`, `analyze-media`, `reposts-by-user`), and
    /// a long unhyphenated segment is a username or slug. Short slugs and
    /// usernames reach the API straight after `tools`/`clubs`/`users` (a
    /// shared web link, a profile tap), so that position is masked unless it
    /// is a literal sub-route; so is the tag after `by-hashtag`, which is
    /// text the user typed.
    nonisolated static func apiErrorScreen(for path: String) -> String {
        let segments = path.split(separator: "/").map(String.init)
        // Literal route words that would otherwise trip the length or slot
        // rules. The first segment is always a route.
        let literal: Set<String> = ["collaborations", "collaborators", "by-member", "saved", "search", "suggested", "me"]
        var out: [String] = []
        for (i, s) in segments.enumerated() {
            let minted = s.contains("_") || s.rangeOfCharacter(from: .decimalDigits) != nil
            let longWord = i > 0 && s.count > 12 && !s.contains("-") && !literal.contains(s)
            let slugSlot = i == 1 && ["tools", "clubs", "users"].contains(segments[0]) && !literal.contains(s)
            let hashtag = i > 0 && segments[i - 1] == "by-hashtag"
            out.append(minted || longWord || slugSlot || hashtag ? ":id" : s)
        }
        return "/" + out.joined(separator: "/")
    }

    /// Multipart upload to `POST /uploads`. Returns the response body decoded
    /// into `UploadResponse`.
    func upload(
        fileData: Data,
        filename: String,
        mime: String
    ) async throws -> UploadResponse {
        try await uploadMultipart(
            path: "uploads", fileData: fileData, filename: filename, mime: mime,
            as: UploadResponse.self
        )
    }

    /// Generic multipart POST (part name `file`) to any path — used by
    /// `/uploads` and `/professional/me/resume`.
    func uploadMultipart<T: Decodable>(
        path: String,
        fileData: Data,
        filename: String,
        mime: String,
        as type: T.Type
    ) async throws -> T {
        let url = baseURL.appendingPathComponent(path)
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        if let token = await tokenStore.read() {
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        let boundary = "Lokips-\(UUID().uuidString)"
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")

        var body = Data()
        body.append("--\(boundary)\r\n")
        // Quote-escape the filename. APFS allows `"`, CR and LF in a name, and
        // interpolating one straight into the header terminates the quoted
        // string early — at best a corrupted part name, at worst an injected
        // header line. RFC 2183 says escape the quote and drop the control
        // characters.
        let safeFilename = filename
            .replacingOccurrences(of: "\\", with: "")
            .replacingOccurrences(of: "\"", with: "'")
            .replacingOccurrences(of: "\r", with: " ")
            .replacingOccurrences(of: "\n", with: " ")
        body.append(#"Content-Disposition: form-data; name="file"; filename="\#(safeFilename)"\#r\#n"#)
        body.append("Content-Type: \(mime)\r\n\r\n")
        body.append(fileData)
        body.append("\r\n--\(boundary)--\r\n")
        req.httpBody = body

        do {
            let (data, response) = try await session.upload(for: req, from: body)
            return try await decode(T.self, from: data, response: response)
        } catch {
            let apiError = (error as? URLError).map(APIError.network) ?? error
            // Same api_error record a JSON request gets — an upload that
            // fails is an API failure like any other.
            await Self.reportAPIError(Endpoint(path: path, method: .POST), apiError)
            throw apiError
        }
    }

    // MARK: - Internals

    private func perform(_ endpoint: Endpoint) async throws -> (Data, URLResponse) {
        guard var components = URLComponents(
            url: baseURL.appendingPathComponent(endpoint.path),
            resolvingAgainstBaseURL: false
        ) else {
            throw APIError.invalidResponse
        }
        if !endpoint.query.isEmpty {
            components.queryItems = endpoint.query
        }
        guard let url = components.url else {
            throw APIError.invalidResponse
        }

        var req = URLRequest(url: url)
        req.httpMethod = endpoint.method.rawValue
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        if let timeout = endpoint.timeout {
            req.timeoutInterval = timeout
        }

        if endpoint.requiresAuth, let token = await tokenStore.read() {
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }

        for (k, v) in endpoint.extraHeaders {
            req.setValue(v, forHTTPHeaderField: k)
        }

        if let body = endpoint.body {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try encoder.encode(AnyEncodable(body))
        }

        do {
            let (data, response) = try await session.data(for: req)
            return (data, response)
        } catch let urlError as URLError {
            throw APIError.network(urlError)
        }
    }

    private func decode<T: Decodable>(_ type: T.Type, from data: Data, response: URLResponse) async throws -> T {
        guard let http = response as? HTTPURLResponse else {
            throw APIError.invalidResponse
        }

        // Success window: 200..299
        if (200..<300).contains(http.statusCode) {
            // Some endpoints return empty bodies. If T is Decodable and the
            // body is empty, only `EmptyResponse` is OK.
            if data.isEmpty, let empty = EmptyResponse() as? T {
                return empty
            }
            do {
                return try decoder.decode(T.self, from: data)
            } catch let decErr as DecodingError {
                throw APIError.decoding(decErr)
            }
        }

        // Failure: parse the backend envelope and translate to typed APIError.
        let envelope = try? decoder.decode(APIErrorEnvelope.self, from: data)

        switch http.statusCode {
        case 401:
            // A 401 from a credential endpoint means "wrong password / bad
            // code", NOT "your session expired" — it must never clear the
            // token of the account that's already signed in (wrong password
            // while adding a second account was signing the first account out).
            if HTTPClient.isCredentialPath(http.url?.path ?? "") {
                throw APIError.invalidCredentials
            }
            await tokenStore.delete()
            await MainActor.run {
                NotificationCenter.default.post(name: .lokipsUnauthorized, object: nil)
            }
            throw APIError.unauthorized
        case 403:
            throw APIError.forbidden(
                message: envelope?.message ?? "Forbidden",
                code: envelope?.error
            )
        case 404:
            throw APIError.notFound(resource: envelope?.message)
        case 409:
            throw APIError.conflict(message: envelope?.message ?? "Conflict")
        case 400:
            if let details = envelope?.details, !details.isEmpty {
                throw APIError.validation(details)
            }
            throw APIError.server(
                statusCode: 400,
                message: envelope?.message ?? "Bad request",
                requestId: envelope?.requestId
            )
        case 429:
            let retry = http.value(forHTTPHeaderField: "Retry-After").flatMap { TimeInterval($0) }
            throw APIError.rateLimited(retryAfter: retry)
        default:
            throw APIError.server(
                statusCode: http.statusCode,
                message: envelope?.message ?? "Server error",
                requestId: envelope?.requestId
            )
        }
    }
}

extension HTTPClient {
    /// Endpoints where a 401 speaks about the SUBMITTED credentials, not the
    /// session (mirrors Android `isCredentialPath`). `forgot|reset` also
    /// matches the `/auth/password-reset/*` paths.
    nonisolated static func isCredentialPath(_ path: String) -> Bool {
        path.range(
            of: "/auth/(login|signup|email-verify|forgot|reset)",
            options: .regularExpression
        ) != nil
    }
}

// MARK: - Helper types

/// Type-erased Encodable wrapper so `Endpoint.body: Encodable?` can be
/// re-encoded by JSONEncoder without losing type information.
private struct AnyEncodable: Encodable {
    let wrapped: any Encodable
    init(_ wrapped: any Encodable) { self.wrapped = wrapped }
    func encode(to encoder: Encoder) throws {
        try wrapped.encode(to: encoder)
    }
}

/// Sentinel for endpoints with no response body.
struct EmptyResponse: Decodable {}

/// Multipart upload response from `POST /uploads`.
struct UploadResponse: Decodable, Sendable {
    let url: String
    let filename: String?
    let mimeType: String?
}

// MARK: - Notifications

extension Notification.Name {
    /// Posted by `HTTPClient` when any request returns 401. `AuthStore`
    /// observes this and transitions to `.signedOut`.
    static let lokipsUnauthorized = Notification.Name("LokipsUnauthorizedNotification")
}

// MARK: - Internal Data extension

private extension Data {
    mutating func append(_ string: String) {
        if let d = string.data(using: .utf8) { append(d) }
    }
}
