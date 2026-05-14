import SwiftUI

/// Banking details form. Backend stores the full account number but only
/// returns the last 4 on subsequent GETs — so the existing-account state
/// is read-only for the number field (the user must re-enter to overwrite).
struct BankingDetailsView: View {
    @Environment(\.dismiss) private var dismiss

    @State private var existing: BankingDetails?
    @State private var holderName = ""
    @State private var accountNumber = ""
    @State private var ifsc = ""
    @State private var bankName = ""
    @State private var pan = ""
    @State private var upiId = ""
    @State private var isLoading = false
    @State private var isSaving = false
    @State private var error: String?

    private let service = PayoutService()

    var body: some View {
        Form {
            if let existing {
                Section("Current") {
                    LabeledContent("Holder", value: existing.holderName)
                    LabeledContent("Bank", value: existing.bankName)
                    LabeledContent("Account", value: "•••• \(existing.accountLast4 ?? "")")
                    if existing.verified {
                        Label("Verified", systemImage: "checkmark.seal.fill")
                            .foregroundStyle(.green)
                    } else {
                        Label("Pending verification", systemImage: "hourglass")
                            .foregroundStyle(.orange)
                    }
                }
            }

            Section("Update") {
                TextField("Account holder name", text: $holderName)
                TextField("Account number", text: $accountNumber)
                    .keyboardType(.numberPad)
                TextField("IFSC", text: $ifsc)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                TextField("Bank name", text: $bankName)
                TextField("PAN (optional)", text: $pan)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                TextField("UPI ID (optional)", text: $upiId)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            }

            if let error {
                Section { Text(error).foregroundStyle(.red).font(.footnote) }
            }
        }
        .navigationTitle("Banking")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task { await save() }
                } label: {
                    if isSaving { ProgressView() } else { Text("Save").bold() }
                }
                .disabled(!canSave || isSaving)
            }
        }
        .task { await load() }
    }

    private var canSave: Bool {
        holderName.trimmingCharacters(in: .whitespaces).count >= 2
        && accountNumber.trimmingCharacters(in: .whitespaces).count >= 5
        && ifsc.trimmingCharacters(in: .whitespaces).count >= 5
        && bankName.trimmingCharacters(in: .whitespaces).count >= 2
    }

    // MARK: - Data

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        existing = try? await service.banking()
        if let existing {
            holderName = existing.holderName
            bankName = existing.bankName
            // accountNumber NOT pre-filled — backend only ever returns last 4.
            ifsc = existing.ifsc
            pan = existing.pan ?? ""
            upiId = existing.upiId ?? ""
        }
    }

    private func save() async {
        error = nil
        isSaving = true
        defer { isSaving = false }
        let payload = SaveBankingPayload(
            holderName: holderName.trimmingCharacters(in: .whitespaces),
            accountNumber: accountNumber.trimmingCharacters(in: .whitespaces),
            ifsc: ifsc.trimmingCharacters(in: .whitespaces).uppercased(),
            bankName: bankName.trimmingCharacters(in: .whitespaces),
            pan: pan.isEmpty ? nil : pan.uppercased(),
            upiId: upiId.isEmpty ? nil : upiId
        )
        do {
            try await service.saveBanking(payload)
            ToastCenter.shared.show("Banking updated",
                                  systemImage: "checkmark.circle.fill", tint: .green)
            dismiss()
        } catch let err as APIError {
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }
}
