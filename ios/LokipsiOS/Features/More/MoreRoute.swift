import Foundation

enum MoreRoute: Hashable {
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

extension MoreRoute {
    /// The routes the menu and the tests care about. Not `CaseIterable`:
    /// some cases carry values.
    static let allCasesForTest: [MoreRoute] = [
        .videos, .tools, .saved, .premium, .services, .ads, .analyticsPro,
        .revenueAnalytics, .helpCentre,
    ]
}
