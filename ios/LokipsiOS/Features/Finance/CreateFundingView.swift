import SwiftUI

/// Post a funding listing (web `RaiseFundsPage`). Grouped form → POST /funding.
struct CreateFundingView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.authStore) private var authStore
    var onCreated: () -> Void = {}

    @State private var companyName = ""
    @State private var tagline = ""
    @State private var descriptionText = ""
    @State private var industry = "AI & ML"
    @State private var fundingType = "Equity"
    @State private var fundingStage = "Seed"
    @State private var fundingAmount = ""
    @State private var businessStage = "MVP"
    @State private var revenue = ""
    @State private var ebitda = ""
    @State private var valuation = ""
    @State private var foundedYear = ""
    @State private var numberOfDirectors = ""
    @State private var teamSize = ""
    @State private var address = ""
    @State private var website = ""
    @State private var pitchDeck = ""
    @State private var contactEmail = ""
    @State private var contactPhone = ""
    @State private var tagsText = ""
    @State private var isSubmitting = false

    private let service = FundingService()
    private let industries = ["AI & ML", "FinTech", "HealthTech", "EdTech", "E-commerce", "SaaS", "Hardware", "AgriTech", "CleanTech", "Gaming", "Web3", "Other"]
    private let fundingTypes = ["Equity", "Debt", "Convertible Note", "Revenue Based", "Grant"]
    private let stages = ["Pre-Seed", "Seed", "Series A", "Series B", "Series C+", "Bridge Round", "Growth"]
    private let businessStages = ["Idea", "MVP", "Early Revenue", "Growing", "Profitable", "Scaling"]

    var body: some View {
        Form {
            Section("Basic Information") {
                TextField("Company / Startup name", text: $companyName)
                TextField("Tagline (one-line pitch)", text: $tagline)
                TextField("Business description", text: $descriptionText, axis: .vertical).lineLimit(3...6)
                Picker("Industry", selection: $industry) { ForEach(industries, id: \.self) { Text($0) } }
            }
            Section("Funding Details") {
                Picker("Funding type", selection: $fundingType) { ForEach(fundingTypes, id: \.self) { Text($0) } }
                Picker("Stage", selection: $fundingStage) { ForEach(stages, id: \.self) { Text($0) } }
                TextField("Amount seeking (e.g. ₹5 Crore)", text: $fundingAmount)
                Picker("Business stage", selection: $businessStage) { ForEach(businessStages, id: \.self) { Text($0) } }
            }
            Section("Financials (optional)") {
                TextField("Annual revenue (₹1.2 Cr/yr)", text: $revenue)
                TextField("EBITDA (15% or ₹18L)", text: $ebitda)
                TextField("Valuation", text: $valuation)
                TextField("Founded year", text: $foundedYear)
            }
            Section("Company (optional)") {
                TextField("Number of directors", text: $numberOfDirectors)
                TextField("Team size", text: $teamSize)
                TextField("Address", text: $address)
                TextField("Website", text: $website)
                TextField("Pitch deck URL", text: $pitchDeck)
            }
            Section("Contact") {
                TextField("Contact email", text: $contactEmail).keyboardType(.emailAddress).textInputAutocapitalization(.never)
                TextField("Contact phone", text: $contactPhone).keyboardType(.phonePad)
            }
            Section { TextField("Tags (comma separated)", text: $tagsText) } header: { Text("Tags") }
        }
        .navigationTitle("Raise Funds")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) { Button("Cancel") { dismiss() } }
            ToolbarItem(placement: .topBarTrailing) {
                Button { Task { await submit() } } label: {
                    if isSubmitting { ProgressView() } else { Text("Post").bold() }
                }
                .disabled(!canSubmit || isSubmitting)
            }
        }
        .task { contactEmail = authStore.user?.email ?? "" }
    }

    private var canSubmit: Bool {
        !companyName.trimmingCharacters(in: .whitespaces).isEmpty
        && !descriptionText.trimmingCharacters(in: .whitespaces).isEmpty
        && !fundingAmount.trimmingCharacters(in: .whitespaces).isEmpty
    }

    private func submit() async {
        isSubmitting = true
        defer { isSubmitting = false }
        let tags = tagsText.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        let payload = CreateFundingPayload(
            companyName: companyName, tagline: tagline.nilIfEmpty, description: descriptionText,
            fundingType: fundingType, fundingStage: fundingStage, fundingAmount: fundingAmount,
            businessStage: businessStage, industry: industry, revenue: revenue.nilIfEmpty, ebitda: ebitda.nilIfEmpty,
            valuation: valuation.nilIfEmpty, numberOfDirectors: numberOfDirectors.nilIfEmpty, teamSize: teamSize.nilIfEmpty,
            foundedYear: foundedYear.nilIfEmpty, website: website.nilIfEmpty, pitchDeck: pitchDeck.nilIfEmpty,
            address: address.nilIfEmpty, contactEmail: contactEmail.nilIfEmpty, contactPhone: contactPhone.nilIfEmpty,
            tags: tags
        )
        do {
            _ = try await service.create(payload)
            onCreated()
            ToastCenter.shared.show("Listing posted", systemImage: "checkmark.circle.fill", tint: .green)
            dismiss()
        } catch {
            ToastCenter.shared.show("Couldn't post listing. Try again.", systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }
}

private extension String {
    var nilIfEmpty: String? { trimmingCharacters(in: .whitespaces).isEmpty ? nil : self }
}
