import SwiftUI

/// Sheet to send a collaboration request to a tool owner.
struct CollaborationRequestView: View {
    let tool: Tool
    var onSent: (String) -> Void = { _ in }

    @Environment(\.dismiss) private var dismiss

    @State private var message: String = ""
    @State private var isSubmitting = false
    @State private var error: String?

    private let service = ToolService()

    var body: some View {
        Form {
            Section {
                VStack(alignment: .leading, spacing: 4) {
                    Text(tool.name).font(.system(size: 17, weight: .semibold))
                    if !tool.tagline.isEmpty {
                        Text(tool.tagline).font(.system(size: 14)).foregroundStyle(.secondary)
                    }
                }
            }

            Section("Your message") {
                TextField("Why you'd be a great collaborator (optional)", text: $message, axis: .vertical)
                    .lineLimit(4...8)
            }

            if let error {
                Section { Text(error).foregroundStyle(.red).font(.footnote) }
            }
        }
        .navigationTitle("Collaborate")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button("Cancel") { dismiss() }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task { await submit() }
                } label: {
                    if isSubmitting { ProgressView() } else { Text("Send").bold() }
                }
                .disabled(isSubmitting)
            }
        }
    }

    private func submit() async {
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }
        do {
            let trimmed = message.trimmingCharacters(in: .whitespacesAndNewlines)
            let requestId = try await service.requestCollaboration(
                toolId: tool.id,
                message: trimmed.isEmpty ? nil : trimmed
            )
            onSent(requestId)
        } catch let err as APIError {
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// Small sheet for reporting a tool. Mirrors the `POST /tools/:id/report`
/// backend endpoint which expects a 1–500 char reason.
struct ReportToolView: View {
    let toolId: String
    var onReported: () -> Void = {}

    @Environment(\.dismiss) private var dismiss

    @State private var reason: String = ""
    @State private var isSubmitting = false
    @State private var error: String?

    private let service = ToolService()

    var body: some View {
        Form {
            Section("Why are you reporting this?") {
                TextField("Spam / scam / harmful content / other", text: $reason, axis: .vertical)
                    .lineLimit(3...8)
            }
            if let error {
                Section { Text(error).foregroundStyle(.red).font(.footnote) }
            }
        }
        .navigationTitle("Report")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button("Cancel") { dismiss() }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task { await submit() }
                } label: {
                    if isSubmitting { ProgressView() } else { Text("Submit").bold() }
                }
                .disabled(reason.trimmingCharacters(in: .whitespaces).count < 3 || isSubmitting)
            }
        }
    }

    private func submit() async {
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }
        do {
            try await service.report(toolId, reason: reason.trimmingCharacters(in: .whitespaces))
            onReported()
        } catch let err as APIError {
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }
}
