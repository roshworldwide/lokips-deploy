import SwiftUI

/// Service detail (web modal) — header, tagline, response time, description,
/// and a Book/Apply CTA → booking form.
struct ServiceDetailView: View {
    let service: LokipsService
    @Environment(\.dismiss) private var dismiss
    @State private var showBooking = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 10) {
                    Text(service.icon).font(.system(size: 40))
                    VStack(alignment: .leading, spacing: 2) {
                        Text(service.name).font(LokipsFont.sans(22, .bold)).foregroundStyle(.lokipsInk)
                        if !service.tagline.isEmpty {
                            Text(service.tagline).font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                        }
                    }
                }

                HStack(spacing: 12) {
                    Label(service.priceLabel == "FREE" ? "Free · \(service.priceNote)" : "\(service.priceLabel) \(service.priceNote)",
                          systemImage: "indianrupeesign.circle")
                        .font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
                }
                Label(service.responseTime, systemImage: "clock")
                    .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)

                Divider().overlay(Color.lokipsBorder)

                Text(service.shortDesc).font(LokipsFont.sans(15)).foregroundStyle(.lokipsInk)

                Text("How it works")
                    .font(LokipsFont.sans(16, .bold)).foregroundStyle(.lokipsInk).padding(.top, 4)
                ForEach(["Submit your details below", "Our team reviews and reaches out (\(service.responseTime.lowercased()))", "You get the service — pay securely with the expert"], id: \.self) { step in
                    HStack(alignment: .top, spacing: 8) {
                        Image(systemName: "checkmark").font(.system(size: 12, weight: .bold)).foregroundStyle(.lokipsBlue)
                        Text(step).font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                    }
                }
            }
            .padding(20)
        }
        .background(Color.lokipsBackground)
        .navigationTitle("Service")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button { dismiss() } label: { Image(systemName: "xmark").foregroundStyle(.lokipsInk) }
            }
        }
        .safeAreaInset(edge: .bottom) {
            Button { showBooking = true } label: { Text(service.price <= 0 ? "Get Started" : "Book Now") }
                .buttonStyle(LokipsPillButtonStyle(kind: .filled))
                .padding(.horizontal, 20).padding(.vertical, 10)
                .background(Color.lokipsBackground)
        }
        .sheet(isPresented: $showBooking) {
            NavigationStack { ServiceBookingView(service: service) { dismiss() } }
        }
    }
}

/// Booking form (common fields). Physical service → booked here, paid on contact.
struct ServiceBookingView: View {
    let service: LokipsService
    var onBooked: () -> Void = {}
    @Environment(\.dismiss) private var dismiss
    @Environment(\.authStore) private var authStore

    @State private var name = ""
    @State private var phone = ""
    @State private var city = ""
    @State private var stateRegion = ""
    @State private var details = ""
    @State private var isSubmitting = false

    private let service_ = ServicesService()

    var body: some View {
        Form {
            Section("Your details") {
                TextField("Full name", text: $name)
                TextField("Phone", text: $phone).keyboardType(.phonePad)
                TextField("City", text: $city)
                TextField("State", text: $stateRegion)
            }
            Section("Tell us more") {
                TextField("What do you need help with?", text: $details, axis: .vertical).lineLimit(3...6)
            }
            Section {
                Text(service.price <= 0
                     ? "Free — \(service.priceNote). \(service.responseTime)."
                     : "\(service.priceLabel) \(service.priceNote) · paid securely with the expert. \(service.responseTime).")
                    .font(.footnote).foregroundStyle(.lokipsMuted)
            }
        }
        .navigationTitle(service.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) { Button("Cancel") { dismiss() } }
            ToolbarItem(placement: .topBarTrailing) {
                Button { Task { await submit() } } label: {
                    if isSubmitting { ProgressView() } else { Text(service.price <= 0 ? "Apply" : "Request").bold() }
                }
                .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty || isSubmitting)
            }
        }
        .task { name = authStore.user?.name ?? "" }
    }

    private func submit() async {
        isSubmitting = true
        defer { isSubmitting = false }
        let form = ["name": name, "phone": phone, "city": city, "state": stateRegion, "details": details]
        do {
            try await service_.book(serviceId: service.id, form: form)
            ToastCenter.shared.show("Booking requested — we'll reach out.", systemImage: "checkmark.circle.fill", tint: .green)
            dismiss()
            onBooked()
        } catch {
            ToastCenter.shared.show("Couldn't submit. Try again.", systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }
}
