import Foundation

struct MediaUploadResponse: Decodable, Sendable {
    let mediaUrl: String
    let expiresAt: Int64
}

enum MediaKind: String, Codable, Sendable {
    case image
    case video
}

struct DifficultyRealityCheck: Decodable, Hashable, Sendable {
    var level: String = ""
    var timeEstimate: String = ""
    var budgetEstimate: String = ""
    var beginnerFriendly: Bool = false
    var note: String?

    enum CodingKeys: String, CodingKey { case level, timeEstimate, budgetEstimate, beginnerFriendly, note }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        level = try c.decodeIfPresent(String.self, forKey: .level) ?? ""
        timeEstimate = try c.decodeIfPresent(String.self, forKey: .timeEstimate) ?? ""
        budgetEstimate = try c.decodeIfPresent(String.self, forKey: .budgetEstimate) ?? ""
        beginnerFriendly = try c.decodeIfPresent(Bool.self, forKey: .beginnerFriendly) ?? false
        note = try c.decodeIfPresent(String.self, forKey: .note)
    }
}

struct MediaGuidanceStep: Decodable, Hashable, Sendable, Identifiable {
    var step: Int = 0
    var phase: String = ""
    var title: String = ""
    var description: String = ""
    var category: String = ""

    var id: String { "\(step)-\(title)" }

    enum CodingKeys: String, CodingKey { case step, phase, title, description, category }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        step = try c.decodeIfPresent(Int.self, forKey: .step) ?? 0
        phase = try c.decodeIfPresent(String.self, forKey: .phase) ?? ""
        title = try c.decodeIfPresent(String.self, forKey: .title) ?? ""
        description = try c.decodeIfPresent(String.self, forKey: .description) ?? ""
        category = try c.decodeIfPresent(String.self, forKey: .category) ?? ""
    }

    static let phaseOrder = ["Start here", "Next steps", "Go deeper"]
}

struct MediaAnalysisTool: Decodable, Hashable, Sendable, Identifiable {
    let id: String
    var name: String = ""
    var category: String?
    var description: String?
    var logoUrl: String?
    var website: String?

    enum CodingKeys: String, CodingKey {
        case id, name, category, description
        case logoUrl = "logo_url"
        case website
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        category = try c.decodeIfPresent(String.self, forKey: .category)
        description = try c.decodeIfPresent(String.self, forKey: .description)
        logoUrl = try c.decodeIfPresent(String.self, forKey: .logoUrl)
        website = try c.decodeIfPresent(String.self, forKey: .website)
    }
}

struct MediaUsageRemaining: Decodable, Hashable, Sendable {
    var videos: Int = 0
    var images: Int = 0

    enum CodingKeys: String, CodingKey { case videos, images }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        videos = try c.decodeIfPresent(Int.self, forKey: .videos) ?? 0
        images = try c.decodeIfPresent(Int.self, forKey: .images) ?? 0
    }
}

struct MediaAnalysisResult: Decodable, Hashable, Sendable {
    var success: Bool = true
    var aiInsight: String = ""
    var difficultyRealityCheck: DifficultyRealityCheck?
    var guidance: [MediaGuidanceStep] = []
    var tools: [MediaAnalysisTool] = []
    var beginnerFriendlyStartingPoint: String?
    var usageRemaining: MediaUsageRemaining?
    var note: String?

    enum CodingKeys: String, CodingKey {
        case success, aiInsight, difficultyRealityCheck, guidance, tools
        case beginnerFriendlyStartingPoint, usageRemaining, note
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        success = try c.decodeIfPresent(Bool.self, forKey: .success) ?? true
        aiInsight = try c.decodeIfPresent(String.self, forKey: .aiInsight) ?? ""
        difficultyRealityCheck = try c.decodeIfPresent(DifficultyRealityCheck.self, forKey: .difficultyRealityCheck)
        guidance = try c.decodeIfPresent([MediaGuidanceStep].self, forKey: .guidance) ?? []
        tools = try c.decodeIfPresent([MediaAnalysisTool].self, forKey: .tools) ?? []
        beginnerFriendlyStartingPoint = try c.decodeIfPresent(String.self, forKey: .beginnerFriendlyStartingPoint)
        usageRemaining = try c.decodeIfPresent(MediaUsageRemaining.self, forKey: .usageRemaining)
        note = try c.decodeIfPresent(String.self, forKey: .note)
    }

    var displayTools: [MediaAnalysisTool] {
        var seen = Set<String>()
        return Array(tools.filter { seen.insert($0.id).inserted }.prefix(12))
    }

    var toolSections: [(category: String, tools: [MediaAnalysisTool])] {
        let shown = displayTools
        let category: (MediaAnalysisTool) -> String = { $0.category ?? "" }
        var order: [String] = []
        for c in guidanceByPhase.flatMap(\.steps).map(\.category) + shown.map(category)
        where !c.isEmpty && !order.contains(c) && shown.contains(where: { category($0) == c }) {
            order.append(c)
        }
        var out = order.map { c in (category: c, tools: shown.filter { category($0) == c }) }
        let rest = shown.filter { category($0).isEmpty }
        if !rest.isEmpty { out.append((category: "More tools", tools: rest)) }
        return out
    }

    var asInsightMeta: AiInsightMeta {
        AiInsightMeta(
            insight: aiInsight,
            guidance: guidanceByPhase.flatMap(\.steps).map {
                GuidanceStep(title: $0.title, body: $0.description, phase: $0.phase,
                             category: $0.category.isEmpty ? nil : $0.category)
            },
            sections: toolSections.map { InsightSection(category: $0.category, toolIds: $0.tools.map(\.id)) }
        )
    }

    var guidanceByPhase: [(phase: String, steps: [MediaGuidanceStep])] {
        let capped = Array(guidance.prefix(8))
        var groups: [String: [MediaGuidanceStep]] = [:]
        var order: [String] = []
        for s in capped {
            if groups[s.phase] == nil { order.append(s.phase) }
            groups[s.phase, default: []].append(s)
        }
        let known = MediaGuidanceStep.phaseOrder.filter { groups[$0] != nil }
        let unknown = order.filter { !MediaGuidanceStep.phaseOrder.contains($0) }
        return (known + unknown).map { ($0, (groups[$0] ?? []).sorted { $0.step < $1.step }) }
    }
}

extension Tool {
    static func fromMediaAnalysis(_ t: MediaAnalysisTool) -> Tool {
        Tool(
            id: t.id,
            ownerId: "",
            name: t.name,
            slug: t.id,
            tagline: "",
            description: t.description ?? "",
            category: t.category,
            image: t.logoUrl,
            websiteUrl: t.website,
            priceInr: 0,
            isPublished: true,
            createdAt: 0,
            publisherName: t.name,
            likes: 0,
            saves: 0
        )
    }
}
