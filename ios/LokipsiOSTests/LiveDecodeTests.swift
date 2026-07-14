import XCTest
@testable import LokipsiOS

/// Live decode smoke against the local dev backend (`localhost:4000`) seeded
/// with `npm run seed`. It fetches every flow's real JSON and decodes it into
/// the iOS models with the same plain `JSONDecoder` the app uses — so any
/// model/serializer drift (wrong key, casing, optionality, nested shape) fails
/// here with the exact offending field, instead of silently blanking a screen.
///
/// Skips the whole suite if the backend isn't reachable (or ATS blocks the test
/// bundle from `http://localhost`), so it never fails CI where no backend runs.
final class LiveDecodeTests: XCTestCase {
    private let base = "http://localhost:4000/api/v1"
    private let decoder = JSONDecoder() // mirrors HTTPClient's plain decoder
    private var token = ""

    override func setUp() async throws {
        // Reachability — skip the suite if the dev backend isn't up.
        do {
            var req = URLRequest(url: URL(string: "http://localhost:4000/health")!)
            req.timeoutInterval = 3
            let (_, resp) = try await URLSession.shared.data(for: req)
            guard let http = resp as? HTTPURLResponse, http.statusCode == 200 else {
                throw XCTSkip("backend /health not 200")
            }
        } catch {
            throw XCTSkip("Dev backend unreachable at \(base) — start `cd backend && npm run dev && npm run seed`. (\(error))")
        }
        let body = try JSONSerialization.data(withJSONObject: ["identifier": "qa_reviewer", "password": "Lokips@2026"])
        let data = try await send("/auth/login", method: "POST", body: body, auth: false)
        token = try decoder.decode(AuthResponse.self, from: data).token
        XCTAssertFalse(token.isEmpty, "qa_reviewer login should return a token (re-run `npm run seed`)")
    }

    func test_everyFlowDecodes() async throws {
        await decode("feed", PostListEnvelope.self, "/feed?limit=10")
        await decode("me", UserEnvelope.self, "/auth/me")
        let me = try decoder.decode(UserEnvelope.self, from: try await get("/auth/me")).user
        await decode("profilePosts", PostListEnvelope.self, "/posts/by-user/\(me.id)")
        await decode("search", SearchResults.self, "/search?q=a")
        await decode("notifications", NotificationListEnvelope.self, "/notifications?limit=20")
        await decode("conversations", ConversationListEnvelope.self, "/conversations")
        await decode("premium", PremiumStatus.self, "/premium/me")
        await decode("jobCredits", JobCredits.self, "/me/job-credits")
        await decode("innovation", InnovationIdeaListEnvelope.self, "/innovation/ideas")
        await decode("ads", AdCampaignListEnvelope.self, "/ads/campaigns")

        // List → detail, exercising the per-item models with real ids.
        let tools = try decoder.decode(ToolListEnvelope.self, from: try await get("/tools?limit=10"))
        XCTAssertFalse(tools.tools.isEmpty, "seed should publish tools")
        if let t = tools.tools.first { await decode("toolDetail", ToolEnvelope.self, "/tools/\(t.id)") }

        let clubs = try decoder.decode(ClubListEnvelope.self, from: try await get("/clubs"))
        if let c = clubs.clubs.first {
            await decode("clubDetail", ClubEnvelope.self, "/clubs/\(c.id)")
            await decode("clubPosts", PostListEnvelope.self, "/clubs/\(c.id)/posts")
        }

        let jobs = try decoder.decode(JobListEnvelope.self, from: try await get("/jobs"))
        if let j = jobs.jobs.first { await decode("jobDetail", JobEnvelope.self, "/jobs/\(j.id)") }
    }

    // MARK: - Helpers

    private func decode<T: Decodable>(_ name: String, _ type: T.Type, _ path: String) async {
        do {
            _ = try decoder.decode(type, from: try await get(path))
        } catch let DecodingError.keyNotFound(key, ctx) {
            XCTFail("[\(name)] keyNotFound '\(key.stringValue)' at \(ctx.codingPath.map(\.stringValue)) — \(path)")
        } catch let DecodingError.typeMismatch(t, ctx) {
            XCTFail("[\(name)] typeMismatch \(t) at \(ctx.codingPath.map(\.stringValue)): \(ctx.debugDescription) — \(path)")
        } catch let DecodingError.valueNotFound(t, ctx) {
            XCTFail("[\(name)] valueNotFound \(t) at \(ctx.codingPath.map(\.stringValue)) — \(path)")
        } catch let DecodingError.dataCorrupted(ctx) {
            XCTFail("[\(name)] dataCorrupted at \(ctx.codingPath.map(\.stringValue)): \(ctx.debugDescription) — \(path)")
        } catch {
            XCTFail("[\(name)] \(error) — \(path)")
        }
    }

    private func get(_ path: String) async throws -> Data {
        try await send(path, method: "GET", body: nil, auth: true)
    }

    private func send(_ path: String, method: String, body: Data?, auth: Bool) async throws -> Data {
        var req = URLRequest(url: URL(string: base + path)!)
        req.httpMethod = method
        if auth { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body { req.httpBody = body; req.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        let (data, resp) = try await URLSession.shared.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? -1
        guard (200..<300).contains(code) else {
            throw NSError(domain: "live", code: code, userInfo: [NSLocalizedDescriptionKey: "\(method) \(path) → HTTP \(code)"])
        }
        return data
    }
}
