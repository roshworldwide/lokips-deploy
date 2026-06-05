import SwiftUI

/// Apply form. Pre-fills name + email from AuthStore. Toggle for "Hot Apply"
/// which spends one hot-app credit and surfaces the application to the top
/// of the publisher's inbox.
struct ApplyJobView: View {
    let job: Job
    var onApplied: () -> Void = {}

    @Environment(\.dismiss) private var dismiss
    @Environment(\.authStore) private var authStore

    @State private var coverNote: String = ""
    @State private var applyAsHot: Bool = false
    @State private var credits: JobCredits?
    @State private var isSubmitting = false
    @State private var error: String?

    private let service = JobService()

    var body: some View {
        Form {
            Section {
                LabeledContent("Full name", value: authStore.user?.name ?? "")
                LabeledContent("Email", value: authStore.user?.email ?? "")
            } footer: {
                Text("Profile details are sent with your application.")
            }

            Section("Cover note") {
                TextField("Why are you a fit for this role?", text: $coverNote, axis: .vertical)
                    .lineLimit(5...10)
            }

            Section {
                Toggle(isOn: $applyAsHot) {
                    VStack(alignment: .leading, spacing: 2) {
                        Label("Hot Apply", systemImage: "flame.fill")
                            .foregroundStyle(.orange)
                            .font(.system(size: 15, weight: .semibold))
                        if let credits {
                            Text("\(credits.hotApps) credits left")
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
                .disabled((credits?.hotApps ?? 0) == 0)
            } footer: {
                Text("Hot applications sort to the top of the publisher's inbox.")
            }

            if (credits?.hotApps ?? 0) == 0 {
                Section {
                    Button {
                        // Caller may need to navigate to JobCreditsView; for
                        // simplicity, just surface a toast pointing the user
                        // to the Work menu.
                        ToastCenter.shared.show("Buy credits from Work → ⋯", systemImage: "info.circle")
                    } label: {
                        Label("Out of hot credits — buy more", systemImage: "cart.fill")
                    }
                }
            }

            if let error {
                Section { Text(error).foregroundStyle(.red).font(.footnote) }
            }
        }
        .navigationTitle("Apply")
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
        .task {
            credits = try? await service.credits()
        }
    }

    private func submit() async {
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }
        do {
            try await service.apply(
                job.id,
                ApplyJobPayload(
                    coverNote: coverNote.trimmingCharacters(in: .whitespaces),
                    isHot: applyAsHot
                )
            )
            ToastCenter.shared.show("Application sent", systemImage: "checkmark.circle.fill", tint: .green)
            onApplied()
            dismiss()
        } catch let err as APIError {
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }
}
