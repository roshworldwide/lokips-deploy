import SwiftUI

/// Danger-zone flows: deactivate (reversible) and delete (31-day grace).
/// Client spec 2026-08-24. Both collect a reason and re-confirm the password;
/// delete additionally requires a second confirmation.
///
/// These are sheets rather than alerts because the spec's "what happens"
/// explanation and the reason picker do not fit an alert, and the amber/red
/// treatment has to carry the difference in severity between the two actions.

// MARK: - Deactivate

struct DeactivateAccountSheet: View {
    /// Called after the server confirms; the caller signs out.
    let onDeactivated: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var reason = ""
    @State private var otherText = ""
    @State private var password = ""
    @State private var confirming = false
    @State private var busy = false
    @State private var error: String?

    private let service = AccountService()
    private var canSubmit: Bool {
        !reason.isEmpty && !password.isEmpty && (reason != "other" || !otherText.trimmingCharacters(in: .whitespaces).isEmpty)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    Text("Your account will be hidden until you log back in.")
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsMuted)

                    AccountConsequenceBox(
                        title: "What happens when you deactivate:",
                        tint: .orange,
                        items: [
                            "Your profile, posts, tools & projects become hidden",
                            "Your @username is preserved",
                            "Your comments show as \"Deactivated User\"",
                            "You disappear from followers' lists",
                            "Active ad campaigns will pause",
                            "You can reactivate anytime by logging in",
                        ]
                    )

                    AccountReasonPicker(
                        title: "Why are you deactivating?",
                        options: AccountLeaveReason.deactivate,
                        reason: $reason,
                        otherText: $otherText
                    )

                    AccountPasswordField(password: $password)

                    if let error {
                        Text(error).font(LokipsFont.sans(13)).foregroundStyle(.lokipsError)
                    }

                    Button {
                        confirming = true
                    } label: {
                        Text("Deactivate")
                            .font(LokipsFont.sans(15, .bold))
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .background(canSubmit ? Color.orange : Color.orange.opacity(0.4))
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                    }
                    .buttonStyle(.plain)
                    .disabled(!canSubmit || busy)
                    .accessibilityLabel("Deactivate")
                }
                .padding(20)
            }
            .navigationTitle("Deactivate your Lokips account?")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button("Cancel") { dismiss() } }
            }
            // Second step — the spec's "Are you sure? You can reactivate anytime."
            .alert("Are you sure?", isPresented: $confirming) {
                Button("Cancel", role: .cancel) {}
                Button("Yes, Deactivate", role: .destructive) { Task { await submit() } }
            } message: {
                Text("You can reactivate anytime by logging back in.")
            }
            .overlay { if busy { ProgressView().padding(24).background(.regularMaterial).clipShape(RoundedRectangle(cornerRadius: 12)) } }
        }
    }

    private func submit() async {
        busy = true
        defer { busy = false }
        error = nil
        do {
            try await service.deactivate(
                password: password, reason: reason,
                otherText: reason == "other" ? otherText : nil
            )
            onDeactivated()
        } catch let err as APIError {
            error = err.errorDescription ?? "Couldn't deactivate. Please try again."
        } catch {
            self.error = "Couldn't deactivate. Please try again."
        }
    }
}

// MARK: - Delete

struct DeleteAccountSheet: View {
    let onScheduled: (Int64?) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var reason = ""
    @State private var otherText = ""
    @State private var password = ""
    @State private var firstConfirm = false
    @State private var secondConfirm = false
    @State private var busy = false
    @State private var error: String?

    private let service = AccountService()
    private var canSubmit: Bool {
        !reason.isEmpty && !password.isEmpty && (reason != "other" || !otherText.trimmingCharacters(in: .whitespaces).isEmpty)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    AccountConsequenceBox(
                        title: "This is permanent after 31 days",
                        tint: .lokipsError,
                        items: [
                            "You have 31 days to change your mind",
                            "During that time your account behaves as deactivated",
                            "After 31 days, all data is permanently deleted",
                            "Your @username will NEVER be reusable",
                            "You will lose all posts and comments",
                            "You will lose all tools you published",
                            "You will lose all followers and followings",
                            "You will lose all ad campaigns and their data",
                        ]
                    )

                    AccountReasonPicker(
                        title: "Why are you deleting your account?",
                        options: AccountLeaveReason.delete,
                        reason: $reason,
                        otherText: $otherText
                    )

                    AccountPasswordField(password: $password)

                    if let error {
                        Text(error).font(LokipsFont.sans(13)).foregroundStyle(.lokipsError)
                    }

                    Button {
                        firstConfirm = true
                    } label: {
                        Text("Delete My Account")
                            .font(LokipsFont.sans(15, .bold))
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .background(canSubmit ? Color.lokipsError : Color.lokipsError.opacity(0.4))
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                    }
                    .buttonStyle(.plain)
                    .disabled(!canSubmit || busy)
                    .accessibilityLabel("Delete My Account")
                }
                .padding(20)
            }
            .navigationTitle("Delete your Lokips account permanently?")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button("Cancel") { dismiss() } }
            }
            // Double confirmation — the spec is explicit that one tap is not enough.
            .alert("Delete in 31 days?", isPresented: $firstConfirm) {
                Button("Cancel", role: .cancel) {}
                Button("Continue", role: .destructive) { secondConfirm = true }
            } message: {
                Text("This will permanently delete your account in 31 days. Continue?")
            }
            .alert("Are you absolutely sure?", isPresented: $secondConfirm) {
                Button("Cancel", role: .cancel) {}
                Button("Yes, delete my account", role: .destructive) { Task { await submit() } }
            } message: {
                Text("After 31 days everything is removed and cannot be recovered.")
            }
            .overlay { if busy { ProgressView().padding(24).background(.regularMaterial).clipShape(RoundedRectangle(cornerRadius: 12)) } }
        }
    }

    private func submit() async {
        busy = true
        defer { busy = false }
        error = nil
        do {
            let at = try await service.scheduleDeletion(
                password: password, reason: reason,
                otherText: reason == "other" ? otherText : nil
            )
            onScheduled(at)
        } catch let err as APIError {
            error = err.errorDescription ?? "Couldn't schedule deletion. Please try again."
        } catch {
            self.error = "Couldn't schedule deletion. Please try again."
        }
    }
}

// MARK: - Shared pieces

/// The bulleted "what happens" panel, tinted by severity.
struct AccountConsequenceBox: View {
    let title: String
    let tint: Color
    let items: [String]

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(LokipsFont.sans(12, .bold))
                .foregroundStyle(tint)
            ForEach(items, id: \.self) { item in
                HStack(alignment: .top, spacing: 8) {
                    Text("•").foregroundStyle(tint.opacity(0.7))
                    Text(item)
                        .font(LokipsFont.sans(12))
                        .foregroundStyle(.lokipsInk)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(tint.opacity(0.06))
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(tint.opacity(0.25), lineWidth: 1))
    }
}

/// Required reason, with the free-text box the "Other" option reveals.
struct AccountReasonPicker: View {
    let title: String
    let options: [(value: String, label: String)]
    @Binding var reason: String
    @Binding var otherText: String

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("\(title) *")
                .font(LokipsFont.sans(12, .semibold))
                .foregroundStyle(.lokipsMuted)
            ForEach(options, id: \.value) { option in
                Button { reason = option.value } label: {
                    HStack(spacing: 10) {
                        Image(systemName: reason == option.value ? "largecircle.fill.circle" : "circle")
                            .foregroundStyle(reason == option.value ? Color.lokipsBlue : Color.lokipsMuted)
                        Text(option.label)
                            .font(LokipsFont.sans(14))
                            .foregroundStyle(.lokipsInk)
                        Spacer(minLength: 0)
                    }
                    .padding(.vertical, 8)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(option.label)
            }
            if reason == "other" {
                TextField("Tell us more…", text: $otherText, axis: .vertical)
                    .lineLimit(2...4)
                    .font(LokipsFont.sans(14))
                    .padding(10)
                    .background(Color.lokipsHover)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
            }
        }
    }
}

/// Password re-confirmation, with the reset escape hatch (spec Case 5).
struct AccountPasswordField: View {
    @Binding var password: String
    @State private var showReset = false

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Confirm your password *")
                .font(LokipsFont.sans(12, .semibold))
                .foregroundStyle(.lokipsMuted)
            SecureField("Enter your password", text: $password)
                .textContentType(.password)
                .font(LokipsFont.sans(14))
                .padding(12)
                .frame(minHeight: 44)
                .background(Color.lokipsHover)
                .clipShape(RoundedRectangle(cornerRadius: 10))
            Button("Forgot your password?") { showReset = true }
                .font(LokipsFont.sans(12))
                .foregroundStyle(Color.lokipsBlue)
        }
        .sheet(isPresented: $showReset) { NavigationStack { ForgotPasswordView() } }
    }
}
