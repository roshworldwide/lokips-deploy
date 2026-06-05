import SwiftUI

/// Brief callback-request form. Pre-fills name + phone from AuthStore when
/// available.
struct RequestCallbackView: View {
    @Environment(\.authStore) private var authStore
    @Environment(\.dismiss) private var dismiss

    var onSubmitted: () -> Void = {}

    @State private var name: String = ""
    @State private var phone: String = ""
    @State private var note: String = ""
    @State private var isSubmitting = false
    @State private var error: String?

    private let service = SupportService()

    var body: some View {
        Form {
            Section("Your details") {
                TextField("Full name", text: $name)
                TextField("Phone number", text: $phone)
                    .keyboardType(.phonePad)
            }
            Section("What's this about?") {
                TextField("Optional note for the team", text: $note, axis: .vertical)
                    .lineLimit(3...8)
            }
            if let error {
                Section { Text(error).foregroundStyle(.red).font(.footnote) }
            }
        }
        .navigationTitle("Request a callback")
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
        .onAppear {
            // Prefill from auth store where reasonable.
            if name.isEmpty, let user = authStore.user { name = user.name }
            if phone.isEmpty, let p = authStore.user?.phone { phone = p }
        }
    }

    private var canSubmit: Bool {
        name.trimmingCharacters(in: .whitespaces).count >= 2
        && phone.trimmingCharacters(in: .whitespaces).count >= 4
    }

    private func submit() async {
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }
        do {
            try await service.requestCallback(
                RequestCallbackPayload(
                    name: name.trimmingCharacters(in: .whitespaces),
                    phone: phone.trimmingCharacters(in: .whitespaces),
                    note: note.trimmingCharacters(in: .whitespaces)
                )
            )
            ToastCenter.shared.show("Callback requested",
                                  systemImage: "checkmark.circle.fill", tint: .green)
            onSubmitted()
            dismiss()
        } catch let err as APIError {
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }
}
