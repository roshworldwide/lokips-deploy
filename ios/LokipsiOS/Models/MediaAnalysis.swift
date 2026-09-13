import Foundation

// MARK: - Web Network media analysis (MEDIA_ANALYSIS spec)
//
// A user drops an image or a short video into Web Network and gets back the
// same Insight / Guidance / Tools shape a text search returns. Two calls:
//
//   POST /web-network/upload-media   multipart `file`  → { mediaUrl, expiresAt }
//   POST /web-network/analyze-media  { mediaUrl, mediaType, userQuery? } → MediaAnalysisResult
//
// Everything below `aiInsight` is optional on purpose. The server's Grok-only
// fallback (OpenAI down) returns `success: true` with `guidance: []`, no
// difficultyRealityCheck, and a note — a strict decoder would turn a
// degraded-but-usable answer into a client error.

/// `POST /web-network/upload-media` → the stored object and when it expires.
struct MediaUploadResponse: Decodable, Sendable {
    let mediaUrl: String
    /// Unix ms. The server deletes the object 24h after upload; an analyze
    /// call after this point is a 400 and the user must re-attach.
    let expiresAt: Int64
}

/// The kind of media, as the server names it in `mediaType`.
enum MediaKind: String, Codable, Sendable {
    case image
    case video
}

/// `difficultyRealityCheck` — honest time / skill / budget expectations.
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

/// One guidance step. `phase` is one of the three the spec names; anything
/// else the server sends is kept verbatim and rendered as its own group.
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

    /// The spec's phase order: Start here → Next steps → Go deeper. Unknown
    /// phases sort last, in the order they arrived.
    static let phaseOrder = ["Start here", "Next steps", "Go deeper"]
}

/// One matched tool. These come from the real `tools` table (the spec: "at
/// most 12 published tools from the tools table"), so `id` is a genuine tool
/// row id and tapping the card can open ToolDetailView as usual.
struct MediaAnalysisTool: Decodable, Hashable, Sendable, Identifiable {
    let id: String
    var name: String = ""
    var category: String?
    var description: String?
    var logoUrl: String?
    var website: String?

    // The wire uses snake_case for these two; HTTPClient's decoder has no key
    // strategy, so the rename is explicit.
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

/// `usageRemaining` — what the caller has left this calendar month (IST).
/// Authoritative: the client never keeps its own counter.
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

/// `POST /web-network/analyze-media` success body.
struct MediaAnalysisResult: Decodable, Hashable, Sendable {
    var success: Bool = true
    var aiInsight: String = ""
    var difficultyRealityCheck: DifficultyRealityCheck?
    var guidance: [MediaGuidanceStep] = []
    var tools: [MediaAnalysisTool] = []
    var beginnerFriendlyStartingPoint: String?
    var usageRemaining: MediaUsageRemaining?
    /// Present on the Grok-only fallback: "the full guide is temporarily
    /// unavailable". Shown to the user so an empty guidance list reads as a
    /// known degradation, not a broken screen.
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

    /// The tools to show: deduped on id (a repeated id in a ForEach traps)
    /// and held to the server's own cap of 12, so a server bug can't render
    /// a wall.
    var displayTools: [MediaAnalysisTool] {
        var seen = Set<String>()
        return Array(tools.filter { seen.insert($0.id).inserted }.prefix(12))
    }

    /// `displayTools` grouped under category headings the way a text search
    /// groups its AI-planned sections: categories the guidance names come
    /// first, in step order, then any the tools add; uncategorised tools
    /// close the list.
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

    /// The same shape a text search's structured insight arrives in, so the
    /// media result is drawn by the existing `StructuredInsightBlock` — the
    /// spec's "renders it with the existing component". Guidance keeps its
    /// phase and category; sections mirror `toolSections`.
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

    /// Guidance grouped by phase in the spec's order, each group's steps in
    /// step order. The spec caps guidance at 8; the client mirrors that so a
    /// server bug can't render a 40-step wall.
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
    /// A `Tool` the existing `AIToolCard` can render, built from a media-analysis
    /// match without a fetch.
    ///
    /// `Tool.init(from:)` lives in an extension, so the memberwise initializer
    /// survives; this factory makes the dependency explicit rather than
    /// scattering eleven positional defaults across call sites. `publisherName`
    /// is set so the card doesn't show "Unknown / @" for a real tool.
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
