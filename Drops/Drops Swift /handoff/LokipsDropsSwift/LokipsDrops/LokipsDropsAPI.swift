import Foundation

/// The only file the server team edits.
/// Fill each method with the existing Lokips request. Do not change the screens.
public protocol DropsServing: Sendable {
    func loadFeed() async throws -> DropsFeed
    func createEvent(name: String, coverJPEG: Data, location: String, hours: Int) async throws -> DropEvent
    func deleteEvent(id: String) async throws
    func postDrop(fileURL: URL, kind: DropKind, eventId: String?, seconds: Int) async throws -> [DropSegment]
    func deleteDrop(id: String, eventId: String?) async throws
    func sendReply(segmentId: String, text: String) async throws
    func setLiked(segmentId: String, liked: Bool) async throws
    func markSeen(ringId: String) async throws
}

public struct LokipsDropsAPI: DropsServing {
    var baseURL: URL
    var token: @Sendable () -> String

    func loadFeed() async throws -> DropsFeed {
        try await send(path: "/drops/feed")
    }

    func createEvent(name: String, coverJPEG: Data, location: String, hours: Int) async throws -> DropEvent {
        try await send(path: "/drops/events", method: "POST", json: [
            "name": name, "location": location, "hours": hours, "coverBase64": coverJPEG.base64EncodedString()
        ])
    }

    func deleteEvent(id: String) async throws {
        _ = try await raw(path: "/drops/events/\(id)", method: "DELETE")
    }

    func postDrop(fileURL: URL, kind: DropKind, eventId: String?, seconds: Int) async throws -> [DropSegment] {
        let data = try Data(contentsOf: fileURL)
        struct Posted: Decodable { var segments: [DropSegment] }
        let posted: Posted = try await send(path: "/drops", method: "POST", json: [
            "kind": kind.rawValue,
            "eventId": eventId ?? "",
            "seconds": seconds,
            "fileBase64": data.base64EncodedString()
        ])
        return posted.segments
    }

    func deleteDrop(id: String, eventId: String?) async throws {
        var path = "/drops/\(id)"
        if let eventId { path += "?eventId=\(eventId)" }
        _ = try await raw(path: path, method: "DELETE")
    }

    func sendReply(segmentId: String, text: String) async throws {
        _ = try await raw(path: "/drops/\(segmentId)/replies", method: "POST", body: try JSONEncoder().encode(["text": text]))
    }

    func setLiked(segmentId: String, liked: Bool) async throws {
        _ = try await raw(path: "/drops/\(segmentId)/like", method: liked ? "PUT" : "DELETE")
    }

    func markSeen(ringId: String) async throws {
        _ = try await raw(path: "/drops/seen", method: "POST", body: try JSONEncoder().encode(["id": ringId]))
    }

    private func send<T: Decodable>(path: String, method: String = "GET", json: [String: Any]? = nil) async throws -> T {
        let body = json.flatMap { try? JSONSerialization.data(withJSONObject: $0) }
        let data = try await raw(path: path, method: method, body: body)
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .millisecondsSince1970
        return try decoder.decode(T.self, from: data)
    }

    private func raw(path: String, method: String, body: Data? = nil) async throws -> Data {
        var request = URLRequest(url: baseURL.appending(path: path))
        request.httpMethod = method
        request.setValue("Bearer \(token())", forHTTPHeaderField: "Authorization")
        if body != nil { request.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        request.httpBody = body
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            throw URLError(.badServerResponse)
        }
        return data
    }
}
