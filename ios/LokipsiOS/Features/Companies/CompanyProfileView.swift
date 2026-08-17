import SwiftUI

/// Public company profile. Owner-aware — shows Edit when viewer is the
/// owner, else just the read-only data.
struct CompanyProfileView: View {
    let companyId: String
    @Binding var path: NavigationPath

    @Environment(\.authStore) private var authStore

    @State private var company: Company?
    @State private var isLoading = false
    @State private var showEdit = false
    @State private var error: APIError?

    private let service = CompanyService()

    var body: some View {
        Group {
            if let company {
                ScrollView { content(company) }
            } else if isLoading {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                EmptyStateView(
                    systemImage: "building.2",
                    title: "Couldn't load company",
                    message: error?.errorDescription
                )
            }
        }
        .navigationTitle(company?.name ?? "Company")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if company?.ownerId == authStore.user?.id {
                    Button { showEdit = true } label: { Text("Edit") }
                }
            }
        }
        .task { await load() }
        .sheet(isPresented: $showEdit) {
            if let company {
                NavigationStack {
                    EditCompanyView(company: company) { updated in
                        self.company = updated
                        showEdit = false
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func content(_ company: Company) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ZStack(alignment: .bottomLeading) {
                if let banner = company.banner, let url = URL(string: banner) {
                    CachedImage(url: url) { phase in
                        if case .success(let img) = phase { img.resizable().scaledToFill() }
                        else { Color.lokipsHover }
                    }
                } else {
                    LinearGradient(colors: [.purple.opacity(0.2), .blue.opacity(0.2)],
                                   startPoint: .topLeading, endPoint: .bottomTrailing)
                }
            }
            .frame(height: 140)
            .clipped()

            UserAvatar(name: company.name, imageURL: company.avatar, size: 72)
                .overlay(Circle().stroke(Color(.systemBackground), lineWidth: 4))
                .padding(.leading, 16)
                .offset(y: -36)
                .padding(.bottom, -36)

            VStack(alignment: .leading, spacing: 6) {
                Text(company.name).font(LokipsFont.sans(22, .bold))
                if let tagline = company.tagline, !tagline.isEmpty {
                    Text(tagline).font(.system(size: 15)).foregroundStyle(.lokipsMuted)
                }
                metadataRow(company)
                if !company.description.isEmpty {
                    Divider().padding(.vertical, 8)
                    Text("About").font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsMuted)
                    Text(company.description).font(LokipsFont.sans(15))
                }
                detailsList(company)
            }
            .padding(.horizontal, 16)
            .padding(.top, 8)
        }
        .padding(.bottom, 24)
    }

    private func metadataRow(_ c: Company) -> some View {
        HStack(spacing: 12) {
            if let industry = c.industry, !industry.isEmpty {
                Label(industry, systemImage: "building.2.fill")
                    .font(.system(size: 13)).foregroundStyle(.lokipsMuted)
            }
            if let size = c.size, !size.isEmpty {
                Label(size, systemImage: "person.3.fill")
                    .font(.system(size: 13)).foregroundStyle(.lokipsMuted)
            }
            if let city = c.city, !city.isEmpty {
                Label(city, systemImage: "mappin.and.ellipse")
                    .font(.system(size: 13)).foregroundStyle(.lokipsMuted)
            }
        }
        .padding(.top, 4)
    }

    @ViewBuilder
    private func detailsList(_ c: Company) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if let website = c.website, !website.isEmpty {
                Label(website, systemImage: "globe")
                    .font(.system(size: 14))
                    .foregroundStyle(.lokipsBlue)
            }
            if let address = c.address, !address.isEmpty {
                Label(address, systemImage: "mappin")
                    .font(.system(size: 14))
                    .foregroundStyle(.lokipsMuted)
            }
        }
        .padding(.top, 12)
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        do {
            company = try await service.fetch(companyId)
        } catch let err as APIError {
            error = err
        } catch {}
    }
}
