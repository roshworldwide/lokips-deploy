import SwiftUI
#if canImport(UIKit)
import PhotosUI
#endif

/// Edit the signed-in user's profile. Mirrors web `EditProfile.tsx`.
/// Key parity item: strip verification-mark characters from the Name field
/// on submit (not just on input change). Belt-and-suspenders from the
/// round-7 QA fix.
struct EditProfileView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.authStore) private var authStore

    @State private var name = ""
    @State private var bio = ""
    @State private var location = ""
    @State private var website = ""
    @State private var tagline = ""
    @State private var currentRole = ""
    @State private var professionalCompany = ""
    @State private var industry = ""
    @State private var openToWork = false
    @State private var isHiring = false
    @State private var avatarImage: UIImage?
    @State private var avatarURL: String?
    @State private var bannerImage: UIImage?
    @State private var bannerURL: String?

    @State private var avatarPicker: PhotosPickerItem?
    @State private var bannerPicker: PhotosPickerItem?
    @State private var isSubmitting = false
    @State private var uploadInProgress = false
    @State private var errorMessage: String?

    private let uploadService = UploadService()

    /// Characters disallowed in display names — checkmarks, crowns, badge
    /// emojis. Mirrors the web's VERIFY_CHARS regex.
    private static let verifyCharSet: CharacterSet = {
        var set = CharacterSet()
        set.insert(charactersIn: "✅✓✔☑👑♔♕🟡🟦🟨🔵")
        return set
    }()

    var body: some View {
        Form {
            Section {
                HStack {
                    Text("Photos")
                    Spacer()
                }
                avatarPickerRow
                bannerPickerRow
            }

            Section("About you") {
                TextField("Name", text: $name)
                    .textInputAutocapitalization(.words)
                    .onChange(of: name) { _, newValue in
                        let stripped = strip(newValue)
                        if stripped != newValue { name = stripped }
                    }
                TextField("Bio", text: $bio, axis: .vertical)
                    .lineLimit(3...6)
                TextField("Location", text: $location)
                TextField("Website", text: $website)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .keyboardType(.URL)
            }

            Section("Professional") {
                TextField("Tagline", text: $tagline)
                TextField("Current role", text: $currentRole)
                TextField("Company", text: $professionalCompany)
                TextField("Industry", text: $industry)
                Toggle("Open to work", isOn: $openToWork)
                Toggle("Hiring", isOn: $isHiring)
            }

            if let errorMessage {
                Section {
                    Text(errorMessage).foregroundStyle(.red).font(.footnote)
                }
            }
        }
        .navigationTitle("Edit profile")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button("Cancel") { dismiss() }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task { await save() }
                } label: {
                    if isSubmitting {
                        ProgressView().tint(.white)
                    } else {
                        Text("Save").bold()
                    }
                }
                .disabled(isSubmitting || uploadInProgress)
            }
        }
        .onAppear { hydrate() }
        .onChange(of: avatarPicker) { _, item in Task { let (img, url) = await loadImage(item); if let img { avatarImage = img }; if let url { avatarURL = url } } }
        .onChange(of: bannerPicker) { _, item in Task { let (img, url) = await loadImage(item); if let img { bannerImage = img }; if let url { bannerURL = url } } }
    }

    private var avatarPickerRow: some View {
        PhotosPicker(selection: $avatarPicker, matching: .images) {
            HStack {
                Text("Avatar")
                Spacer()
                if let image = avatarImage {
                    Image(uiImage: image).resizable().scaledToFill()
                        .frame(width: 40, height: 40).clipShape(Circle())
                } else {
                    UserAvatar(name: name, imageURL: authStore.user?.avatar)
                }
                Image(systemName: "chevron.right").foregroundStyle(.lokipsMuted).font(.footnote)
            }
        }
    }

    private var bannerPickerRow: some View {
        PhotosPicker(selection: $bannerPicker, matching: .images) {
            HStack {
                Text("Banner")
                Spacer()
                if let image = bannerImage {
                    Image(uiImage: image).resizable().scaledToFill()
                        .frame(width: 48, height: 32).clipShape(RoundedRectangle(cornerRadius: 6))
                } else if let banner = authStore.user?.banner, let url = URL(string: banner) {
                    AsyncImage(url: url) { phase in
                        if case .success(let img) = phase { img.resizable().scaledToFill() }
                        else { Color.lokipsHover }
                    }
                    .frame(width: 48, height: 32).clipShape(RoundedRectangle(cornerRadius: 6))
                } else {
                    RoundedRectangle(cornerRadius: 6)
                        .fill(Color.lokipsHover).frame(width: 48, height: 32)
                }
                Image(systemName: "chevron.right").foregroundStyle(.lokipsMuted).font(.footnote)
            }
        }
    }

    private func hydrate() {
        guard let user = authStore.user else { return }
        name = user.name
        bio = user.bio
        location = user.location ?? ""
        website = user.website ?? ""
        tagline = user.tagline ?? ""
        currentRole = user.currentRole ?? ""
        professionalCompany = user.professionalCompany ?? ""
        industry = user.industry ?? ""
        openToWork = user.openToWork
        isHiring = user.isHiring
        avatarURL = user.avatar
        bannerURL = user.banner
    }

    /// Loads + uploads the picked image, returning (preview, uploadedURL).
    /// Returns the values rather than mutating `@State` via `inout` (which can't
    /// cross an `async` boundary on a `@MainActor` view).
    private func loadImage(_ item: PhotosPickerItem?) async -> (UIImage?, String?) {
        guard let item else { return (nil, nil) }
        guard let data = try? await item.loadTransferable(type: Data.self),
              let img = UIImage(data: data) else { return (nil, nil) }
        uploadInProgress = true
        defer { uploadInProgress = false }
        do {
            let resp = try await uploadService.uploadImage(img)
            return (img, resp.url)
        } catch {
            errorMessage = "Image upload failed."
            return (nil, nil)
        }
    }

    private func save() async {
        errorMessage = nil
        isSubmitting = true
        defer { isSubmitting = false }

        let payload = UpdateProfilePayload(
            name: strip(name).trimmingCharacters(in: .whitespaces),
            bio: bio.trimmingCharacters(in: .whitespaces),
            avatar: avatarURL,
            banner: bannerURL,
            tagline: tagline.isEmpty ? nil : tagline,
            industry: industry.isEmpty ? nil : industry,
            currentRole: currentRole.isEmpty ? nil : currentRole,
            professionalCompany: professionalCompany.isEmpty ? nil : professionalCompany,
            website: website.isEmpty ? nil : website,
            location: location.isEmpty ? nil : location,
            openToWork: openToWork,
            isHiring: isHiring
        )

        await authStore.updateProfile(payload)
        if let err = authStore.lastError {
            errorMessage = err.errorDescription
        } else {
            ToastCenter.shared.show("Profile updated", systemImage: "checkmark.circle.fill", tint: .green)
            dismiss()
        }
    }

    private func strip(_ s: String) -> String {
        // Drop bad chars; preserve everything else (including multi-space).
        return s.unicodeScalars.filter { !Self.verifyCharSet.contains($0) }.map(Character.init).reduce(into: "") { $0.append($1) }
    }
}

#Preview {
    NavigationStack { EditProfileView() }
        .environment(\.authStore, AuthStore())
}
