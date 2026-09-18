import SwiftUI

struct ServicesView: View {
    @Environment(\.authStore) private var authStore
    @Environment(\.openURL) private var openURL

    @State private var selected: LokipsService?
    @State private var booking: LokipsService?

    private var visibleServices: [LokipsService] {
        let isCompany = authStore.user?.type == .company
        return isCompany ? LokipsService.all : LokipsService.all.filter { $0.id != "srv-2" }
    }

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                ForEach(visibleServices) { service in
                    card(service)
                    Divider().overlay(Color.lokipsBorder)
                }
            }
        }
        .background(Color.lokipsBackground)
        .navigationTitle("Services")
        .navigationBarTitleDisplayMode(.inline)
        .sheet(item: $selected) { service in
            NavigationStack { ServiceDetailView(service: service) }
        }
        .sheet(item: $booking) { service in
            NavigationStack { ServiceBookingView(service: service) }
        }
    }

    private func openService(_ s: LokipsService) {
        switch s.id {
        case "srv-1": openURL(URL(string: LokipsService.DEVELOPER_HELP_URL)!)
        case "srv-4": openURL(URL(string: LokipsService.EDUCATION_URL)!)
        default: selected = s
        }
    }

    private func primary(_ s: LokipsService) {
        switch s.id {
        case "srv-1": openURL(URL(string: LokipsService.DEVELOPER_HELP_URL)!)
        case "srv-4": openURL(URL(string: LokipsService.EDUCATION_URL)!)
        default:
            Task { await Analytics.shared.track(.devhelpBookingStarted) }
            booking = s
        }
    }

    private func card(_ s: LokipsService) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Text(s.icon).font(.system(size: 22))
                Text(s.name).font(LokipsFont.sans(18, .bold)).foregroundStyle(.lokipsInk)
            }
            Text(s.shortDesc).font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            HStack(alignment: .lastTextBaseline, spacing: 6) {
                if s.price <= 0 {
                    Text("FREE").font(LokipsFont.sans(15, .bold)).foregroundStyle(.lokipsSuccess)
                } else {
                    Text(s.priceLabel).font(LokipsFont.sans(18, .bold)).foregroundStyle(.lokipsInk)
                    Text(s.priceNote).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                }
            }
            HStack(spacing: 10) {
                Button { openService(s) } label: { Text("View Details") }
                    .buttonStyle(LokipsPillButtonStyle(kind: .outline, height: 44))
                Button { primary(s) } label: { Text(s.ctaLabel) }
                    .buttonStyle(LokipsPillButtonStyle(kind: .filled, height: 44))
            }
            .padding(.top, 2)
        }
        .padding(16)
        .contentShape(Rectangle())
        .onTapGesture { openService(s) }
    }
}
