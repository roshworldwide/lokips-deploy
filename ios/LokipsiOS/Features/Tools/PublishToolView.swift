import SwiftUI
#if canImport(UIKit)
import PhotosUI
#endif

struct PublishToolView: View {
    @Environment(\.dismiss) private var dismiss

    var onCreated: ((Tool) -> Void)?

    @State private var name: String = ""
    @State private var tagline: String = ""
    @State private var description: String = ""
    @State private var category: String = ""
    @State private var websiteUrl: String = ""
    @State private var priceText: String = ""
    @State private var isPublished: Bool = false
    @State private var tagsRaw: String = ""
    @State private var pickerItem: PhotosPickerItem?
    @State private var heroImage: UIImage?
    @State private var heroURL: String?
    @State private var isUploading = false
    @State private var isSubmitting = false
    @State private var error: String?

    private let service = ToolService()
    private let uploads = UploadService()

    var body: some View {
        Form {
            Section("Identity") {
                TextField("Name", text: $name)
                TextField("Tagline", text: $tagline)
                TextField("Category (e.g. AI, Productivity)", text: $category)
                    .textInputAutocapitalization(.words)
            }
            Section("Cover image") {
                PhotosPicker(selection: $pickerItem, matching: .images) {
                    HStack {
                        if let img = heroImage {
                            Image(uiImage: img).resizable().scaledToFill()
                                .frame(width: 64, height: 40)
                                .clipShape(RoundedRectangle(cornerRadius: 6))
                        } else {
                            RoundedRectangle(cornerRadius: 6)
                                .fill(Color.lokipsHover)
                                .frame(width: 64, height: 40)
                                .overlay(Image(systemName: "photo").foregroundStyle(.lokipsMuted))
                        }
                        Text(heroImage == nil ? "Choose image" : "Change image")
                        Spacer()
                        if isUploading { ProgressView() }
                    }
                }
            }
            Section("Details") {
                TextField("Description", text: $description, axis: .vertical)
                    .lineLimit(4...10)
                TextField("Website URL", text: $websiteUrl)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .keyboardType(.URL)
                TextField("Price in ₹ (0 for free)", text: $priceText)
                    .keyboardType(.numberPad)
            }
            Section("Tags") {
                TextField("comma,separated", text: $tagsRaw)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            }
            Section {
                Toggle("Publish immediately", isOn: $isPublished)
            } footer: {
                Text("Drafts are visible to you only; publish to surface in /Services.")
            }
            if let error {
                Section { Text(error).foregroundStyle(.red).font(.footnote) }
            }
        }
        .navigationTitle("Publish tool")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button("Cancel") { dismiss() }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task { await submit() }
                } label: {
                    if isSubmitting { ProgressView() } else { Text("Publish").bold() }
                }
                .disabled(!canSubmit || isSubmitting || isUploading)
            }
        }
        .onChange(of: pickerItem) { _, item in Task { await loadImage(item) } }
    }

    private var canSubmit: Bool {
        name.trimmingCharacters(in: .whitespaces).count >= 2
    }

    private func loadImage(_ item: PhotosPickerItem?) async {
        guard let item,
              let data = try? await item.loadTransferable(type: Data.self),
              let img = UIImage(data: data) else { return }
        heroImage = img
        isUploading = true
        defer { isUploading = false }
        do {
            let resp = try await uploads.uploadImage(img)
            heroURL = resp.url
        } catch {
            heroImage = nil
            self.error = "Image upload failed"
        }
    }

    private func submit() async {
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }
        let tags = tagsRaw
            .split(separator: ",")
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
        let price = Int(priceText.trimmingCharacters(in: .whitespaces)) ?? 0
        let payload = CreateToolPayload(
            name: name.trimmingCharacters(in: .whitespaces),
            tagline: tagline.trimmingCharacters(in: .whitespaces),
            description: description.trimmingCharacters(in: .whitespaces),
            category: category.isEmpty ? nil : category.lowercased(),
            image: heroURL,
            websiteUrl: websiteUrl.isEmpty ? nil : websiteUrl,
            priceInr: price,
            isPublished: isPublished,
            tags: tags
        )
        do {
            let tool = try await service.create(payload)
            onCreated?(tool)
            ToastCenter.shared.show("Tool published", systemImage: "checkmark.circle.fill", tint: .green)
            dismiss()
        } catch let err as APIError {
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }
}
