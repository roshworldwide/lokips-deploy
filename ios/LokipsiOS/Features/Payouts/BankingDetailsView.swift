import SwiftUI

private let verifiedGreen = Color(hex: 0x2E7D32)
private let pendingAmber = Color(hex: 0xF57F17)

struct BankingDetailsView: View {
    @Environment(\.dismiss) private var dismiss

    @State private var existing: BankingDetails?
    @State private var holderName = ""
    @State private var accountNumber = ""
    @State private var confirmAccountNumber = ""
    @State private var ifsc = ""
    @State private var bankName = ""
    @State private var branchName = ""
    @State private var pan = ""
    @State private var upiId = ""
    @State private var isLoading = false
    @State private var isSaving = false
    @State private var error: String?

    private let service = PayoutService()

    private var accountMismatch: Bool {
        !confirmAccountNumber.isEmpty && accountNumber != confirmAccountNumber
    }

    private var canSave: Bool {
        holderName.trimmingCharacters(in: .whitespaces).count >= 2
            && accountNumber.trimmingCharacters(in: .whitespaces).count >= 5
            && accountNumber == confirmAccountNumber
            && ifsc.trimmingCharacters(in: .whitespaces).count >= 5
            && bankName.trimmingCharacters(in: .whitespaces).count >= 2
            && !pan.trimmingCharacters(in: .whitespaces).isEmpty
            && !isSaving
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                statusBanner

                VStack(alignment: .leading, spacing: 12) {
                    Text("BANKING DETAILS")
                        .font(LokipsFont.sans(12, .semibold))
                        .foregroundStyle(.lokipsMuted)
                    labeledField(
                        "Account Holder Name *",
                        text: $holderName,
                        placeholder: "As per bank records"
                    )
                    labeledField(
                        "Account Number *",
                        text: $accountNumber,
                        placeholder: "Enter account number",
                        keyboard: .numberPad,
                        isSecure: true
                    )
                    labeledField(
                        "Confirm Account Number *",
                        text: $confirmAccountNumber,
                        placeholder: "Re-enter account number",
                        keyboard: .numberPad
                    )
                    if accountMismatch {
                        Text("Account numbers do not match.")
                            .font(LokipsFont.sans(13, .medium))
                            .foregroundStyle(.lokipsError)
                    }
                    labeledField(
                        "IFSC Code *",
                        text: $ifsc,
                        placeholder: "e.g. SBIN0001234",
                        capitalized: true
                    )
                    labeledField(
                        "Bank Name *",
                        text: $bankName,
                        placeholder: "e.g. State Bank of India"
                    )
                    labeledField(
                        "Branch Name",
                        text: $branchName,
                        placeholder: "e.g. Koramangala Branch"
                    )
                    labeledField(
                        "PAN Number *",
                        text: $pan,
                        placeholder: "e.g. ABCDE1234F",
                        capitalized: true
                    )
                    labeledField(
                        "UPI ID (optional)",
                        text: $upiId,
                        placeholder: "e.g. name@upi"
                    )
                }

                if let error {
                    Text(error)
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsError)
                }
            }
            .padding(16)
        }
        .background(Color.lokipsBackground)
        .navigationTitle("Banking")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if isSaving {
                    ProgressView()
                } else {
                    Button {
                        Task { await save() }
                    } label: {
                        Text("Save & Verify")
                            .font(LokipsFont.sans(16, .bold))
                            .foregroundStyle(canSave ? .lokipsBlue : .lokipsMuted)
                    }
                    .disabled(!canSave)
                }
            }
        }
        .task { await load() }
    }

    private var statusBanner: some View {
        let verified = existing?.verified == true
        let accent = verified ? verifiedGreen : pendingAmber
        return HStack(spacing: 12) {
            Image(systemName: verified ? "checkmark.seal.fill" : "exclamationmark.triangle.fill")
                .font(.system(size: 20))
                .foregroundStyle(accent)
            VStack(alignment: .leading, spacing: 2) {
                Text(verified ? "Banking details verified" : "Banking details required")
                    .font(LokipsFont.sans(14, .semibold))
                    .foregroundStyle(accent)
                Text(verified
                     ? "\(existing?.bankName ?? "") · ****\(existing?.accountLast4 ?? "")"
                     : "Add your banking details to enable withdrawals.")
                    .font(LokipsFont.sans(12))
                    .foregroundStyle(.lokipsMuted)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(accent.opacity(0.10))
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(accent.opacity(0.35), lineWidth: 1)
        )
    }

    private func labeledField(
        _ label: String,
        text: Binding<String>,
        placeholder: String,
        keyboard: UIKeyboardType = .default,
        isSecure: Bool = false,
        capitalized: Bool = false
    ) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(label)
                .font(LokipsFont.sans(13, .semibold))
                .foregroundStyle(.lokipsInk)
            Group {
                if isSecure {
                    SecureField(placeholder, text: text)
                } else {
                    TextField(placeholder, text: text)
                }
            }
            .keyboardType(keyboard)
            .textInputAutocapitalization(capitalized ? .characters : .words)
            .autocorrectionDisabled()
            .font(LokipsFont.sans(17))
            .padding(12)
            .background(Color.lokipsHover)
            .clipShape(RoundedRectangle(cornerRadius: 10))
        }
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        existing = (try? await service.banking()) ?? nil
        if let existing {
            holderName = existing.holderName
            bankName = existing.bankName
            ifsc = existing.ifsc
            pan = existing.pan ?? ""
            upiId = existing.upiId ?? ""
        }
    }

    private func save() async {
        guard canSave else { return }
        error = nil
        isSaving = true
        defer { isSaving = false }
        let payload = SaveBankingPayload(
            holderName: holderName.trimmingCharacters(in: .whitespaces),
            accountNumber: accountNumber.trimmingCharacters(in: .whitespaces),
            ifsc: ifsc.trimmingCharacters(in: .whitespaces).uppercased(),
            bankName: bankName.trimmingCharacters(in: .whitespaces),
            pan: pan.trimmingCharacters(in: .whitespaces).isEmpty
                ? nil
                : pan.trimmingCharacters(in: .whitespaces).uppercased(),
            upiId: upiId.isEmpty ? nil : upiId
        )
        do {
            try await service.saveBanking(payload)
            ToastCenter.shared.show("Banking details verified successfully",
                                    systemImage: "checkmark.circle.fill", tint: .green)
            dismiss()
        } catch let err as APIError {
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }
}
