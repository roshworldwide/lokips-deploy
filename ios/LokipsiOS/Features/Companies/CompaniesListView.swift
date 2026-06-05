import SwiftUI

/// User's owned companies. Tap → CompanyProfileView. Toolbar + → Create.
/// Backend has no global companies-browse endpoint; this scope is
/// intentionally "yours" only.
struct CompaniesListView: View {
    @Binding var path: NavigationPath

    @State private var companies: [Company] = []
    @State private var isLoading = false
    @State private var error: APIError?

    private let service = CompanyService()

    var body: some View {
        Group {
            if isLoading && companies.isEmpty {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if companies.isEmpty {
                EmptyStateView(
                    systemImage: "building.2",
                    title: "No companies yet",
                    message: "Create your company profile to surface it to clients and collaborators.",
                    action: ("Create company", { path.append(MoreRoute.createCompany) })
                )
            } else {
                List {
                    Section("Your companies (\(companies.count))") {
                        ForEach(companies) { company in
                            Button { path.append(MoreRoute.company(company.id)) } label: {
                                row(for: company)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .listStyle(.insetGrouped)
            }
        }
        .navigationTitle("Companies")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { path.append(MoreRoute.createCompany) } label: {
                    Image(systemName: "plus.app")
                }
            }
        }
        .task { await load() }
        .refreshable { await load() }
    }

    private func row(for company: Company) -> some View {
        HStack(alignment: .top, spacing: 12) {
            UserAvatar(name: company.name, imageURL: company.avatar, size: 44)
            VStack(alignment: .leading, spacing: 3) {
                Text(company.name).font(.system(size: 15, weight: .semibold))
                if let tagline = company.tagline, !tagline.isEmpty {
                    Text(tagline)
                        .font(.system(size: 13))
                        .foregroundStyle(.secondary)
                        .lineLimit(2)
                }
                HStack(spacing: 10) {
                    if let industry = company.industry, !industry.isEmpty {
                        Text(industry).font(.system(size: 11)).foregroundStyle(.secondary)
                    }
                    if let city = company.city, !city.isEmpty {
                        Label(city, systemImage: "mappin")
                            .font(.system(size: 11))
                            .foregroundStyle(.secondary)
                    }
                }
            }
            Spacer()
        }
    }

    private func load() async {
        isLoading = companies.isEmpty
        defer { isLoading = false }
        do {
            companies = try await service.mine()
        } catch let err as APIError {
            error = err
        } catch {}
    }
}
