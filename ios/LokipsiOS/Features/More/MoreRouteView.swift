import SwiftUI

/// Renders the destination for a `MoreRoute`, given the navigation path it lives
/// on. Shared so the home (feed) stack and the profile stack can both navigate
/// to any drawer/menu destination — and "back" returns to wherever you came
/// from rather than always landing on Profile.
struct MoreRouteView: View {
    let route: MoreRoute
    @Binding var path: NavigationPath

    var body: some View {
        switch route {
        case .clubs:            ClubsListView(path: $path)
        case .club(let id):     ClubDetailView(clubId: id, path: $path)
        case .clubAdmin(let id): ClubAdminView(clubId: id)

        case .jobs:             JobsListView(path: $path)
        case .job(let id):      JobDetailView(jobId: id, path: $path)
        case .postJob:          PostJobView()
        case .jobApplications(let id): JobApplicationsView(jobId: id, path: $path)
        case .jobCredits:       JobCreditsView()

        case .tools:            ToolsListView(path: $path)
        case .tool(let id):     ToolDetailView(toolId: id, path: $path)
        case .publishTool:      PublishToolView()
        case .innovation:       InnovationView(path: $path)
        case .companies:        CompaniesListView(path: $path)
        case .company(let id):  CompanyProfileView(companyId: id, path: $path)
        case .createCompany:
            CreateCompanyView { created in
                path.removeLast()
                path.append(MoreRoute.company(created.id))
            }

        case .ads:              AdsOfficeView(path: $path)
        case .createAd:
            CampaignWizardView { _ in
                path.removeLast()
                path.append(MoreRoute.ads)
            }
        case .premium:          PremiumView()
        case .revenueAnalytics: RevenueAnalyticsView(path: $path)
        case .payouts:          PayoutsView(path: $path)
        case .banking:          BankingDetailsView()

        case .saved:    SavedView(path: $path)
        case .settings: SettingsView()
        case .support:  SupportView()

        case .financeOffice:       FinanceOfficeView(path: $path)
        case .fundListing(let id): FundListingDetailView(id: id, path: $path)
        case .createFunding:       CreateFundingView()
        case .myFundListings:      FinanceOfficeView(path: $path, mineOnly: true)

        case .services:            ServicesView()
        case .videos:              VideosView(path: $path)
        case .manageProjects:      ManageProjectsView(path: $path)
        case .profileViews(let id): ProfileViewsView(userId: id, path: $path)
        }
    }
}
