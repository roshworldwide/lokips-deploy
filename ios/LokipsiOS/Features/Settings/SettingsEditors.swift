import SwiftUI

/// Edit your interest topics (web Settings → Content → Your Interests).
/// Persists to the backend via PATCH /users/me { interests }.
struct InterestsEditView: View {
    @Environment(\.authStore) private var authStore
    @Environment(\.dismiss) private var dismiss

    private let topics: [String] = [
        "AI & ML", "Web Dev", "Mobile Dev", "Blockchain", "Data Science",
        "Design", "DevOps", "Security", "Open Source", "Startups",
        "Gaming", "Finance", "Science", "Education", "Photography",
        "Technology", "Business", "News", "Creative", "Lifestyle",
    ]

    @State private var selected: Set<String> = []
    @State private var isSaving = false

    var body: some View {
        ScrollView {
            FlowLayout(spacing: 8) {
                ForEach(topics, id: \.self) { topic in
                    let on = selected.contains(topic)
                    Button {
                        if on { selected.remove(topic) } else { selected.insert(topic) }
                    } label: {
                        Text(topic)
                            .font(LokipsFont.sans(14, .medium))
                            .padding(.horizontal, 14).padding(.vertical, 8)
                            .foregroundStyle(on ? .white : Color.lokipsInk)
                            .background(on ? Color.lokipsBlue : Color.lokipsHover)
                            .clipShape(Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(16)
        }
        .background(Color.lokipsBackground)
        .navigationTitle("Your interests")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { Task { await save() } } label: {
                    if isSaving { ProgressView() } else { Text("Save").bold() }
                }
                .disabled(isSaving)
            }
        }
        .task { selected = Set(authStore.user?.interests ?? []) }
    }

    private func save() async {
        isSaving = true
        defer { isSaving = false }
        await authStore.updateProfile(UpdateProfilePayload(interests: Array(selected)))
        if authStore.lastError == nil {
            ToastCenter.shared.show("Interests updated", systemImage: "checkmark.circle.fill", tint: .green)
            dismiss()
        }
    }
}

/// Muted words manager (web Settings → Content → Muted Words). Client-side, like
/// the web (localStorage); used to hide posts containing these words.
struct MutedWordsView: View {
    @State private var words: [String] = MutedWords.all
    @State private var newWord = ""

    var body: some View {
        Form {
            Section {
                HStack {
                    TextField("Add a word or phrase", text: $newWord)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                    Button("Add") { add() }
                        .disabled(newWord.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            } footer: {
                Text("Posts containing these words are hidden from your feed.")
            }
            if !words.isEmpty {
                Section("Muted") {
                    ForEach(words, id: \.self) { w in Text(w) }
                        .onDelete { idx in
                            words.remove(atOffsets: idx); MutedWords.all = words
                        }
                }
            }
        }
        .navigationTitle("Muted words")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func add() {
        let w = newWord.trimmingCharacters(in: .whitespaces).lowercased()
        guard !w.isEmpty, !words.contains(w) else { return }
        words.append(w); MutedWords.all = words; newWord = ""
    }
}

/// Persistent muted-words list (UserDefaults `lokips_muted_words`).
enum MutedWords {
    private static let key = "lokips_muted_words"
    static var all: [String] {
        get { (UserDefaults.standard.array(forKey: key) as? [String]) ?? [] }
        set { UserDefaults.standard.set(newValue, forKey: key) }
    }
    static func isMuted(_ text: String) -> Bool {
        let lower = text.lowercased()
        return all.contains { lower.contains($0) }
    }
}
