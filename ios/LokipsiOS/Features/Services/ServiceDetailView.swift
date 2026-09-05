import SwiftUI
import UniformTypeIdentifiers

/// Service detail — mirror of web `ServiceDetailPage` / Android
/// `ServiceDetailScreen`. Scrollable marketing layout (hero, problem/solution,
/// stats, what's included, Others-vs-Lokips comparison, numbered How-It-Works
/// steps, trust signals) with a pinned bottom Book/Get-Started CTA opening the
/// booking sheet.
///
/// srv-4 ("AI for Everyone") never reaches this screen — every entry point in
/// `ServicesView` redirects to the external education site instead (so the
/// Android `AiForEveryoneSection` has no reachable iOS counterpart).
///
/// Real-world service (App Store 3.1.5(a)): the Book CTA + booking forms are
/// allowed and NOT gated behind `purchasesEnabled`.
struct ServiceDetailView: View {
    let service: LokipsService
    @Environment(\.dismiss) private var dismiss
    @State private var showBooking = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                hero
                Divider().overlay(Color.lokipsBorder)
                problemBlock
                solutionBlock
                statsRow
                includesBlock
                comparisonBlock
                stepsBlock
                trustSignals
            }
            .padding(.bottom, 24)
        }
        .background(Color.lokipsBackground)
        .navigationTitle(service.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button { dismiss() } label: { Image(systemName: "xmark").foregroundStyle(.lokipsInk) }
            }
        }
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 0) {
                Divider().overlay(Color.lokipsBorder)
                HStack {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(service.price <= 0 ? "FREE" : service.priceLabel)
                            .font(LokipsFont.sans(22, .bold))
                            .foregroundStyle(service.price <= 0 ? Color.lokipsSuccess : Color.lokipsInk)
                        Text(service.priceNote).font(LokipsFont.sans(11)).foregroundStyle(.lokipsMuted)
                    }
                    Spacer()
                    Button { showBooking = true } label: {
                        Text(service.price <= 0 ? "Get Started →" : "Book Now →")
                    }
                    .buttonStyle(LokipsPillButtonStyle(kind: .filled))
                    .frame(width: 180)
                }
                .padding(.horizontal, 20).padding(.vertical, 10)
                .background(Color.lokipsBackground)
            }
        }
        .sheet(isPresented: $showBooking) {
            NavigationStack { ServiceBookingView(service: service) { dismiss() } }
        }
    }

    // MARK: - Hero

    private var hero: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(service.category)
                .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                .padding(.horizontal, 12).padding(.vertical, 4)
                .background(Color.lokipsSurface).clipShape(Capsule())
            HStack(spacing: 10) {
                Text(service.icon).font(.system(size: 40))
                Text(service.name).font(LokipsFont.sans(24, .bold)).foregroundStyle(.lokipsInk)
            }
            Text(service.tagline).font(LokipsFont.sans(16)).foregroundStyle(.lokipsMuted)
            HStack(spacing: 14) {
                Text(service.price <= 0 ? "FREE" : service.priceLabel)
                    .font(LokipsFont.sans(30, .bold))
                    .foregroundStyle(service.price <= 0 ? Color.lokipsSuccess : Color.lokipsInk)
                Text(service.responseTime)
                    .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                    .padding(.horizontal, 12).padding(.vertical, 6)
                    .background(Color.lokipsSurface)
                    .clipShape(RoundedRectangle(cornerRadius: 8))
            }
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: - Sections

    @ViewBuilder
    private var problemBlock: some View {
        if let text = service.problemText {
            VStack(alignment: .leading, spacing: 12) {
                Text("THE PROBLEM")
                    .font(LokipsFont.sans(11, .semibold))
                    .foregroundStyle(Color(red: 0x9C / 255, green: 0xA3 / 255, blue: 0xAF / 255))
                Text(text).font(LokipsFont.sans(18, .bold)).foregroundStyle(.white)
            }
            .padding(20)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(red: 0x0F / 255, green: 0x14 / 255, blue: 0x19 / 255))
        }
    }

    @ViewBuilder
    private var solutionBlock: some View {
        if let text = service.solutionText {
            sectionBlock("How Lokips Solves It") {
                Text(text).font(LokipsFont.sans(16)).foregroundStyle(.lokipsInk)
            }
            Divider().overlay(Color.lokipsBorder)
        }
    }

    @ViewBuilder
    private var statsRow: some View {
        if !service.stats.isEmpty {
            HStack(alignment: .top, spacing: 0) {
                ForEach(service.stats, id: \.self) { stat in
                    VStack(spacing: 4) {
                        Text(stat.value).font(LokipsFont.sans(26, .bold)).foregroundStyle(.lokipsInk)
                        Text(stat.label)
                            .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                            .multilineTextAlignment(.center)
                    }
                    .padding(.vertical, 24).padding(.horizontal, 16)
                    .frame(maxWidth: .infinity)
                }
            }
            Divider().overlay(Color.lokipsBorder)
        }
    }

    @ViewBuilder
    private var includesBlock: some View {
        if !service.includes.isEmpty {
            sectionBlock("What's Included") {
                VStack(alignment: .leading, spacing: 12) {
                    ForEach(service.includes, id: \.self) { item in
                        HStack(alignment: .top, spacing: 12) {
                            Image(systemName: "checkmark")
                                .font(.system(size: 11, weight: .bold))
                                .foregroundStyle(.lokipsSuccess)
                                .frame(width: 24, height: 24)
                                .background(Color.lokipsSuccess.opacity(0.12))
                                .clipShape(Circle())
                            Text(item).font(LokipsFont.sans(14)).foregroundStyle(.lokipsInk)
                        }
                    }
                }
            }
            Divider().overlay(Color.lokipsBorder)
        }
    }

    @ViewBuilder
    private var comparisonBlock: some View {
        if let comp = service.comparison {
            sectionBlock("Why Lokips?") {
                VStack(spacing: 16) {
                    comparisonColumn(
                        "❌ Others", comp.others,
                        bg: Color(red: 1, green: 0xF5 / 255, blue: 0xF5 / 255),
                        text: Color(red: 0x7F / 255, green: 0x1D / 255, blue: 0x1D / 255),
                        header: Color(red: 0xDC / 255, green: 0x26 / 255, blue: 0x26 / 255)
                    )
                    comparisonColumn(
                        "✓ Lokips", comp.lokips,
                        bg: Color(red: 0xF0 / 255, green: 1, blue: 0xF4 / 255),
                        text: Color(red: 0x14 / 255, green: 0x53 / 255, blue: 0x2D / 255),
                        header: Color(red: 0x2E / 255, green: 0x7D / 255, blue: 0x32 / 255)
                    )
                }
            }
            Divider().overlay(Color.lokipsBorder)
        }
    }

    private func comparisonColumn(_ title: String, _ items: [String], bg: Color, text: Color, header: Color) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title.uppercased()).font(LokipsFont.sans(12, .bold)).foregroundStyle(header)
            ForEach(items, id: \.self) { item in
                HStack(alignment: .top, spacing: 6) {
                    Text("•").font(LokipsFont.sans(13)).foregroundStyle(text)
                    Text(item).font(LokipsFont.sans(13)).foregroundStyle(text)
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(bg)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    @ViewBuilder
    private var stepsBlock: some View {
        if !service.steps.isEmpty {
            sectionBlock("How It Works") {
                VStack(alignment: .leading, spacing: 20) {
                    ForEach(Array(service.steps.enumerated()), id: \.offset) { i, step in
                        HStack(alignment: .top, spacing: 14) {
                            Text("\(i + 1)")
                                .font(LokipsFont.sans(14, .bold))
                                .foregroundStyle(Color.lokipsBackground)
                                .frame(width: 36, height: 36)
                                .background(Color.lokipsInk)
                                .clipShape(Circle())
                            VStack(alignment: .leading, spacing: 4) {
                                Text(step.title).font(LokipsFont.sans(15, .bold)).foregroundStyle(.lokipsInk)
                                Text(step.desc).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                            }
                        }
                    }
                }
            }
            Divider().overlay(Color.lokipsBorder)
        }
    }

    private var trustSignals: some View {
        HStack(spacing: 12) {
            ForEach(["🔒 Secure Payment", "💬 24hr Support", "⭐ 4.8/5 Rating"], id: \.self) { signal in
                Text(signal)
                    .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                    .padding(.horizontal, 12).padding(.vertical, 6)
                    .background(Color.lokipsSurface)
                    .clipShape(RoundedRectangle(cornerRadius: 8))
            }
        }
        .frame(maxWidth: .infinity)
        .padding(20)
    }

    private func sectionBlock(_ title: String, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(title.uppercased()).font(LokipsFont.sans(11, .semibold)).foregroundStyle(.lokipsMuted)
            content()
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Booking

/// Static option lists for service booking forms — mirror of the web
/// `STARTUP_INDUSTRIES`, `INDIA_STATES`, `INCORPORATION_TYPES`, `JOB_TYPES`.
enum ServiceForms {
    static let states = [
        "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh",
        "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka",
        "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram",
        "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu",
        "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
        // Union Territories
        "Andaman and Nicobar Islands", "Chandigarh",
        "Dadra and Nagar Haveli and Daman and Diu", "Delhi (National Capital Territory)",
        "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
    ]
    static let industries = [
        "Agriculture & Agritech",
        "Artificial Intelligence & Machine Learning",
        "Automotive & Electric Vehicles",
        "Biotechnology & Life Sciences",
        "Blockchain & Web3",
        "Climate Tech & Clean Energy",
        "Construction & Real Estate",
        "Consumer Goods & Retail",
        "Cybersecurity",
        "Defence & Aerospace",
        "E-Commerce",
        "Education & Edtech",
        "Fashion & Apparel",
        "Fintech & Financial Services",
        "Food & Beverage",
        "Gaming & Esports",
        "Government & Public Services",
        "Healthcare & Healthtech",
        "Hospitality & Travel",
        "HR Tech & Recruitment",
        "Legal Tech",
        "Logistics & Supply Chain",
        "Manufacturing & Industry 4.0",
        "Media & Entertainment",
        "Mental Health & Wellness",
        "Non-Profit & Social Impact",
        "Pharmaceutical",
        "SaaS & Enterprise Software",
        "Sports & Fitness",
        "Telecommunications",
        "Other",
    ]
    static let jobTypes = [
        "Full-Time (On-site)", "Full-Time (Hybrid)", "Full-Time (Remote)", "Part-Time",
        "Contract Based", "Freelance", "Internship", "Apprenticeship",
    ]
    static let incorporationTypes = [
        "Private Limited Company", "Public Limited Company",
        "Limited Liability Partnership", "One Person Company",
        "Partnership Firm", "Sole Proprietorship",
        "Section 8 Company (Non-Profit)", "Nidhi Company",
        "Producer Company", "Not Sure — Help Me Decide",
    ]
    static let pageCounts = ["2", "4", "6", "8", "10+"]
}

/// Service-aware booking form — mirror of the per-service web modals and
/// Android `ServiceBookingSheet`. One adaptive form keyed on the service's id.
/// Physical service → booked here, paid on contact.
struct ServiceBookingView: View {
    let service: LokipsService
    var onBooked: () -> Void = {}
    @Environment(\.dismiss) private var dismiss
    @Environment(\.authStore) private var authStore

    @State private var name = ""
    @State private var email = ""
    @State private var phone = ""
    @State private var issue = ""
    @State private var companyName = ""
    @State private var directors = ""
    @State private var city = ""
    @State private var stateRegion = ServiceForms.states[13]  // Maharashtra
    @State private var pincode = ""
    @State private var incType = ServiceForms.incorporationTypes[0]
    @State private var legalName = ""
    @State private var industry = ServiceForms.industries[0]
    @State private var descriptionText = ""
    @State private var currentCompany = ""
    @State private var currentIndustry = ServiceForms.industries[0]
    @State private var currentCtc = ""
    @State private var appliedCompany = ""
    @State private var appliedIndustry = ServiceForms.industries[0]
    @State private var jobType = ServiceForms.jobTypes[0]
    @State private var expectedCtc = ""
    @State private var pages = ServiceForms.pageCounts[0]
    @State private var background = "Tech"
    @State private var hasWebsite = "No"
    @State private var pitchDeck: String?
    @State private var resume: String?
    @State private var details = ""
    @State private var isSubmitting = false

    private let servicesService = ServicesService()

    private var id: String { service.id }

    /// srv-2/3/5/7 collect no Name field (web parity) — gate on their primary field.
    private var primaryFilled: Bool {
        switch id {
        case "srv-2": return !companyName.trimmingCharacters(in: .whitespaces).isEmpty
        case "srv-3", "srv-5", "srv-7": return !legalName.trimmingCharacters(in: .whitespaces).isEmpty
        default: return !name.trimmingCharacters(in: .whitespaces).isEmpty
        }
    }
    private var canSubmit: Bool { primaryFilled && !isSubmitting }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                header
                fields
                Text(service.price <= 0
                     ? "Free — \(service.priceNote). \(service.responseTime)."
                     : "\(service.priceLabel) \(service.priceNote) · paid securely with the expert. \(service.responseTime).")
                    .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            }
            .padding(.horizontal, 20).padding(.bottom, 28)
        }
        .background(Color.lokipsBackground)
        .toolbar(.hidden, for: .navigationBar)
        .task {
            // Pre-fill from the session (Android parity).
            name = authStore.user?.name ?? ""
            email = authStore.user?.email ?? ""
        }
    }

    private var header: some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(bookingTitle)
                    .font(LokipsFont.sans(18, .bold)).foregroundStyle(.lokipsInk)
                Text(service.price <= 0
                     ? "Free service · \(service.priceNote)"
                     : "\(service.priceLabel) \(service.priceNote)")
                    .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            }
            Spacer()
            if isSubmitting {
                ProgressView().tint(.lokipsBlue)
            } else {
                Button { Task { await submit() } } label: {
                    Text(submitLabel)
                        .font(LokipsFont.sans(16, .bold))
                        .foregroundStyle(canSubmit ? Color.lokipsBlue : Color.lokipsMuted)
                }
                .buttonStyle(.plain)
                .disabled(!canSubmit)
            }
        }
        .padding(.top, 20)
    }

    private var bookingTitle: String {
        switch id {
        case "srv-2": return "Get Started — \(service.name)"
        case "srv-7": return "Submit Your Pitch"
        default: return "Book \(service.name)"
        }
    }

    private var submitLabel: String {
        switch id {
        case "srv-2", "srv-8", "srv-9": return "Submit"
        default: return service.price <= 0 ? "Apply" : "Request"
        }
    }

    // MARK: - Adaptive fields (keyed on service id, Android parity)

    @ViewBuilder
    private var fields: some View {
        switch id {
        case "srv-1":
            FieldGroup("Your details") {
                LabeledField("Your Name") { FormTextField("Full name", text: $name) }
                LabeledField("Email Address") {
                    FormTextField("your@email.com", text: $email)
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                }
                LabeledField("Phone Number", helper: "We'll call you on this number within 5 minutes") {
                    FormTextField("+91 XXXXXXXXXX", text: $phone).keyboardType(.phonePad)
                }
                LabeledField("Explain your issue briefly", helper: "The more detail you share, the faster we solve it") {
                    FormTextField("e.g. My React app crashes with TypeError when fetching API data…", text: $issue, multiline: true)
                }
            }
        case "srv-2":
            FieldGroup("Company") {
                LabeledField("Proposed Company Name", helper: "MCA will verify availability during filing") {
                    FormTextField("e.g. Lokips Technologies", text: $companyName)
                }
                LabeledField("Number of Directors", helper: "Minimum 2 for Pvt Ltd, 1 for OPC") {
                    FormTextField("e.g. 2", text: $directors).keyboardType(.numberPad)
                }
                LabeledField("City") { FormTextField("e.g. Bengaluru", text: $city) }
                PickerField("State / Union Territory", selection: $stateRegion, options: ServiceForms.states)
                LabeledField("Pincode") {
                    FormTextField("6-digit pincode", text: Binding(
                        get: { pincode },
                        set: { pincode = String($0.filter(\.isNumber).prefix(6)) }
                    )).keyboardType(.numberPad)
                }
                PickerField("Incorporation Type", selection: $incType, options: ServiceForms.incorporationTypes)
                if incType == "Not Sure — Help Me Decide" {
                    Text("No problem! Our team will explain all options and help you choose the right one during the consultation.")
                        .font(LokipsFont.sans(12)).foregroundStyle(.lokipsBlue)
                }
            }
        case "srv-3", "srv-5", "srv-7":
            FieldGroup("About your startup") {
                LabeledField("Startup Legal Name", helper: "As registered or planned to be registered") {
                    FormTextField("e.g. Acme Technologies Private Limited", text: $legalName)
                }
                PickerField("Industry", selection: $industry, options: ServiceForms.industries)
                LabeledField("Number of Directors / Founders") {
                    FormTextField("e.g. 2", text: $directors).keyboardType(.numberPad)
                }
                LabeledField("Startup Description") {
                    FormTextField("Briefly describe what your startup does, current stage, and what you need help with…", text: $descriptionText, multiline: true)
                }
                PickerField("State / Union Territory", selection: $stateRegion, options: ServiceForms.states)
                LabeledField("City") { FormTextField("Mumbai", text: $city) }
                if id == "srv-5" || id == "srv-7" {
                    FileUploadField(label: "Pitch Deck (PDF only)", fileName: $pitchDeck)
                }
            }
        case "srv-6":
            FieldGroup("Your details") {
                LabeledField("Full Name") { FormTextField("Your full name", text: $name) }
                LabeledField("Phone Number") {
                    FormTextField("10-digit mobile number", text: Binding(
                        get: { phone },
                        set: { phone = String($0.filter(\.isNumber).prefix(10)) }
                    )).keyboardType(.phonePad)
                }
            }
            FieldGroup("Current Position") {
                LabeledField("Current Company") { FormTextField("e.g. Infosys, Startup, Fresher", text: $currentCompany) }
                PickerField("Current Industry", selection: $currentIndustry, options: ServiceForms.industries)
                LabeledField("Current CTC") { FormTextField("e.g. ₹6 LPA or Fresher", text: $currentCtc) }
            }
            FieldGroup("Applied Position") {
                LabeledField("Company You Applied To") { FormTextField("e.g. Google, Amazon, Razorpay", text: $appliedCompany) }
                PickerField("Applied Company Industry", selection: $appliedIndustry, options: ServiceForms.industries)
                PickerField("Job Type", selection: $jobType, options: ServiceForms.jobTypes)
                LabeledField("Expected CTC") { FormTextField("e.g. ₹12 LPA", text: $expectedCtc) }
                FileUploadField(label: "Resume (PDF only)", fileName: $resume)
            }
        case "srv-8", "srv-9":
            FieldGroup("Project") {
                LabeledField("Full Name") { FormTextField("Your full name", text: $name) }
                LabeledField("Phone Number") { FormTextField("+91 XXXXX XXXXX", text: $phone).keyboardType(.phonePad) }
                LabeledField("City") { FormTextField("e.g. Bengaluru", text: $city) }
                PickerField("State / Union Territory", selection: $stateRegion, options: ServiceForms.states)
                PickerField(id == "srv-9" ? "Number of Screens / Sections" : "Number of Pages / Screens", selection: $pages, options: ServiceForms.pageCounts)
                PickerField("Industry", selection: $industry, options: ServiceForms.industries)
                SegmentToggle(label: "Your Background", options: ["Tech", "Non-Tech"], selection: $background)
                if id == "srv-9" {
                    PickerField("Do You Have an Existing Website?", selection: $hasWebsite, options: ["Yes", "No"])
                }
                LabeledField("Describe What You Want to Build") {
                    FormTextField("Briefly describe your project — features, goals, tech preferences…", text: Binding(
                        get: { descriptionText },
                        set: { descriptionText = String($0.prefix(500)) }
                    ), multiline: true)
                }
                Text("Actual time frame and cost may vary depending upon your needs.")
                    .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            }
        default:
            FieldGroup("Your details") {
                LabeledField("Full Name") { FormTextField("Full name", text: $name) }
                LabeledField("Phone Number") { FormTextField("Phone", text: $phone).keyboardType(.phonePad) }
            }
            FieldGroup("Tell us more") {
                FormTextField("What do you need help with?", text: $details, multiline: true)
            }
        }
    }

    // MARK: - Submit

    private func submit() async {
        guard canSubmit else { return }
        var form: [String: String] = ["name": name, "phone": phone]
        switch id {
        case "srv-1":
            form["email"] = email; form["issue"] = issue
        case "srv-2":
            form.removeValue(forKey: "name")
            form["companyName"] = companyName; form["directors"] = directors
            form["city"] = city; form["state"] = stateRegion
            form["pincode"] = pincode; form["incType"] = incType
        case "srv-3", "srv-5", "srv-7":
            form.removeValue(forKey: "name"); form.removeValue(forKey: "phone")
            form["legalName"] = legalName; form["industry"] = industry
            form["directors"] = directors; form["description"] = descriptionText
            form["state"] = stateRegion; form["city"] = city
        case "srv-6":
            form["currentCompany"] = currentCompany; form["currentIndustry"] = currentIndustry
            form["currentCtc"] = currentCtc; form["appliedCompany"] = appliedCompany
            form["appliedIndustry"] = appliedIndustry; form["jobType"] = jobType
            form["expectedCtc"] = expectedCtc
        case "srv-8":
            form["city"] = city; form["state"] = stateRegion; form["pages"] = pages
            form["industry"] = industry; form["background"] = background
            form["description"] = descriptionText
        case "srv-9":
            form["city"] = city; form["state"] = stateRegion; form["pages"] = pages
            form["industry"] = industry; form["background"] = background
            form["hasWebsite"] = hasWebsite; form["description"] = descriptionText
        default:
            form["details"] = details
        }

        isSubmitting = true
        defer { isSubmitting = false }
        do {
            try await servicesService.book(serviceId: service.id, form: form)
            // The form is free text describing the user's project, so nothing
            // from it is shipped — only whether the optional fields were used.
            await Analytics.shared.track(.devhelpBookingSubmitted, [
                "stack": .string(service.id),
                "has_screenshot": .bool(false),
            ])
            ToastCenter.shared.show("Booking requested — we'll reach out.", systemImage: "checkmark.circle.fill", tint: .green)
            dismiss()
            onBooked()
        } catch {
            ToastCenter.shared.show("Couldn't submit. Try again.", systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }
}

// MARK: - Form building blocks (Android ServiceBookingSheet parity)

/// Grouped fields under an uppercase section title.
private struct FieldGroup<Content: View>: View {
    let title: String
    @ViewBuilder let content: Content

    init(_ title: String, @ViewBuilder content: () -> Content) {
        self.title = title
        self.content = content()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title.uppercased()).font(LokipsFont.sans(12, .semibold)).foregroundStyle(.lokipsMuted)
            content
        }
    }
}

/// A labelled field row with an optional helper line below.
private struct LabeledField<Field: View>: View {
    let label: String
    var helper: String?
    let field: Field

    init(_ label: String, helper: String? = nil, @ViewBuilder field: () -> Field) {
        self.label = label
        self.helper = helper
        self.field = field()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsInk)
            field
            if let helper {
                Text(helper).font(LokipsFont.sans(11)).foregroundStyle(.lokipsMuted)
            }
        }
    }
}

/// Bordered single/multi-line text input matching the app's field styling.
private struct FormTextField: View {
    let placeholder: String
    @Binding var text: String
    var multiline = false

    init(_ placeholder: String, text: Binding<String>, multiline: Bool = false) {
        self.placeholder = placeholder
        self._text = text
        self.multiline = multiline
    }

    var body: some View {
        Group {
            if multiline {
                TextField(placeholder, text: $text, axis: .vertical).lineLimit(3...6)
            } else {
                TextField(placeholder, text: $text)
            }
        }
        .font(LokipsFont.sans(17))
        .padding(.horizontal, 12).padding(.vertical, 14)
        .background(Color.lokipsSurface)
        .clipShape(RoundedRectangle(cornerRadius: 8))
        .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color.lokipsBorder, lineWidth: 1))
    }
}

/// Dropdown-backed picker styled like the text fields.
private struct PickerField: View {
    let label: String
    @Binding var selection: String
    let options: [String]

    init(_ label: String, selection: Binding<String>, options: [String]) {
        self.label = label
        self._selection = selection
        self.options = options
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsInk)
            Menu {
                ForEach(options, id: \.self) { opt in
                    Button { selection = opt } label: {
                        Text((opt == selection ? "✓ " : "") + opt)
                    }
                }
            } label: {
                HStack {
                    Text(selection).font(LokipsFont.sans(17)).foregroundStyle(.lokipsInk).lineLimit(1)
                    Spacer(minLength: 6)
                    Image(systemName: "chevron.down").font(.system(size: 12)).foregroundStyle(.lokipsMuted)
                }
                .padding(.horizontal, 12).padding(.vertical, 14)
                .background(Color.lokipsSurface)
                .clipShape(RoundedRectangle(cornerRadius: 8))
                .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color.lokipsBorder, lineWidth: 1))
            }
        }
    }
}

/// Segmented single-choice control (web Tech/Non-Tech toggle).
private struct SegmentToggle: View {
    let label: String
    let options: [String]
    @Binding var selection: String

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsInk)
            HStack(spacing: 10) {
                ForEach(options, id: \.self) { opt in
                    let on = opt == selection
                    Button { selection = opt } label: {
                        Text(opt)
                            .font(LokipsFont.sans(14, .semibold))
                            .foregroundStyle(on ? Color.lokipsBlue : Color.lokipsMuted)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                            .background(on ? Color.lokipsBlue.opacity(0.12) : Color.lokipsSurface)
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                            .overlay(RoundedRectangle(cornerRadius: 10)
                                .stroke(on ? Color.lokipsBlue : Color.lokipsBorder, lineWidth: 1.5))
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }
}

/// PDF upload control — captures a document name for display (mirror of the web
/// pitch-deck / resume dashed upload). The web collects the file client-side
/// only, so we surface the chosen file name without transmitting it.
private struct FileUploadField: View {
    let label: String
    @Binding var fileName: String?
    @State private var showImporter = false

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsInk)
            Button { showImporter = true } label: {
                HStack(spacing: 10) {
                    Image(systemName: "square.and.arrow.up.on.square")
                        .font(.system(size: 16))
                        .foregroundStyle(fileName != nil ? Color.lokipsBlue : Color.lokipsMuted)
                    Text(fileName ?? "Click to upload (PDF)")
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(fileName != nil ? Color.lokipsBlue : Color.lokipsMuted)
                        .lineLimit(1)
                    Spacer()
                }
                .padding(.horizontal, 12).padding(.vertical, 14)
                .background(fileName != nil ? Color.lokipsBlue.opacity(0.08) : Color.lokipsSurface)
                .clipShape(RoundedRectangle(cornerRadius: 10))
                .overlay(RoundedRectangle(cornerRadius: 10)
                    .stroke(fileName != nil ? Color.lokipsBlue : Color.lokipsBorder, lineWidth: 1.5))
            }
            .buttonStyle(.plain)
            Text("PDF format only").font(LokipsFont.sans(11)).foregroundStyle(.lokipsMuted)
        }
        .fileImporter(isPresented: $showImporter, allowedContentTypes: [.pdf]) { result in
            // Name only — the file itself is never read or transmitted.
            if case .success(let url) = result { fileName = url.lastPathComponent }
        }
    }
}
