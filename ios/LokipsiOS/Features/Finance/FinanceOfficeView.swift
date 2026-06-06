import SwiftUI

/// Finance Office — funding-listings marketplace (web `FinanceOffice.tsx`).
/// Browse/search/filter listings, open a detail, post a listing, see My Listings.
struct FinanceOfficeView: View {
    @Binding var path: NavigationPath
    @Environment(\.authStore) private var authStore

    /// When true, shows only the signed-in user's listings ("My Listings").
    var mineOnly: Bool = false

    @State private var listings: [FundListing] = []
    @State private var query: String = ""
    @State private var filter: String = "All"
    @State private var isLoading = false
    @State private var showCreate = false

    private let service = FundingService()
    private let filters = ["All", "Equity", "Debt", "Pre-Seed", "Seed", "Series A", "Series B+", "Revenue Based", "Convertible Note"]

    var body: some View {
        VStack(spacing: 0) {
            if !mineOnly {
                searchBar
                filterChips
                Divider().overlay(Color.lokipsBorder)
            }
            content
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .frame(maxHeight: .infinity, alignment: .top)
        .background(Color.lokipsBackground)
        .overlay(alignment: .bottomTrailing) { if !mineOnly { createFAB } }
        .navigationTitle(mineOnly ? "My Listings" : "Finance Office")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if !mineOnly {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("My Listings") { path.append(MoreRoute.myFundListings) }
                        .font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsBlue)
                }
            }
        }
        .task { await load() }
        .refreshable { await load() }
        .sheet(isPresented: $showCreate) {
            NavigationStack { CreateFundingView { Task { await load() } } }
        }
    }

    private var searchBar: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(.lokipsMuted)
            TextField("Search startups, companies, industries", text: $query)
                .font(LokipsFont.sans(15)).foregroundStyle(.lokipsInk)
                .textInputAutocapitalization(.never).autocorrectionDisabled()
        }
        .padding(.horizontal, 14).padding(.vertical, 11)
        .background(Color.lokipsHover).clipShape(Capsule())
        .padding(.horizontal, 16).padding(.vertical, 8)
    }

    private var filterChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(filters, id: \.self) { f in
                    let sel = filter == f
                    Button { filter = f } label: {
                        Text(f).font(LokipsFont.sans(13, .semibold))
                            .padding(.horizontal, 14).padding(.vertical, 8)
                            .foregroundStyle(sel ? .white : Color.lokipsInk)
                            .background(sel ? Color.lokipsBlue : Color.lokipsHover)
                            .clipShape(Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 16).padding(.bottom, 8)
        }
    }

    @ViewBuilder
    private var content: some View {
        if isLoading && listings.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if filtered.isEmpty {
            EmptyStateView(
                systemImage: "indianrupeesign.circle",
                title: "No listings found",
                message: mineOnly ? "Post a listing to raise funds." : "Be the first to raise funds!",
                action: mineOnly ? nil : ("Post a listing", { showCreate = true })
            )
            .padding(.top, 40)
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(filtered) { listing in
                        Button { path.append(MoreRoute.fundListing(listing.id)) } label: {
                            card(listing)
                        }
                        .buttonStyle(.plain)
                        Divider().overlay(Color.lokipsBorder)
                    }
                }
            }
        }
    }

    private func card(_ l: FundListing) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 10) {
                UserAvatar(name: l.publisherName ?? l.companyName, imageURL: l.publisherAvatar, size: 36)
                VStack(alignment: .leading, spacing: 1) {
                    Text(l.companyName).font(LokipsFont.sans(16, .bold)).foregroundStyle(.lokipsInk).lineLimit(1)
                    Text("@\(l.publisherHandle ?? "") · \(RelativeTime.short(fromUnixMs: l.createdAt))")
                        .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted).lineLimit(1)
                }
                Spacer()
            }
            if let tagline = l.tagline, !tagline.isEmpty {
                Text(tagline).font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted).lineLimit(2)
            } else if !l.description.isEmpty {
                Text(l.description).font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted).lineLimit(2)
            }
            HStack(spacing: 8) {
                badge(l.fundingType, color: l.fundingType.lowercased() == "debt" ? .orange : .lokipsSuccess)
                if let stage = l.fundingStage, !stage.isEmpty { badge(stage, color: .lokipsBlue) }
                if !l.fundingAmount.isEmpty {
                    Text(l.fundingAmount).font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsInk)
                }
                Spacer()
                Text("View Details →").font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsBlue)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
    }

    private func badge(_ text: String, color: Color) -> some View {
        Text(text)
            .font(LokipsFont.sans(11, .semibold)).foregroundStyle(color)
            .padding(.horizontal, 8).padding(.vertical, 3)
            .background(color.opacity(0.12)).clipShape(Capsule())
    }

    private var createFAB: some View {
        Button { showCreate = true } label: {
            Image(systemName: "plus").font(.system(size: 24, weight: .semibold)).foregroundStyle(.white)
                .frame(width: 56, height: 56).background(Color.lokipsBlue).clipShape(Circle())
                .shadow(color: .black.opacity(0.2), radius: 6, y: 2)
        }
        .padding(.trailing, 18).padding(.bottom, 18)
    }

    private var filtered: [FundListing] {
        listings.filter { l in
            let q = query.trimmingCharacters(in: .whitespaces).lowercased()
            let matchesQuery = q.isEmpty
                || l.companyName.lowercased().contains(q)
                || l.description.lowercased().contains(q)
                || (l.industry ?? "").lowercased().contains(q)
                || l.tags.contains { $0.lowercased().contains(q) }
            let f = filter.lowercased()
            let matchesFilter = filter == "All"
                || l.fundingType.lowercased().contains(f)
                || (l.fundingStage ?? "").lowercased().contains(f)
                || l.tags.contains { $0.lowercased().contains(f) }
            return matchesQuery && matchesFilter
        }
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        listings = (try? await service.listings(publisherId: mineOnly ? authStore.user?.id : nil)) ?? []
    }
}
