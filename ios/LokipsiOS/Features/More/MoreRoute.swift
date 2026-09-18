import Foundation

enum MoreRoute: Hashable {
    case clubs
    case club(String)
    case clubAdmin(String)

    case tools
    case tool(String)
    case publishTool
    case innovation
    case companies
    case company(String)
    case createCompany

    case ads
    case createAd
    case premium
    case revenueAnalytics

    case payouts
    case banking
    case saved
    case settings(section: String? = nil)
    case support

    case services

    case videos

    case manageProjects
    case editTool(String)
    case collaboration(String)

    case analyticsPro

    case helpCentre

    case profileViews(String)
}
