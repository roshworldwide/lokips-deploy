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
                    Text(tool.name).font(LokipsFont.sans(17, .semibold))
                    if !tool.tagline.isEmpty {
                        Text(tool.tagline).font(.system(size: 14)).foregroundStyle(.lokipsMuted)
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
            // The endpoint is idempotent: a repeat request returns 200 with
            // `alreadyRequested: true`, so this still lands in onSent and the
            // caller flips the button to "Request Sent".
            // Fires after the server accepts the request, below.
            let requestId = try await service.requestCollaboration(
                toolId: tool.id,
                message: trimmed.isEmpty ? nil : trimmed
            )
            await Analytics.shared.track(.wnCollaborationRequested, [
                "tool_id": .string(tool.id),
                "target_user_id": .string(tool.ownerId),
            ])
            onSent(requestId)
        } catch let err as APIError {
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// Predefined report reasons — mirrors web `reportReasons` (ToolDetail.tsx:71-78).
private let REPORT_REASONS = [
    "Spam or misleading",
    "Inappropriate content",
    "Broken or not working",
    "Wrong category",
    "Fake or scam",
    "Copyrighted Content",
]

/// Sheet for reporting a tool — port of the web `ReportToolModal`. Presents the
/// 6 selectable reasons with a single-select radio, plus a conditional
/// additional-details field (copyright-specific copy for the "Copyrighted
/// Content" reason). The chosen reason (and any details) are combined into the
/// 1–500 char reason string the backend (`POST /tools/:id/report`) expects.
struct ReportToolView: View {
    let toolId: String
    var onReported: () -> Void = {}

    @Environment(\.dismiss) private var dismiss

    @State private var selectedReason: String = ""
    @State private var additionalInfo: String = ""
    @State private var isSubmitting = false
    @State private var error: String?

    private let service = ToolService()

    private var canSubmit: Bool { !selectedReason.isEmpty && !isSubmitting }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                Text("Why are you reporting this tool?")
                    .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                Spacer().frame(height: 2)

                ForEach(REPORT_REASONS, id: \.self) { reason in
                    reasonRow(reason)
                }

                if !selectedReason.isEmpty {
                    Spacer().frame(height: 6)
                    Text(selectedReason == "Copyrighted Content"
                         ? "Which project was copied? Provide the original project name or link."
                         : "Additional details (optional)")
                        .font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsInk)
                    TextField(selectedReason == "Copyrighted Content"
                              ? "e.g., Original project: \"AI Dashboard Pro\" by @username"
                              : "Tell us more about the issue...",
                              text: $additionalInfo, axis: .vertical)
                        .font(LokipsFont.sans(15))
                        .lineLimit(4...8)
                        .padding(12)
                        .frame(maxWidth: .infinity, minHeight: 120, alignment: .topLeading)
                        .background(Color.lokipsSurface)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
                }

                if let error {
                    Text(error).foregroundStyle(.red).font(.footnote)
                }
            }
            .padding(16)
        }
        .background(Color.lokipsBackground)
        .navigationTitle("Report Tool")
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
                .disabled(!canSubmit)
            }
        }
    }

    /// One selectable radio row; the copyright reason carries explanatory copy.
    private func reasonRow(_ reason: String) -> some View {
        let isSelected = selectedReason == reason
        let isCopyright = reason == "Copyrighted Content"
        return Button { selectedReason = reason } label: {
            HStack(alignment: .top, spacing: 10) {
                // Radio dot.
                Circle()
                    .stroke(isSelected ? Color.lokipsBlue : Color.lokipsBorder,
                            lineWidth: isSelected ? 5 : 2)
                    .frame(width: 18, height: 18)
                    .padding(.top, 2)
                VStack(alignment: .leading, spacing: 2) {
                    Text(reason)
                        .font(LokipsFont.sans(14, isSelected ? .semibold : .regular))
                        .foregroundStyle(.lokipsInk)
                    if isCopyright {
                        Text("This project contains files or content copied from another project without permission.")
                            .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                            .multilineTextAlignment(.leading)
                    }
                }
                Spacer(minLength: 0)
            }
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(isSelected ? Color.lokipsBlue.opacity(0.08) : Color.lokipsBackground)
            .clipShape(RoundedRectangle(cornerRadius: 10))
            .overlay(RoundedRectangle(cornerRadius: 10)
                .stroke(isSelected ? Color.lokipsBlue : Color.lokipsBorder,
                        lineWidth: isSelected ? 2 : 1))
            .contentShape(RoundedRectangle(cornerRadius: 10))
        }
        .buttonStyle(.plain)
    }

    private func submit() async {
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }
        do {
            let detail = additionalInfo.trimmingCharacters(in: .whitespacesAndNewlines)
            let combined = detail.isEmpty ? selectedReason : "\(selectedReason) — \(detail)"
            try await service.report(toolId, reason: String(combined.prefix(500)))
            onReported()
        } catch let err as APIError {
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }
}
