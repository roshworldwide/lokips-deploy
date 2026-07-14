import SwiftUI

/// Lokips Services — bookable consulting/dev/registration services
/// (web `Services.tsx`). Card list → detail sheet → booking form.
struct ServicesView: View {
    @State private var selected: LokipsService?

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                ForEach(LokipsService.all) { service in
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
    }

    private func card(_ s: LokipsService) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Text(s.icon).font(.system(size: 22))
                Text(s.name).font(LokipsFont.sans(18, .bold)).foregroundStyle(.lokipsInk)
            }
            Text(s.shortDesc).font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            HStack(spacing: 6) {
                if s.price <= 0 {
                    Text("FREE").font(LokipsFont.sans(15, .bold)).foregroundStyle(.lokipsSuccess)
                } else {
                    Text(s.priceLabel).font(LokipsFont.sans(18, .bold)).foregroundStyle(.lokipsInk)
                    Text(s.priceNote).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                }
            }
            HStack(spacing: 10) {
                Button { selected = s } label: { Text("View Details") }
                    .buttonStyle(LokipsPillButtonStyle(kind: .outline, height: 44))
                Button { selected = s } label: { Text(s.ctaLabel) }
                    .buttonStyle(LokipsPillButtonStyle(kind: .filled, height: 44))
            }
            .padding(.top, 2)
        }
        .padding(16)
    }
}
