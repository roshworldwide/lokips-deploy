import Foundation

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
        /// Optional: servers before the bot-free analytics change omit it.
        var totalReplies: Int?
    }

    struct TopPost: Decodable, Identifiable, Hashable, Sendable {
        let id: String
        let content: String
        let likes: Int
        let impressions: Int
        var replies: Int?
        var reposts: Int?
    }
}

extension AnalyticsDashboard.Overview {
    /// Likes + replies + reposts as the server counts them, bots excluded.
    /// Nil when the server didn't send `totalReplies`, so the screen shows a
    /// dash rather than a total that silently leaves replies out.
    var totalEngagement: Int? {
        guard let totalReplies else { return nil }
        return totalLikes + totalReplies + totalReposts
    }

    /// Engagement as a percentage of impressions; 0 with no impressions.
    var engagementRate: Double? {
        guard let totalEngagement else { return nil }
        return totalImpressions > 0 ? Double(totalEngagement) * 100 / Double(totalImpressions) : 0
    }
}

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
