import SwiftUI

/// Create a new job posting. Mirrors web's Post Job form.
struct PostJobView: View {
    @Environment(\.dismiss) private var dismiss

    var onPosted: ((Job) -> Void)?

    @State private var title: String = ""
    @State private var company: String = ""
    @State private var location: String = ""
    @State private var mode: JobMode = .remote
    @State private var type: JobType = .fullTime
    @State private var salary: String = ""
    @State private var experience: String = ""
    @State private var description: String = ""
    @State private var skillsRaw: String = ""
    @State private var isSubmitting = false
    @State private var error: String?

    private let service = JobService()

    var body: some View {
        Form {
            Section("The role") {
                TextField("Job title", text: $title)
                TextField("Company", text: $company)
                TextField("Location (e.g. Bengaluru, India)", text: $location)
            }
            Section("Logistics") {
                Picker("Work mode", selection: $mode) {
                    Text("Remote").tag(JobMode.remote)
                    Text("Hybrid").tag(JobMode.hybrid)
                    Text("On-site").tag(JobMode.onsite)
                }
                Picker("Employment type", selection: $type) {
                    Text("Full-time").tag(JobType.fullTime)
                    Text("Part-time").tag(JobType.partTime)
                    Text("Contract").tag(JobType.contract)
                    Text("Internship").tag(JobType.internship)
                }
                TextField("Salary (e.g. ₹25–40L/yr)", text: $salary)
                TextField("Experience (e.g. 3–5 years)", text: $experience)
            }
            Section("Description") {
                TextField("What the candidate will be doing", text: $description, axis: .vertical)
                    .lineLimit(5...12)
            }
            Section {
                TextField("Required skills (comma-separated)", text: $skillsRaw)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            } footer: {
                Text("Up to 30 skills.")
            }

            if let error {
                Section { Text(error).foregroundStyle(.red).font(.footnote) }
            }
        }
        .navigationTitle("Post a job")
        .navigationBarTitleDisplayMode(.inline)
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
    }

    private var canSubmit: Bool {
        title.trimmingCharacters(in: .whitespaces).count >= 3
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
            skills: skills
        )

        do {
            let job = try await service.create(payload)
            onPosted?(job)
            ToastCenter.shared.show("Job posted", systemImage: "checkmark.circle.fill", tint: .green)
            dismiss()
        } catch let err as APIError {
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }
}
