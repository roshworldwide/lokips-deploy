import SwiftUI

struct EditCompanyView: View {
    let company: Company
    var onUpdated: (Company) -> Void

    @Environment(\.dismiss) private var dismiss

    @State private var name: String
    @State private var industry: String
    @State private var size: String
    @State private var country: String
    @State private var city: String
    @State private var address: String
    @State private var tagline: String
    @State private var description: String
    @State private var website: String
    @State private var isSubmitting = false
    @State private var error: String?

    private let service = CompanyService()

    init(company: Company, onUpdated: @escaping (Company) -> Void) {
        self.company = company
        self.onUpdated = onUpdated
        _name = State(initialValue: company.name)
        _industry = State(initialValue: company.industry ?? "")
        _size = State(initialValue: company.size ?? "")
        _country = State(initialValue: company.country ?? "")
        _city = State(initialValue: company.city ?? "")
        _address = State(initialValue: company.address ?? "")
        _tagline = State(initialValue: company.tagline ?? "")
        _description = State(initialValue: company.description)
        _website = State(initialValue: company.website ?? "")
    }

    var body: some View {
        Form {
            Section("Identity") {
                TextField("Company name", text: $name)
                TextField("Tagline", text: $tagline)
                TextField("Industry", text: $industry)
                TextField("Size", text: $size)
            }
            Section("Location") {
                TextField("Country", text: $country)
                TextField("City", text: $city)
                TextField("Address", text: $address)
            }
            Section("Details") {
                TextField("Description", text: $description, axis: .vertical)
                    .lineLimit(4...10)
                TextField("Website", text: $website)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .keyboardType(.URL)
            }
            if let error {
                Section { Text(error).foregroundStyle(.red).font(.footnote) }
            }
        }
        .navigationTitle("Edit company")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button("Cancel") { dismiss() }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task { await submit() }
                } label: {
                    if isSubmitting { ProgressView() } else { Text("Save").bold() }
                }
                .disabled(isSubmitting)
            }
        }
    }

    private func submit() async {
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }
        let payload = UpdateCompanyPayload(
            name: name,
            industry: industry.isEmpty ? nil : industry,
            size: size.isEmpty ? nil : size,
            country: country.isEmpty ? nil : country,
            city: city.isEmpty ? nil : city,
            address: address.isEmpty ? nil : address,
            tagline: tagline.isEmpty ? nil : tagline,
            description: description,
            website: website.isEmpty ? nil : website
        )
        do {
            let updated = try await service.update(company.id, payload)
            onUpdated(updated)
            ToastCenter.shared.show("Updated", systemImage: "checkmark.circle.fill", tint: .green)
        } catch let err as APIError {
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }
}
