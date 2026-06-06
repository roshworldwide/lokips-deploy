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

/// Service-aware booking form (web has a bespoke form per service). One adaptive
/// form keyed on the service's category collects the fields the web collects.
/// Physical service → booked here, paid on contact.
struct ServiceBookingView: View {
    let service: LokipsService
    var onBooked: () -> Void = {}
    @Environment(\.dismiss) private var dismiss
    @Environment(\.authStore) private var authStore

    @State private var name = ""
    @State private var phone = ""
    @State private var legalName = ""
    @State private var city = ""
    @State private var stateRegion = ServiceForms.states[0]
    @State private var pincode = ""
    @State private var industry = ServiceForms.industries[0]
    @State private var directors = ""
    @State private var currentCompany = ""
    @State private var appliedCompany = ""
    @State private var jobType = ServiceForms.jobTypes[0]
    @State private var details = ""
    @State private var isSubmitting = false

    private let service_ = ServicesService()

    private var cat: String { service.category }

    var body: some View {
        Form {
            Section("Your details") {
                TextField("Full name", text: $name)
                TextField("Phone", text: $phone).keyboardType(.phonePad)
            }

            if cat == "Registration" {
                Section("Company") {
                    TextField("Company name", text: $legalName)
                    TextField("Number of directors", text: $directors).keyboardType(.numberPad)
                    statePicker
                    TextField("City", text: $city)
                    TextField("Pincode", text: $pincode).keyboardType(.numberPad)
                }
            } else if cat == "Consultation" || cat == "Courses" {
                Section("About your venture") {
                    TextField("Legal / business name", text: $legalName)
                    industryPicker
                    TextField("Number of directors / founders", text: $directors).keyboardType(.numberPad)
                    statePicker
                    TextField("City", text: $city)
                }
            } else if cat == "Interview" {
                Section("Interview context") {
                    TextField("Current company", text: $currentCompany)
                    TextField("Company you're applying to", text: $appliedCompany)
                    jobTypePicker
                }
            } else if cat == "Development" {
                Section("Project") {
                    industryPicker
                    statePicker
                }
            }

            Section("Tell us more") {
                TextField(detailsPrompt, text: $details, axis: .vertical).lineLimit(3...6)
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

    private var detailsPrompt: String {
        switch cat {
        case "Development": return "Describe your project + tech preferences"
        case "Interview": return "Role, level, and what you want to focus on"
        default: return "What do you need help with?"
        }
    }

    private var statePicker: some View {
        Picker("State", selection: $stateRegion) { ForEach(ServiceForms.states, id: \.self) { Text($0) } }
    }
    private var industryPicker: some View {
        Picker("Industry", selection: $industry) { ForEach(ServiceForms.industries, id: \.self) { Text($0) } }
    }
    private var jobTypePicker: some View {
        Picker("Job type", selection: $jobType) { ForEach(ServiceForms.jobTypes, id: \.self) { Text($0) } }
    }

    private func submit() async {
        isSubmitting = true
        defer { isSubmitting = false }
        var form = ["name": name, "phone": phone, "details": details]
        switch cat {
        case "Registration":
            form["companyName"] = legalName; form["directors"] = directors
            form["state"] = stateRegion; form["city"] = city; form["pincode"] = pincode
        case "Consultation", "Courses":
            form["legalName"] = legalName; form["industry"] = industry
            form["directors"] = directors; form["state"] = stateRegion; form["city"] = city
        case "Interview":
            form["currentCompany"] = currentCompany; form["appliedCompany"] = appliedCompany; form["jobType"] = jobType
        case "Development":
            form["industry"] = industry; form["state"] = stateRegion
        default: break
        }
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

/// Static option lists for service booking forms (mirror the web pickers).
enum ServiceForms {
    static let states = ["Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Delhi", "Jammu & Kashmir", "Ladakh", "Puducherry", "Chandigarh", "Andaman & Nicobar", "Dadra & Nagar Haveli", "Lakshadweep"]
    static let industries = ["AgriTech", "AI / ML", "Automotive", "CleanTech", "E-commerce", "EdTech", "FinTech", "Gaming", "Hardware", "HealthTech", "Logistics", "Media", "Real Estate", "Retail", "SaaS", "Social", "Travel", "Web3", "Other"]
    static let jobTypes = ["Full-Time (On-site)", "Full-Time (Hybrid)", "Full-Time (Remote)", "Part-Time", "Contract", "Freelance", "Internship", "Apprenticeship"]
}
