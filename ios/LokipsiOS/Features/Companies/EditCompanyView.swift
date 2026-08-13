import SwiftUI

/// Edit an existing company profile. Mirrors Android `EditCompanyScreen`:
/// three labelled sections (IDENTITY / LOCATION / DETAILS), each a bordered
/// surface card, with every input carrying a visible label above it — a stock
/// `Form` would leave populated fields unlabelled, and this screen hydrates
/// every field from the injected `Company` at init.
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
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                section("Identity") {
                    field("Company name", text: $name)
                    field("Tagline", text: $tagline)
                    field("Industry", text: $industry)
                    field("Size", text: $size)
                }
                section("Location") {
                    field("Country", text: $country)
                    field("City", text: $city)
                    field("Address", text: $address)
                }
                section("Details") {
                    labeled("Description") {
                        TextField("Description", text: $description, axis: .vertical)
                            .lineLimit(4...10)
                            .textFieldStyle(LokipsTextFieldStyle())
                    }
                    labeled("Website") {
                        TextField("Website", text: $website)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .keyboardType(.URL)
                            .textFieldStyle(LokipsTextFieldStyle())
                    }
                }
                if let error {
                    Text(error)
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsError)
                }
                Spacer().frame(height: 12)
            }
            .padding(20)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .background(Color.lokipsBackground)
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

    // MARK: - Field helpers (mirror Android's `Section` / `Labeled`)

    private func section<Content: View>(_ title: String,
                                        @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title.uppercased())
                .font(LokipsFont.sans(12, .semibold))
                .foregroundStyle(.lokipsMuted)
            VStack(alignment: .leading, spacing: 14) {
                content()
            }
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.lokipsSurface)
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
        }
    }

    private func labeled<Content: View>(_ label: String,
                                        @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label)
                .font(LokipsFont.sans(13, .semibold))
                .foregroundStyle(.lokipsInk)
            content()
        }
    }

    /// Label + input; the placeholder repeats the label, as on Android.
    private func field(_ label: String, text: Binding<String>) -> some View {
        labeled(label) {
            TextField(label, text: text)
                .textFieldStyle(LokipsTextFieldStyle())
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
