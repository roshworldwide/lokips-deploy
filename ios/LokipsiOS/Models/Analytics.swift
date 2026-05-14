import Foundation

/// `GET /analytics/dashboard`.
struct AnalyticsDashboard: Decodable, Sendable {
    let overview: Overview
    let topPosts: [TopPost]

    struct Overview: Decodable, Hashable, Sendable {
        let totalPosts: Int
        let totalLikes: Int
        let totalReposts: Int
        let totalImpressions: Int
        let totalFollowers: Int
        let totalTools: Int
        let profileViews: Int
    }

    struct TopPost: Decodable, Identifiable, Hashable, Sendable {
        let id: String
        let content: String
        let likes: Int
        let impressions: Int
    }
}

/// `GET /analytics/revenue`.
/// Backend's revenue rate: 0.15 per post impression + 0.50 per ad impression.
struct RevenueSummary: Decodable, Sendable {
    let posts: ImpressionsBlock
    let ads: ImpressionsBlock
    let total: Total

    struct ImpressionsBlock: Decodable, Hashable, Sendable {
        let impressions: Int
    }
    struct Total: Decodable, Hashable, Sendable {
        let estimatedInr: Double
    }
}
