import Foundation
#if canImport(KeychainAccess)
import KeychainAccess
#endif

actor HTTPClient {
    static let shared = HTTPClient()

    private let session: URLSession
    private let baseURL: URL
    private let decoder: JSONDecoder
    private let encoder: JSONEncoder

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
        self.decoder = dec
        let enc = JSONEncoder()
        self.encoder = enc
    }

    func request<T: Decodable>(_ endpoint: Endpoint, as type: T.Type) async throws -> T {
        do {
            let (data, response, sentToken) = try await perform(endpoint)
            return try await decode(T.self, from: data, response: response, sentToken: sentToken)
        } catch {
            await Self.reportAPIError(path: endpoint.path, error)
            throw error
        }
    }

    func request(_ endpoint: Endpoint) async throws {
        do {
            _ = try await perform(endpoint)
        } catch {
            await Self.reportAPIError(path: endpoint.path, error)
            throw error
        }
    }

    private static func reportAPIError(path: String, _ error: Error) async {
        guard !path.hasPrefix("/analytics/events") else { return }
        if error is CancellationError { return }
        if case .network(let urlError) = error as? APIError, urlError.code == .cancelled { return }
        await Analytics.shared.track(.apiError, [
            "screen": .string(apiErrorScreen(for: path)),
            "code": .string(AnalyticsReason.of(error)),
        ])
    }

    nonisolated static func apiErrorScreen(for path: String) -> String {
        let segments = path.split(separator: "/").map(String.init)
        let literal: Set<String> = ["collaborations", "collaborators", "saved", "search", "suggested", "me"]
        var out: [String] = []
        for (i, s) in segments.enumerated() {
            let minted = s.contains("_") || s.rangeOfCharacter(from: .decimalDigits) != nil
            let longWord = i > 0 && s.count > 12 && !s.contains("-") && !literal.contains(s)
            let slugSlot = i == 1 && ["tools", "users"].contains(segments[0]) && !literal.contains(s)
            let hashtag = i > 0 && segments[i - 1] == "by-hashtag"
            out.append(minted || longWord || slugSlot || hashtag ? ":id" : s)
        }
        return "/" + out.joined(separator: "/")
    }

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
        let sentToken = await tokenStore.read()
        if let sentToken {
            req.setValue("Bearer \(sentToken)", forHTTPHeaderField: "Authorization")
        }
        let boundary = "Lokips-\(UUID().uuidString)"
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")

        var body = Data()
        body.append("--\(boundary)\r\n")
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
            Self.noteMaintenanceIfNeeded(data: data, response: response)
            return try await decode(T.self, from: data, response: response, sentToken: sentToken)
        } catch {
            let apiError = (error as? URLError).map(APIError.network) ?? error
            await Self.reportAPIError(path: path, apiError)
            throw apiError
        }
    }

    /// A multipart POST with text `fields` first (servers that validate them
    /// before storing the bytes read them ahead of the file, as /drops does)
    /// and the file streamed from disk: a 200 MB video is never held in memory.
    func uploadMultipartFile<T: Decodable>(
        path: String,
        fields: [(String, String)],
        fileField: String,
        fileURL: URL,
        filename: String,
        mime: String,
        as type: T.Type
    ) async throws -> T {
        var req = URLRequest(url: baseURL.appendingPathComponent(path))
        req.httpMethod = "POST"
        req.timeoutInterval = 600
        let sentToken = await tokenStore.read()
        if let sentToken {
            req.setValue("Bearer \(sentToken)", forHTTPHeaderField: "Authorization")
        }
        let boundary = "Lokips-\(UUID().uuidString)"
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        let bodyURL = FileManager.default.temporaryDirectory.appendingPathComponent("upload-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: bodyURL) }

        do {
            // Off this actor: copying a large file mustn't hold up other requests.
            try await Task.detached(priority: .userInitiated) {
                try Self.writeMultipartBody(
                    to: bodyURL, boundary: boundary, fields: fields, fileField: fileField,
                    fileURL: fileURL, filename: filename, mime: mime
                )
            }.value
            let (data, response) = try await session.upload(for: req, fromFile: bodyURL)
            Self.noteMaintenanceIfNeeded(data: data, response: response)
            return try await decode(T.self, from: data, response: response, sentToken: sentToken)
        } catch {
            let apiError = (error as? URLError).map(APIError.network) ?? error
            await Self.reportAPIError(path: path, apiError)
            throw apiError
        }
    }

    nonisolated static func writeMultipartBody(
        to bodyURL: URL, boundary: String, fields: [(String, String)], fileField: String,
        fileURL: URL, filename: String, mime: String
    ) throws {
        func clean(_ s: String) -> String {
            s.replacingOccurrences(of: "\\", with: "").replacingOccurrences(of: "\"", with: "'")
                .replacingOccurrences(of: "\r", with: " ").replacingOccurrences(of: "\n", with: " ")
        }
        FileManager.default.createFile(atPath: bodyURL.path, contents: nil)
        let out = try FileHandle(forWritingTo: bodyURL)
        defer { try? out.close() }
        func write(_ s: String) throws { try out.write(contentsOf: Data(s.utf8)) }
        for (name, value) in fields {
            try write("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(clean(name))\"\r\n\r\n\(value)\r\n")
        }
        try write("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(clean(fileField))\"; filename=\"\(clean(filename))\"\r\n")
        try write("Content-Type: \(mime)\r\n\r\n")
        let input = try FileHandle(forReadingFrom: fileURL)
        defer { try? input.close() }
        while let chunk = try input.read(upToCount: 1 << 20), !chunk.isEmpty {
            try out.write(contentsOf: chunk)
        }
        try write("\r\n--\(boundary)--\r\n")
    }

    /// The answer, and the session token the request went with (nil: none).
    private func perform(_ endpoint: Endpoint) async throws -> (Data, URLResponse, String?) {
        guard var components = URLComponents(
            url: baseURL.appendingPathComponent(endpoint.path),
            resolvingAgainstBaseURL: false
        ) else {
            throw APIError.invalidResponse
        }
        if !endpoint.query.isEmpty {
            components.queryItems = endpoint.query
            // URLComponents leaves "+" as is, and the server reads it as a
            // space: a muted "c++" would arrive as "c" and hide almost everything.
            components.percentEncodedQuery = components.percentEncodedQuery?
                .replacingOccurrences(of: "+", with: "%2B")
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

        let sentToken = endpoint.requiresAuth ? await tokenStore.read() : nil
        if let sentToken {
            req.setValue("Bearer \(sentToken)", forHTTPHeaderField: "Authorization")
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
            Self.noteMaintenanceIfNeeded(data: data, response: response)
            return (data, response, sentToken)
        } catch let urlError as URLError {
            throw APIError.network(urlError)
        }
    }

    private func decode<T: Decodable>(
        _ type: T.Type, from data: Data, response: URLResponse, sentToken: String?
    ) async throws -> T {
        guard let http = response as? HTTPURLResponse else {
            throw APIError.invalidResponse
        }

        if (200..<300).contains(http.statusCode) {
            if data.isEmpty, let empty = EmptyResponse() as? T {
                return empty
            }
            do {
                return try decoder.decode(T.self, from: data)
            } catch let decErr as DecodingError {
                throw APIError.decoding(decErr)
            }
        }

        let envelope = try? decoder.decode(APIErrorEnvelope.self, from: data)

        switch http.statusCode {
        case 401:
            if HTTPClient.isCredentialPath(http.url?.path ?? "") {
                throw APIError.invalidCredentials
            }
            // The session THIS request went with was turned down — not
            // whatever is stored now: one sent before an account switch (or a
            // logout) answers after it, and deleting the stored token then
            // signed out the account switched to as well, and with it every
            // account on the device (client 2026-10-08). So the stored token
            // goes only if it's still this one, and AuthStore hears which it
            // was and whether it was the one in use.
            var wasCurrent = false
            if let sentToken { wasCurrent = await tokenStore.deleteIfCurrent(sentToken) }
            await MainActor.run { [wasCurrent] in
                NotificationCenter.default.post(
                    name: .lokipsUnauthorized, object: self,
                    userInfo: sentToken.map {
                        [HTTPClient.rejectedTokenKey: $0, HTTPClient.rejectedWasCurrentKey: wasCurrent] as [String: Any]
                    }
                )
            }
            throw APIError.unauthorized
        case 403:
            // `code` carries the reason (`Blocked`, `NotAcceptingMessages`); on
            // /api/v1 `error` is only the status text "Forbidden", which is all
            // this used to read, so no 403 could ever be told apart.
            throw APIError.forbidden(
                message: envelope?.message ?? "Forbidden",
                code: envelope?.code ?? envelope?.error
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
    /// `.lokipsUnauthorized` carries the token the server turned down under
    /// this key (when one was stored); the client that got the 401 is its object.
    static let rejectedTokenKey = "rejectedToken"
    /// …and under this one whether it was still the stored session (the account
    /// in use) when the 401 came back.
    static let rejectedWasCurrentKey = "rejectedWasCurrent"

    nonisolated static func isCredentialPath(_ path: String) -> Bool {
        path.range(
            of: "/auth/(login|signup|email-verify|forgot|reset)",
            options: .regularExpression
        ) != nil
    }

    /// Backend-driven maintenance mode: with MAINTENANCE_MODE on, every route
    /// except `/health` answers 503 with `{"error":"MaintenanceMode", ...}`.
    /// Broadcast that so `AuthStore` can swap the whole UI, and let the caller's
    /// own error handling run unchanged — this only observes, never swallows.
    ///
    /// Deliberately checked here rather than in `decode` (where 401 lives):
    /// `request(_:)` — the no-return variant, 23 of the ~26 call sites — never
    /// reaches `decode`, so a maintenance 503 on any of those would go unseen.
    /// `perform` and the multipart upload are the two places every response
    /// passes through exactly once.
    ///
    /// The status AND the body marker must both match: a bare 503 from a proxy
    /// or a cold machine is an ordinary outage, not an operator-flipped flag,
    /// and must not black out the app.
    nonisolated static func noteMaintenanceIfNeeded(data: Data, response: URLResponse) {
        guard let http = response as? HTTPURLResponse, http.statusCode == 503 else { return }
        guard let body = String(data: data, encoding: .utf8),
              body.contains("\"MaintenanceMode\"") else { return }
        Task { @MainActor in
            NotificationCenter.default.post(name: .lokipsMaintenance, object: nil)
        }
    }
}

private struct AnyEncodable: Encodable {
    let wrapped: any Encodable
    init(_ wrapped: any Encodable) { self.wrapped = wrapped }
    func encode(to encoder: Encoder) throws {
        try wrapped.encode(to: encoder)
    }
}

struct EmptyResponse: Decodable {}

struct UploadResponse: Decodable, Sendable {
    let url: String
    let filename: String?
    let mimeType: String?
    /// Media spec §2. Present when the server could determine them: it probes
    /// images from their own bytes and echoes back what the client sent for
    /// video. Absent means "unknown" — never an error.
    let width: Int?
    let height: Int?
    let duration: Double?
}

extension Notification.Name {
    static let lokipsUnauthorized = Notification.Name("LokipsUnauthorizedNotification")
    static let lokipsMaintenance = Notification.Name("LokipsMaintenanceNotification")
}

private extension Data {
    mutating func append(_ string: String) {
        if let d = string.data(using: .utf8) { append(d) }
    }
}
