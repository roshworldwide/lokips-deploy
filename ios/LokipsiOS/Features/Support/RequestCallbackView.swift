import SwiftUI

/// Brief callback-request form. Pre-fills name + phone from AuthStore when
/// available. Phone support is a paid/company perk, so ineligible accounts get
/// a locked card instead of the form (Android `RequestCallbackScreen` /
/// web `ContactSupport.tsx`).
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
        Group {
            if isPhoneEligible {
                form
            } else {
                lockedCard
            }
        }
        .navigationTitle("Request a callback")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) { Button("Cancel") { dismiss() } }
            // No Send action for ineligible users.
            if isPhoneEligible {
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
        .onAppear {
            // Prefill from auth store where reasonable.
            if name.isEmpty, let user = authStore.user { name = user.name }
            if phone.isEmpty, let p = authStore.user?.phone { phone = p }
        }
    }

    private var form: some View {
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
    }

    /// Locked state — mirrors Android RequestCallbackScreen.kt:123-145 and web
    /// ContactSupport.tsx:244-262: title, a disabled full-width CTA, and the
    /// line naming the tiers that unlock phone support.
    private var lockedCard: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                Text("Request a Call Back")
                    .font(LokipsFont.sans(16, .semibold))
                    .foregroundStyle(.lokipsInk)
                Button("Request Call Back") {}
                    .buttonStyle(LokipsPillButtonStyle(kind: .filled, isEnabled: false))
                    .disabled(true)
                Text("Phone support is available for Lokips Portfolio and Bureaucrate subscribers only.")
                    .font(LokipsFont.sans(13))
                    .foregroundStyle(.lokipsMuted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .lokipsCard()
            .padding(16)
        }
        .background(Color.lokipsBackground.ignoresSafeArea())
    }

    /// Phone-support gate — company accounts and any paid tier, mirroring
    /// Android `RequestCallbackViewModel.isPhoneEligible` and web
    /// `isPhoneEligible` (company / premium / portfolio / bureaucrate).
    private var isPhoneEligible: Bool {
        guard let user = authStore.user else { return false }
        return user.type == .company || user.subscriptionTier != .free
    }

    private var canSubmit: Bool {
        isPhoneEligible
        && name.trimmingCharacters(in: .whitespaces).count >= 2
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
