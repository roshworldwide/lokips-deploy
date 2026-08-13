import Foundation

/// Navigation destinations for the Profile tab's "More" surface. The Profile
/// tab's NavigationStack registers `navigationDestination(for: MoreRoute.self)`
/// and routes to the appropriate view.
///
/// Why this lives in its own file: it's a closed enum shared by ~10 views
/// (Clubs, Work, Tools, etc.), and Profile/MainTabView would otherwise get
/// crowded.
enum MoreRoute: Hashable {
    // Clubs
    case clubs
    case club(String)
    case clubAdmin(String)

    // Jobs / Work
    case jobs
    case job(String)
    case postJob
    case jobApplications(String)
    case jobCredits

    // P6+ (declared up front so call sites can reference them; views land
    // in their phase).
    case tools
    case tool(String)
    case publishTool
    case innovation
    case companies
    case company(String)
    case createCompany

    // P7
    case ads
    case createAd
    case premium
    case revenueAnalytics

    // P8
    case payouts
    case banking
    case saved
    /// `section` deep-links straight to a Settings category (e.g. "blocked"),
    /// mirroring Android's `SettingsRoute(section: String?)`.
    case settings(section: String? = nil)
    case support

    // Services (bookable consulting/dev services)
    case services

    // Videos / Reels
    case videos

    // Manage Projects (tool/collaboration/version management)
    case manageProjects
    case editTool(String)
    case collaboration(String)

    // Analytics Pro dashboard (Android `AnalyticsProRoute` — drawer "Dashboard")
    case analyticsPro

    // Help Centre FAQ (Android `HelpCentreRoute`)
    case helpCentre

    // Profile views (who viewed your profile)
    case profileViews(String)
}
