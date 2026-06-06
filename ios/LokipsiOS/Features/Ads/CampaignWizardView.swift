import SwiftUI

/// 4-step ad-campaign creation wizard. Each step validates locally; the
/// "Pay" button on the last step is a mock — backend has no real payments.
/// Mirrors web's CampaignWizard.
struct CampaignWizardView: View {
    @Environment(\.dismiss) private var dismiss

    var onCreated: (AdCampaign) -> Void

    @State private var step: Step = .type
    @State private var type: AdCampaignType = .socialFeed
    @State private var subType: String = ""
    @State private var contentId: String = ""
    @State private var amount: Int = 500
    @State private var durationDays: Int = 7
    @State private var goal: AdGoal = .profileVisit
    @State private var websiteUrl: String = ""
    @State private var billingName: String = ""
    @State private var billingEmail: String = ""
    @State private var billingGst: String = ""
    @State private var isSubmitting = false
    @State private var error: String?

    private let service = AdService()

    enum Step: Int, CaseIterable { case type, content, budget, review }

    var body: some View {
        VStack(spacing: 0) {
            progressBar
            ScrollView {
                Group {
                    switch step {
                    case .type:    typeStep
                    case .content: contentStep
                    case .budget:  budgetStep
                    case .review:  reviewStep
                    }
                }
                .padding(20)
            }
            footer
        }
        .navigationTitle(stepTitle)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button("Cancel") { dismiss() }
            }
        }
    }

    private var stepTitle: String {
        switch step {
        case .type:    return "Step 1 of 4 — Format"
        case .content: return "Step 2 of 4 — Content"
        case .budget:  return "Step 3 of 4 — Budget"
        case .review:  return "Step 4 of 4 — Review"
        }
    }

    // MARK: - Progress

    private var progressBar: some View {
        HStack(spacing: 4) {
            ForEach(Step.allCases, id: \.rawValue) { s in
                Capsule()
                    .fill(s.rawValue <= step.rawValue ? Color(.label) : Color(.separator))
                    .frame(height: 4)
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 12)
    }

    // MARK: - Step bodies

    @ViewBuilder
    private var typeStep: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Where should this ad run?")
                .font(.system(size: 17, weight: .semibold))
            ForEach(AdCampaignType.allCases, id: \.self) { t in
                Button { type = t } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(prettyType(t)).font(.system(size: 15, weight: .semibold))
                            Text(descriptionFor(t)).font(.system(size: 13)).foregroundStyle(.secondary)
                        }
                        Spacer()
                        Image(systemName: type == t ? "checkmark.circle.fill" : "circle")
                            .foregroundStyle(type == t ? .blue : .secondary)
                    }
                    .padding(14)
                    .background(type == t ? Color.blue.opacity(0.08) : Color(.systemGray6))
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                }
                .buttonStyle(.plain)
            }
        }
    }

    @ViewBuilder
    private var contentStep: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("What's the call to action?")
                .font(.system(size: 17, weight: .semibold))
            Picker("Goal", selection: $goal) {
                ForEach(AdGoal.allCases, id: \.self) { g in
                    Text(prettyGoal(g)).tag(g)
                }
            }
            .pickerStyle(.segmented)

            if goal == .websiteVisit {
                TextField("Website URL", text: $websiteUrl)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .keyboardType(.URL)
                    .padding(12)
                    .background(Color(.systemGray6))
                    .clipShape(RoundedRectangle(cornerRadius: 12))
            }

            TextField("Promoted content ID (optional)", text: $contentId)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .padding(12)
                .background(Color(.systemGray6))
                .clipShape(RoundedRectangle(cornerRadius: 12))

            Text("Leave content ID blank to promote your profile in general.")
                .font(.footnote).foregroundStyle(.secondary)
        }
    }

    @ViewBuilder
    private var budgetStep: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Budget").font(.system(size: 17, weight: .semibold))
            VStack(alignment: .leading, spacing: 8) {
                Text("Daily budget").font(.subheadline).foregroundStyle(.secondary)
                Stepper("₹\(amount)", value: $amount, in: 100...100_000, step: 100)
            }
            VStack(alignment: .leading, spacing: 8) {
                Text("Duration").font(.subheadline).foregroundStyle(.secondary)
                Stepper("\(durationDays) day\(durationDays == 1 ? "" : "s")",
                       value: $durationDays, in: 1...90)
            }

            Divider().padding(.vertical, 4)

            VStack(alignment: .leading, spacing: 4) {
                Text("Estimated total")
                    .font(.subheadline).foregroundStyle(.secondary)
                Text("₹\(amount * durationDays)")
                    .font(.system(size: 28, weight: .bold))
            }
        }
    }

    @ViewBuilder
    private var reviewStep: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Review & pay").font(.system(size: 17, weight: .semibold))
            reviewRow("Format", prettyType(type))
            reviewRow("Goal", prettyGoal(goal))
            if goal == .websiteVisit, !websiteUrl.isEmpty {
                reviewRow("Website", websiteUrl)
            }
            if !contentId.isEmpty { reviewRow("Content", contentId) }
            reviewRow("Daily budget", "₹\(amount)")
            reviewRow("Duration", "\(durationDays) days")
            Divider().padding(.vertical, 6)
            reviewRow("Total", "₹\(amount * durationDays)", emphasized: true)

            Text("Billing (optional)").font(.system(size: 14, weight: .semibold)).foregroundStyle(.secondary)
                .padding(.top, 8)
            TextField("Name on invoice", text: $billingName)
                .padding(10).background(Color(.systemGray6)).clipShape(RoundedRectangle(cornerRadius: 10))
            TextField("Email", text: $billingEmail)
                .keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
                .padding(10).background(Color(.systemGray6)).clipShape(RoundedRectangle(cornerRadius: 10))
            TextField("GST number", text: $billingGst)
                .textInputAutocapitalization(.characters).autocorrectionDisabled()
                .padding(10).background(Color(.systemGray6)).clipShape(RoundedRectangle(cornerRadius: 10))

            if let error {
                Text(error).foregroundStyle(.red).font(.footnote)
            }

            Text("Payment is mocked in dev — the campaign activates immediately.")
                .font(.footnote)
                .foregroundStyle(.secondary)
                .padding(.top, 6)
        }
    }

    private func reviewRow(_ label: String, _ value: String, emphasized: Bool = false) -> some View {
        HStack {
            Text(label).font(.system(size: 14)).foregroundStyle(.secondary)
            Spacer()
            Text(value).font(.system(size: emphasized ? 17 : 14, weight: emphasized ? .bold : .regular))
        }
    }

    // MARK: - Footer

    private var footer: some View {
        HStack(spacing: 8) {
            if step != .type {
                Button { back() } label: {
                    Text("Back").frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .controlSize(.large)
            }
            Button {
                if step == .review {
                    Task { await submit() }
                } else {
                    next()
                }
            } label: {
                HStack {
                    if isSubmitting { ProgressView().tint(.white) }
                    Text(step == .review ? "Pay ₹\(amount * durationDays)" : "Continue")
                        .frame(maxWidth: .infinity)
                }
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            .disabled(!canAdvance || isSubmitting)
        }
        .padding(16)
    }

    private var canAdvance: Bool {
        switch step {
        case .type:    return true
        case .content: return goal != .websiteVisit || URL(string: websiteUrl) != nil
        case .budget:  return amount > 0 && durationDays > 0
        case .review:  return true
        }
    }

    private func next() {
        if let nextStep = Step(rawValue: step.rawValue + 1) {
            withAnimation { step = nextStep }
        }
    }

    private func back() {
        if let prev = Step(rawValue: step.rawValue - 1) {
            withAnimation { step = prev }
        }
    }

    private func submit() async {
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }
        let billing = (billingName.isEmpty && billingEmail.isEmpty && billingGst.isEmpty)
            ? nil
            : AdCampaign.Billing(
                name: billingName.isEmpty ? nil : billingName,
                email: billingEmail.isEmpty ? nil : billingEmail,
                gst: billingGst.isEmpty ? nil : billingGst
            )
        let payload = CreateAdCampaignPayload(
            type: type,
            subType: subType.isEmpty ? nil : subType,
            contentId: contentId.isEmpty ? nil : contentId,
            amount: amount,
            durationDays: durationDays,
            goal: goal,
            websiteUrl: websiteUrl.isEmpty ? nil : websiteUrl,
            billing: billing,
            status: .active
        )
        do {
            // Campaigns are created as drafts; they activate only when the ads
            // order is paid (dev auto-settles, so this resolves immediately).
            let campaign = try await service.create(payload)
            let outcome = await PaymentsService().purchase(kind: "ads", ref: ["campaignId": campaign.id])
            guard outcome == .paid else {
                error = "Payment not completed."
                return
            }
            onCreated(campaign)
            Haptics.success()
            ToastCenter.shared.show("Campaign launched", systemImage: "checkmark.circle.fill", tint: .green)
            dismiss()
        } catch let err as APIError {
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }

    // MARK: - Display helpers

    private func prettyType(_ type: AdCampaignType) -> String {
        switch type {
        case .socialFeed:    return "Social Feed"
        case .webNetwork:    return "Web Network"
        case .videos:        return "Videos"
        case .clubs:         return "Clubs"
        case .financeOffice: return "Finance Office"
        case .profile:       return "Profile"
        }
    }

    private func descriptionFor(_ type: AdCampaignType) -> String {
        switch type {
        case .socialFeed:    return "Native ads in users' feeds."
        case .webNetwork:    return "Display ads across Lokips Web Network."
        case .videos:        return "Pre-roll on video posts."
        case .clubs:         return "Sponsored posts inside relevant clubs."
        case .financeOffice: return "Finance-vertical placements."
        case .profile:       return "Sponsored profile suggestions."
        }
    }

    private func prettyGoal(_ goal: AdGoal) -> String {
        switch goal {
        case .profileVisit: return "Profile visit"
        case .websiteVisit: return "Website visit"
        case .message:      return "Direct message"
        }
    }
}
