import SwiftUI

/// Form to create a new club. Calls back with the created Club on success
/// so the parent can navigate into ClubDetailView.
struct CreateClubView: View {
    @Environment(\.dismiss) private var dismiss

    var onCreated: (Club) -> Void

    @State private var name: String = ""
    @State private var description: String = ""
    @State private var category: String = ""
    @State private var isPrivate: Bool = false
    @State private var requiresApproval: Bool = false
    @State private var tagsRaw: String = ""
    @State private var isSubmitting: Bool = false
    @State private var error: String?

    private let service = ClubService()

    var body: some View {
        Form {
            Section("Identity") {
                TextField("Name", text: $name)
                TextField("Description", text: $description, axis: .vertical)
                    .lineLimit(3...6)
                TextField("Category (e.g. Engineering)", text: $category)
                    .textInputAutocapitalization(.words)
            }

            Section("Privacy") {
                Toggle("Private club", isOn: $isPrivate)
                if isPrivate {
                    Toggle("Require admin approval", isOn: $requiresApproval)
                }
            }

            Section("Tags") {
                TextField("comma,separated,tags", text: $tagsRaw)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                Text("Up to 20 tags. Used for discovery.")
                    .font(.footnote)
                    .foregroundStyle(.lokipsMuted)
            }

            if let error {
                Section { Text(error).foregroundStyle(.red).font(.footnote) }
            }
        }
        .navigationTitle("New club")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button("Cancel") { dismiss() }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task { await submit() }
                } label: {
                    if isSubmitting { ProgressView() } else { Text("Create").bold() }
                }
                .disabled(!canSubmit || isSubmitting)
            }
        }
    }

    private var canSubmit: Bool {
        name.trimmingCharacters(in: .whitespaces).count >= 2
    }

    private func submit() async {
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }

        let tags = tagsRaw
            .split(separator: ",")
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }

        let payload = CreateClubPayload(
            name: name.trimmingCharacters(in: .whitespaces),
            description: description.trimmingCharacters(in: .whitespaces),
            category: category.trimmingCharacters(in: .whitespaces).isEmpty ? nil : category.trimmingCharacters(in: .whitespaces).lowercased(),
            isPrivate: isPrivate,
            requiresApproval: isPrivate && requiresApproval,
            tags: tags
        )

        do {
            let club = try await service.create(payload)
            onCreated(club)
        } catch let err as APIError {
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }
}

#Preview {
    NavigationStack { CreateClubView(onCreated: { _ in }) }
}
