import SwiftUI

/// Apply form. Pre-fills name + email from AuthStore; collects the full web
/// `ApplyJobPage` field set (phone, current role, years of experience,
/// expected salary, notice period, why-interested, cover letter) and SENDS all
/// of it — `/apply` persists every field now, and the publisher opens the
/// application to read the answers back. A "Hot Apply" toggle spends one
/// hot-app credit and surfaces the application to the top of the inbox.
struct ApplyJobView: View {
    let job: Job
    var onApplied: () -> Void = {}

    @Environment(\.dismiss) private var dismiss
    @Environment(\.authStore) private var authStore

    /// Years-of-experience dropdown — mirrors the web `<select>` options.
    private static let experienceOptions = [
        "Fresher", "0-1 years", "1-2 years", "2-3 years", "3-4 years",
        "4-5 years", "5-6 years", "6-7 years", "7-8 years", "8+ years",
    ]

    @State private var phone: String = ""
    @State private var currentRole: String = ""
    @State private var experience: String = ""
    @State private var expectedSalary: String = ""
    @State private var noticePeriod: String = ""
    @State private var whyInterested: String = ""
    @State private var coverLetter: String = ""
    @State private var applyAsHot: Bool = false
    @State private var credits: JobCredits?
    @State private var isSubmitting = false
    @State private var showCredits = false
    @State private var error: String?

    private let service = JobService()

    var body: some View {
        Form {
            // Identity — sent with the application.
            Section {
                LabeledContent("Full name", value: authStore.user?.name ?? "")
                LabeledContent("Email", value: authStore.user?.email ?? "")
            } footer: {
                Text("Profile details are sent with your application.")
            }

            Section("Phone number") {
                TextField("+91 98765 43210", text: $phone).keyboardType(.phonePad)
            }

            Section("Current role / title") {
                TextField("e.g. Software Engineer at Google", text: $currentRole)
            }

            Section("Years of experience") {
                Menu {
                    ForEach(Self.experienceOptions, id: \.self) { opt in
                        Button(opt) { experience = opt }
                    }
                } label: {
                    HStack {
                        Text(experience.isEmpty ? "Select experience" : experience)
                            .font(LokipsFont.sans(15))
                            .foregroundStyle(experience.isEmpty ? Color.lokipsMuted : Color.lokipsInk)
                        Spacer()
                        Image(systemName: "chevron.down").font(.system(size: 12)).foregroundStyle(.lokipsMuted)
                    }
                }
            }

            Section("Expected salary") {
                TextField("e.g. ₹30L/yr", text: $expectedSalary)
            }

            Section("Notice period") {
                TextField("e.g. Immediate, 30 days, 2 months", text: $noticePeriod)
            }

            // Required — distinct from the optional cover letter (web validation).
            Section("Why are you interested? *") {
                TextField("Tell us why you're excited about this role…", text: $whyInterested, axis: .vertical)
                    .lineLimit(4...8)
            }

            // Cover letter (optional)
            Section("Cover letter") {
                TextField("Optional: share more about your background and interest…", text: $coverLetter, axis: .vertical)
                    .lineLimit(4...8)
            }

            Section {
                Toggle(isOn: $applyAsHot) {
                    VStack(alignment: .leading, spacing: 2) {
                        Label("Hot Apply", systemImage: "flame.fill")
                            .foregroundStyle(.orange)
                            .font(LokipsFont.sans(15, .semibold))
                        if let credits {
                            Text("\(credits.hotApps) credits left")
                                .font(.footnote)
                                .foregroundStyle(.lokipsMuted)
                        }
                    }
                }
                .disabled((credits?.hotApps ?? 0) == 0)
            } footer: {
                Text("Hot applications sort to the top of the publisher's inbox.")
            }

            if (credits?.hotApps ?? 0) == 0 {
                Section {
                    Button { showCredits = true } label: {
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
        .navigationDestination(isPresented: $showCredits) { JobCreditsView() }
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
                .disabled(whyInterested.trimmingCharacters(in: .whitespaces).isEmpty || isSubmitting)
            }
        }
        .task {
            credits = try? await service.credits()
            // Pre-fill the phone from the profile, like name + email above.
            if phone.isEmpty, let p = authStore.user?.phone, !p.isEmpty { phone = p }
        }
    }

    private func submit() async {
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }
        let why = trimmed(whyInterested)
        let letter = trimmed(coverLetter)
        do {
            try await service.apply(
                job.id,
                ApplyJobPayload(
                    // The two answers stay distinct: copying why-interested into
                    // the cover note made the publisher read the same paragraph
                    // twice (the card simply doesn't render when it's blank).
                    coverNote: letter ?? "",
                    isHot: applyAsHot,
                    phone: trimmed(phone),
                    currentRole: trimmed(currentRole),
                    experience: trimmed(experience),
                    expectedSalary: trimmed(expectedSalary),
                    noticePeriod: trimmed(noticePeriod),
                    whyInterested: why
                )
            )
            ToastCenter.shared.show("Application sent", systemImage: "checkmark.circle.fill", tint: .green)
            NotificationCenter.default.post(name: .lokipsJobApplied, object: nil)
            onApplied()
            dismiss()
        } catch let err as APIError {
            // 409 = already applied (stale Apply button). Say so and let the
            // caller re-read the job so the button corrects itself.
            if case .conflict = err {
                ToastCenter.shared.show(err.errorDescription ?? "You have already applied to this job.",
                                        systemImage: "exclamationmark.triangle.fill", tint: .red)
                NotificationCenter.default.post(name: .lokipsJobApplied, object: nil)
                onApplied()
                dismiss()
                return
            }
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }

    /// Trimmed, or nil when blank — nil fields are omitted from the payload.
    private func trimmed(_ s: String) -> String? {
        let t = s.trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? nil : t
    }
}

extension Notification.Name {
    /// An application was submitted (or the server said one already exists).
    /// Job lists re-read so their rows show the "Applied" state right away
    /// instead of offering Apply again until the next manual refresh.
    static let lokipsJobApplied = Notification.Name("LokipsJobApplied")
}
