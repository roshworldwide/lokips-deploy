import SwiftUI

struct FileTicketView: View {
    @Environment(\.dismiss) private var dismiss

    var onCreated: (SupportTicket) -> Void

    @State private var type: SupportTicketType = .general
    @State private var subject: String = ""
    @State private var message: String = ""
    @State private var isSubmitting = false
    @State private var error: String?

    private let service = SupportService()

    var body: some View {
        Form {
            Section("Category") {
                Picker("Type", selection: $type) {
                    ForEach(SupportTicketType.allCases, id: \.self) { t in
                        Text(t.rawValue.capitalized).tag(t)
                    }
                }
                .pickerStyle(.menu)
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

    private var canSubmit: Bool {
        subject.trimmingCharacters(in: .whitespaces).count >= 3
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
