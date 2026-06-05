import SwiftUI

struct CreateCompanyView: View {
    @Environment(\.dismiss) private var dismiss

    var onCreated: (Company) -> Void

    @State private var name: String = ""
    @State private var industry: String = ""
    @State private var size: String = ""
    @State private var country: String = ""
    @State private var city: String = ""
    @State private var address: String = ""
    @State private var tagline: String = ""
    @State private var description: String = ""
    @State private var website: String = ""
    @State private var isSubmitting = false
    @State private var error: String?

    private let service = CompanyService()

    var body: some View {
        Form {
            Section("Identity") {
                TextField("Company name", text: $name)
                TextField("Tagline", text: $tagline)
                TextField("Industry", text: $industry)
                TextField("Size (e.g. 1–10)", text: $size)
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
        .navigationTitle("New company")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button("Cancel") { dismiss() }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task { await submit() }
                } label: {
                    if isSubmitting { ProgressView() } else { Text("Create").bold() }
                }
                .disabled(name.trimmingCharacters(in: .whitespaces).count < 2 || isSubmitting)
            }
        }
    }

    private func submit() async {
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }
        let payload = CreateCompanyPayload(
            name: name.trimmingCharacters(in: .whitespaces),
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
            let company = try await service.create(payload)
            onCreated(company)
            ToastCenter.shared.show("Company created", systemImage: "checkmark.circle.fill", tint: .green)
            dismiss()
        } catch let err as APIError {
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }
}
