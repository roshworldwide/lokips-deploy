import SwiftUI

/// Create-company wizard. Stepped to mirror the web `CreateCompany` flow
/// (Identity & branding → Contact & location → Description). The web's
/// Credentials / Email-verify steps don't apply here — a company is a profile
/// entity owned by the user, not a separate login account.
struct CreateCompanyView: View {
    @Environment(\.dismiss) private var dismiss

    var onCreated: (Company) -> Void

    enum Step: Int, CaseIterable { case identity, location, details }
    @State private var step: Step = .identity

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
        VStack(spacing: 0) {
            ProgressView(value: Double(step.rawValue + 1), total: Double(Step.allCases.count))
                .tint(.lokipsBlue)
                .padding(.horizontal, 16).padding(.top, 8)

            Form {
                switch step {
                case .identity:
                    Section("Identity & branding") {
                        TextField("Company name", text: $name)
                        TextField("Tagline", text: $tagline)
                        TextField("Industry", text: $industry)
                        TextField("Size (e.g. 1–10)", text: $size)
                    }
                case .location:
                    Section("Contact & location") {
                        TextField("Country", text: $country)
                        TextField("City", text: $city)
                        TextField("Address", text: $address)
                        TextField("Website", text: $website)
                            .textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL)
                    }
                case .details:
                    Section("Description") {
                        TextField("What does the company do?", text: $description, axis: .vertical)
                            .lineLimit(4...10)
                    }
                }
                if let error {
                    Section { Text(error).foregroundStyle(.red).font(.footnote) }
                }
            }

            footer
        }
        .navigationTitle("New company")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) { Button("Cancel") { dismiss() } }
        }
    }

    private var footer: some View {
        HStack(spacing: 12) {
            if step != .identity {
                Button("Back") { withAnimation { step = Step(rawValue: step.rawValue - 1) ?? .identity } }
                    .buttonStyle(LokipsPillButtonStyle(kind: .outline))
            }
            if step != .details {
                Button("Continue") { withAnimation { step = Step(rawValue: step.rawValue + 1) ?? .details } }
                    .buttonStyle(LokipsPillButtonStyle(kind: .filled, isEnabled: canAdvance))
                    .disabled(!canAdvance)
            } else {
                Button { Task { await submit() } } label: {
                    HStack(spacing: 6) {
                        if isSubmitting { ProgressView().tint(.white) }
                        Text("Create company")
                    }
                }
                .buttonStyle(LokipsPillButtonStyle(kind: .filled, isEnabled: !isSubmitting))
                .disabled(isSubmitting)
            }
        }
        .padding(16)
    }

    private var canAdvance: Bool {
        switch step {
        case .identity: return name.trimmingCharacters(in: .whitespaces).count >= 2
        default: return true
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
