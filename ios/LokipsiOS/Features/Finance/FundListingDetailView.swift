import SwiftUI

/// Funding-listing detail (web `ListingDetailPage`). Metrics grid + description
/// + "I'm Interested — Contact Founder".
struct FundListingDetailView: View {
    let id: String
    @Binding var path: NavigationPath
    @Environment(\.authStore) private var authStore

    @State private var listing: FundListing?
    @State private var isInterested = false
    @State private var showContact = false
    @State private var contactMessage = ""

    private let service = FundingService()

    var body: some View {
        ScrollView {
            if let l = listing {
                VStack(alignment: .leading, spacing: 16) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(l.companyName).font(LokipsFont.sans(24, .bold)).foregroundStyle(.lokipsInk)
                        if let tagline = l.tagline, !tagline.isEmpty {
                            Text(tagline).font(LokipsFont.sans(15)).foregroundStyle(.lokipsMuted)
                        }
                    }

                    HStack(spacing: 10) {
                        UserAvatar(name: l.publisherName ?? l.companyName, imageURL: l.publisherAvatar, size: 40)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(l.publisherName ?? "Founder").font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                            Text("@\(l.publisherHandle ?? "") · Posted \(RelativeTime.short(fromUnixMs: l.createdAt)) ago")
                                .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                        }
                        Spacer()
                    }

                    metricsGrid(l)

                    if !l.tags.isEmpty {
                        FlowLayout(spacing: 8) {
                            ForEach(l.tags, id: \.self) { t in
                                Text(t).font(LokipsFont.sans(12, .medium)).foregroundStyle(.lokipsBlue)
                                    .padding(.horizontal, 10).padding(.vertical, 4)
                                    .background(Color.lokipsBlue.opacity(0.1)).clipShape(Capsule())
                            }
                        }
                    }

                    if !l.description.isEmpty {
                        VStack(alignment: .leading, spacing: 6) {
                            Text("About the Business").font(LokipsFont.sans(16, .bold)).foregroundStyle(.lokipsInk)
                            Text(l.description).font(LokipsFont.sans(15)).foregroundStyle(.lokipsInk)
                        }
                    }

                    if let address = l.address, !address.isEmpty {
                        Label(address, systemImage: "mappin.and.ellipse")
                            .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                    }

                    linksBox(l)

                    if l.publisherId != authStore.user?.id {
                        Button { Task { await markInterest() } } label: {
                            Text(isInterested ? "Interest sent ✓" : "I'm Interested — Contact Founder")
                        }
                        .buttonStyle(LokipsPillButtonStyle(kind: .filled, isEnabled: !isInterested))
                        .disabled(isInterested)
                        .padding(.top, 8)
                    }
                }
                .padding(20)
            } else {
                ProgressView().padding(60).frame(maxWidth: .infinity)
            }
        }
        .background(Color.lokipsBackground)
        .navigationTitle("Funding Details")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .alert("Founder contact", isPresented: $showContact) {
            Button("OK", role: .cancel) {}
        } message: { Text(contactMessage) }
    }

    private func metricsGrid(_ l: FundListing) -> some View {
        let rows: [(String, String, String)] = [
            ("💰", "Funding Type", l.fundingType),
            ("🎯", "Seeking", l.fundingAmount),
            ("📊", "Stage", l.fundingStage ?? ""),
            ("🚀", "Business Stage", l.businessStage),
            ("💵", "Revenue/Year", l.revenue ?? ""),
            ("📈", "EBITDA", l.ebitda ?? ""),
            ("🏷️", "Valuation", l.valuation ?? ""),
            ("👥", "Team Size", l.teamSize ?? ""),
            ("🏛️", "Directors", l.numberOfDirectors ?? ""),
            ("📅", "Founded", l.foundedYear ?? ""),
        ].filter { !$0.2.isEmpty }
        return LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
            ForEach(rows, id: \.1) { row in
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(row.0) \(row.1)").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                    Text(row.2).font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(12).lokipsCard(padding: 0).padding(12)
            }
        }
    }

    @ViewBuilder
    private func linksBox(_ l: FundListing) -> some View {
        let links: [(String, String)] = [
            ("🌐 Website", l.website ?? ""),
            ("📑 Pitch Deck", l.pitchDeck ?? ""),
            ("📧 Email", l.contactEmail ?? ""),
            ("📱 Phone", l.contactPhone ?? ""),
        ].filter { !$0.1.isEmpty }
        if !links.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                ForEach(links, id: \.0) { link in
                    HStack {
                        Text(link.0).font(LokipsFont.sans(14, .medium)).foregroundStyle(.lokipsInk)
                        Spacer()
                        Text(link.1).font(LokipsFont.sans(13)).foregroundStyle(.lokipsBlue).lineLimit(1)
                    }
                }
            }
            .padding(14).background(Color.lokipsHover).clipShape(RoundedRectangle(cornerRadius: 12))
        }
    }

    private func load() async {
        listing = try? await service.listing(id)
        isInterested = listing?.isInterested ?? false
    }

    private func markInterest() async {
        do {
            try await service.markInterest(id)
            isInterested = true
            let l = listing
            var parts: [String] = []
            if let e = l?.contactEmail, !e.isEmpty { parts.append("Email: \(e)") }
            if let ph = l?.contactPhone, !ph.isEmpty { parts.append("Phone: \(ph)") }
            contactMessage = parts.isEmpty
                ? "The founder has been notified of your interest."
                : "The founder has been notified. Reach out:\n" + parts.joined(separator: "\n")
            showContact = true
        } catch {
            ToastCenter.shared.show("Couldn't send interest. Try again.", systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }
}
