import SwiftUI

/// Create a new job posting. Mirrors web's Post Job form.
struct PostJobView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.authStore) private var authStore

    var onPosted: ((Job) -> Void)?

    @State private var title: String = ""
    @State private var company: String = ""
    @State private var location: String = ""
    @State private var mode: JobMode = .remote
    @State private var type: JobType = .fullTime
    @State private var salary: String = ""
    @State private var experience: String = ""
    @State private var description: String = ""
    // Details — collected for structural parity with the web Post-a-Job form.
    // NOT sent: `CreateJobBody` is `.strict()` server-side and has no such
    // columns, and neither web nor Android sends them either.
    @State private var responsibilities: String = ""
    @State private var requirements: String = ""
    @State private var benefits: String = ""
    @State private var skillsRaw: String = ""
    // Application — same story: client-side only, for form parity.
    @State private var applicationDeadline: String = ""
    @State private var contactEmail: String = ""
    @State private var website: String = ""
    /// Spends one hot-job credit on submit (web/Android "🔥 Post as HOT Job").
    @State private var postAsHot = false
    @State private var credits: JobCredits?
    @State private var showCredits = false
    @State private var isSubmitting = false
    @State private var error: String?

    private let service = JobService()

    private var hotJobs: Int { credits?.hotJobs ?? 0 }

    var body: some View {
        Form {
            Section("The role") {
                TextField("Job title", text: $title)
                TextField("Company", text: $company)
                TextField("Location (e.g. Bengaluru, India)", text: $location)
            }
            Section("Logistics") {
                Picker("Work mode", selection: $mode) {
                    ForEach(JobMode.allCases, id: \.self) { m in
                        Text(m.displayName).tag(m)
                    }
                }
                // Full-time, Part-time, Internship, Contract — the web ordering.
                Picker("Employment type", selection: $type) {
                    ForEach(JobType.displayOrder, id: \.self) { t in
                        Text(t.displayName).tag(t)
                    }
                }
                TextField("Salary (e.g. ₹25–40L/yr)", text: $salary)
                TextField("Experience (e.g. 3–5 years)", text: $experience)
            }
            Section {
                TextField("What the candidate will be doing", text: $description, axis: .vertical)
                    .lineLimit(5...12)
            } header: {
                // "✨ Ask AI" JD generation affordance (parity with web; coming soon).
                HStack {
                    Text("Description")
                    Spacer()
                    Button {
                        ToastCenter.shared.show("AI JD generation is coming soon",
                                                systemImage: "sparkles", tint: .orange)
                    } label: {
                        HStack(spacing: 4) {
                            Image(systemName: "sparkles").font(.system(size: 12))
                            Text("Ask AI").font(LokipsFont.sans(13, .bold))
                        }
                        .foregroundStyle(.white)
                        .padding(.horizontal, 12).padding(.vertical, 6)
                        .background(Color.orange)
                        .clipShape(Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
            Section("Details") {
                detailField("Key responsibilities",
                            placeholder: "• Lead development of…\n• Collaborate with…",
                            text: $responsibilities)
                detailField("Requirements",
                            placeholder: "• B.Tech in CS\n• 3+ years Python…",
                            text: $requirements)
                detailField("Benefits & perks",
                            placeholder: "• Health insurance\n• Stock options…",
                            text: $benefits,
                            lines: 3...6)
            }
            Section {
                TextField("Required skills (comma-separated)", text: $skillsRaw)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            } footer: {
                Text("Up to 30 skills.")
            }

            Section {
                TextField("Application deadline (e.g. 2026-08-31)", text: $applicationDeadline)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                TextField("Contact email", text: $contactEmail)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                TextField("Company website (company.com)", text: $website)
                    .keyboardType(.URL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .onSubmit { normalizeWebsite() }
            } header: {
                Text("Application")
            } footer: {
                Text("https:// is added automatically.")
            }

            hotJobSection

            if let error {
                Section { Text(error).foregroundStyle(.red).font(.footnote) }
            }
        }
        .navigationTitle("Post a job")
        .navigationBarTitleDisplayMode(.inline)
        .navigationDestination(isPresented: $showCredits) { JobCreditsView() }
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button("Cancel") { dismiss() }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task { await submit() }
                } label: {
                    if isSubmitting { ProgressView() } else { Text("Post").bold() }
                }
                .disabled(!canSubmit || isSubmitting)
            }
        }
        .task {
            // The hot-job balance gates the "Post as HOT Job" toggle below.
            credits = try? await service.credits()
            // Prefill the contact email from the profile, like web does.
            if contactEmail.isEmpty, let e = authStore.user?.email { contactEmail = e }
        }
    }

    /// "🔥 Post as HOT Job" — pins the new listing to the top of /work for the
    /// price of one credit. Disabled (with a route to ✦ Luxury) at zero.
    private var hotJobSection: some View {
        Section {
            Toggle(isOn: $postAsHot) {
                VStack(alignment: .leading, spacing: 2) {
                    Label("Post as HOT Job", systemImage: "flame.fill")
                        .foregroundStyle(.orange)
                        .font(LokipsFont.sans(15, .semibold))
                    if hotJobs > 0 {
                        Text("Pin at top of feed & search · \(hotJobs) available")
                            .font(.footnote)
                            .foregroundStyle(.lokipsMuted)
                    }
                }
            }
            .disabled(hotJobs == 0)

            if hotJobs == 0 {
                Button { showCredits = true } label: {
                    Text("No credits — buy in ✦ Luxury")
                        .font(.footnote)
                        .foregroundStyle(.lokipsBlue)
                }
            }
        }
    }

    /// Labelled multi-line field — the Details section's three inputs sit behind
    /// a muted caption the way Android's `FormSection("Details")` renders them.
    private func detailField(_ label: String, placeholder: String,
                             text: Binding<String>,
                             lines: ClosedRange<Int> = 4...8) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
            TextField(placeholder, text: text, axis: .vertical)
                .lineLimit(lines)
        }
    }

    private var canSubmit: Bool {
        title.trimmingCharacters(in: .whitespaces).count >= 3
    }

    /// "company.com" → "https://company.com" (web does this on blur).
    private func normalizeWebsite() {
        let value = website.trimmingCharacters(in: .whitespaces)
        guard !value.isEmpty,
              !value.hasPrefix("http://"), !value.hasPrefix("https://"),
              value.contains(".") else { return }
        website = "https://" + value
    }

    private func submit() async {
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }

        let skills = skillsRaw
            .split(separator: ",")
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }

        let payload = CreateJobPayload(
            title: title.trimmingCharacters(in: .whitespaces),
            company: company.isEmpty ? nil : company,
            location: location.isEmpty ? nil : location,
            mode: mode,
            type: type,
            salary: salary.isEmpty ? nil : salary,
            experience: experience.isEmpty ? nil : experience,
            description: description,
            skills: skills,
            // Same recipe as web: type, mode, then skills, capped at 6 — this is
            // what the feed row renders as tag chips.
            tags: Array(([type.displayName, mode.displayName] + skills).prefix(6))
        )

        do {
            var job = try await service.create(payload)
            // Spend one hot-job credit to pin the new listing. A failure here
            // must not fail the post — the job is already live, just not hot.
            if postAsHot {
                do {
                    try await service.promote(job.id)
                    job.isHot = true
                } catch {}
            }
            onPosted?(job)
            ToastCenter.shared.show(postAsHot ? "🔥 Hot job posted" : "Job posted",
                                    systemImage: "checkmark.circle.fill", tint: .green)
            dismiss()
        } catch let err as APIError {
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }
}
