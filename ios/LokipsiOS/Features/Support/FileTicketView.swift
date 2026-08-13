import SwiftUI

struct FileTicketView: View {
    @Environment(\.authStore) private var authStore
    @Environment(\.dismiss) private var dismiss

    var onCreated: (SupportTicket) -> Void

    @State private var type: SupportTicketType = .general
    @State private var email: String = ""
    @State private var subject: String = ""
    @State private var message: String = ""
    @State private var isSubmitting = false
    @State private var error: String?

    private let service = SupportService()

    /// The five selectable request types, matching web `ticketOptions`
    /// (ContactSupport.tsx:27-33). SUPPORT is intentionally excluded.
    private let ticketOptions: [(SupportTicketType, String)] = [
        (.general, "General Support"),
        (.bug, "Report a Bug"),
        (.account, "Account Issue"),
        (.billing, "Billing / Subscription"),
        (.business, "Business Enquiry"),
    ]

    var body: some View {
        Form {
            Section("Category") {
                Picker("Type", selection: $type) {
                    ForEach(ticketOptions, id: \.0) { option in
                        Text(option.1).tag(option.0)
                    }
                }
                .pickerStyle(.menu)
                Text("This will be sent to \(destinationEmail(type))")
                    .font(LokipsFont.sans(12))
                    .foregroundStyle(.lokipsMuted)
            }
            Section("Your email address") {
                TextField("you@example.com", text: $email)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            }
            Section("Subject") {
                TextField("One-line summary", text: $subject)
            }
            Section("Message") {
                TextField("Describe the issue", text: $message, axis: .vertical)
                    .lineLimit(6...12)
            }
            if let error {
                Section { Text(error).foregroundStyle(.red).font(.footnote) }
            }
        }
        .navigationTitle("New ticket")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            // Seed the reply address from the signed-in account (Android
            // SupportViewModels.kt:63 `prefillEmail`).
            if email.isEmpty { email = authStore.user?.email ?? "" }
        }
        .toolbar {
            ToolbarItem(placement: .topBarLeading) { Button("Cancel") { dismiss() } }
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task { await submit() }
                } label: {
                    if isSubmitting { ProgressView() } else { Text("Send").bold() }
                }
                .disabled(!canSubmit || isSubmitting)
            }
        }
    }

    /// Destination inbox — business@ for a Business Enquiry, otherwise
    /// support@ (Android `SupportTicketType.destinationEmail()`,
    /// web ContactSupport.tsx:27-33).
    private func destinationEmail(_ t: SupportTicketType) -> String {
        t == .business ? "business@lokips.com" : "support@lokips.com"
    }

    /// Client-side only — `CreateSupportTicketPayload` doesn't transmit the
    /// address on any client; both references still block submission on it.
    private var isEmailValid: Bool {
        let t = email.trimmingCharacters(in: .whitespaces)
        return t.contains("@") && t.contains(".")
    }

    private var canSubmit: Bool {
        isEmailValid
        && subject.trimmingCharacters(in: .whitespaces).count >= 3
        && message.trimmingCharacters(in: .whitespaces).count >= 10
    }

    private func submit() async {
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }
        do {
            let payload = CreateSupportTicketPayload(
                type: type,
                subject: subject.trimmingCharacters(in: .whitespaces),
                message: message.trimmingCharacters(in: .whitespaces)
            )
            let id = try await service.fileTicket(payload)
            // Reconstruct a local ticket for the list (server doesn't echo).
            let now = Int64(Date().timeIntervalSince1970 * 1000)
            let ticket = SupportTicket(
                id: id,
                type: type,
                subject: payload.subject,
                message: payload.message,
                status: "open",
                createdAt: now
            )
            ToastCenter.shared.show("Ticket submitted",
                                  systemImage: "checkmark.circle.fill", tint: .green)
            onCreated(ticket)
        } catch let err as APIError {
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }
}
