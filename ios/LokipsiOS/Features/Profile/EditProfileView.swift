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
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                // Banner with overlapping avatar (web EditProfile header).
                ZStack(alignment: .bottomLeading) {
                    bannerView.frame(height: 150).frame(maxWidth: .infinity).clipped()
                    avatarView.padding(.leading, 16).offset(y: 48)
                }
                .padding(.bottom, 52)

                VStack(alignment: .leading, spacing: 18) {
                    nameField
                    bioField
                    labeledField("Location", text: $location, placeholder: "Where are you based?")
                    labeledField("Website", text: $website, placeholder: "https://yourwebsite.com", url: true)

                    Text("Professional")
                        .font(LokipsFont.sans(17, .bold)).foregroundStyle(.lokipsInk)
                        .padding(.top, 4)
                    labeledField("Tagline", text: $tagline, placeholder: "A short headline")
                    labeledField("Current role", text: $currentRole, placeholder: "e.g. iOS Engineer")
                    labeledField("Company", text: $professionalCompany, placeholder: "Where you work")
                    labeledField("Industry", text: $industry, placeholder: "e.g. Technology")
                    Toggle("Open to work", isOn: $openToWork).tint(.lokipsBlue)
                    Toggle("Hiring", isOn: $isHiring).tint(.lokipsBlue)

                    if let errorMessage {
                        Text(errorMessage).foregroundStyle(.lokipsError).font(LokipsFont.sans(13))
                    }
                }
                .padding(.horizontal, 20)
            }
            .padding(.bottom, 32)
        }
        .background(Color.lokipsBackground.ignoresSafeArea())
        .navigationTitle("Edit profile")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) { Button("Cancel") { dismiss() } }
            ToolbarItem(placement: .topBarTrailing) {
                Button { Task { await save() } } label: {
                    if isSubmitting { ProgressView() } else { Text("Save").bold() }
                }
                .disabled(isSubmitting || uploadInProgress)
            }
        }
        .onAppear { hydrate() }
        .onChange(of: avatarPicker) { _, item in Task { let (img, url) = await loadImage(item); if let img { avatarImage = img }; if let url { avatarURL = url } } }
        .onChange(of: bannerPicker) { _, item in Task { let (img, url) = await loadImage(item); if let img { bannerImage = img }; if let url { bannerURL = url } } }
    }

    // MARK: - Header (banner + avatar)

    private var bannerView: some View {
        PhotosPicker(selection: $bannerPicker, matching: .images) {
            ZStack {
                Group {
                    if let image = bannerImage {
                        Image(uiImage: image).resizable().scaledToFill()
                    } else if let banner = bannerURL ?? authStore.user?.banner, !banner.isEmpty, let url = URL(string: banner) {
                        AsyncImage(url: url) { phase in
                            if case .success(let img) = phase { img.resizable().scaledToFill() } else { bannerGradient }
                        }
                    } else { bannerGradient }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity).clipped()
                Color.black.opacity(0.18)
                Image(systemName: "camera.fill").font(.system(size: 22)).foregroundStyle(.white)
            }
        }
        .buttonStyle(.plain)
    }

    private var bannerGradient: some View {
        LinearGradient(colors: [Color.lokipsBlue.opacity(0.25), Color.lokipsBlue.opacity(0.08)],
                       startPoint: .leading, endPoint: .trailing)
    }

    private var avatarView: some View {
        PhotosPicker(selection: $avatarPicker, matching: .images) {
            ZStack {
                Group {
                    if let image = avatarImage {
                        Image(uiImage: image).resizable().scaledToFill().frame(width: 96, height: 96).clipShape(Circle())
                    } else {
                        UserAvatar(name: name, imageURL: avatarURL ?? authStore.user?.avatar, size: 96)
                    }
                }
                .overlay(Circle().stroke(Color.lokipsBackground, lineWidth: 4))
                Circle().fill(Color.black.opacity(0.3)).frame(width: 96, height: 96)
                Image(systemName: "camera.fill").font(.system(size: 18)).foregroundStyle(.white)
            }
        }
        .buttonStyle(.plain)
    }

    // MARK: - Fields

    private var nameField: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Name").font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
            TextField("Your name", text: $name)
                .textInputAutocapitalization(.words)
                .textFieldStyle(LokipsTextFieldStyle())
                .onChange(of: name) { _, v in
                    var s = strip(v); if s.count > 50 { s = String(s.prefix(50)) }; if s != v { name = s }
                }
            counterText(name.count, 50)
        }
    }

    private var bioField: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Bio").font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
            TextField("Tell us about yourself", text: $bio, axis: .vertical)
                .lineLimit(3...6)
                .textFieldStyle(LokipsTextFieldStyle())
                .onChange(of: bio) { _, v in if v.count > 160 { bio = String(v.prefix(160)) } }
            counterText(bio.count, 160)
        }
    }

    private func labeledField(_ label: String, text: Binding<String>, placeholder: String = "", url: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
            TextField(placeholder, text: text)
                .textInputAutocapitalization(url ? .never : .sentences)
                .autocorrectionDisabled(url)
                .keyboardType(url ? .URL : .default)
                .textFieldStyle(LokipsTextFieldStyle())
        }
    }

    private func counterText(_ n: Int, _ max: Int) -> some View {
        Text("\(n)/\(max)").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            .frame(maxWidth: .infinity, alignment: .trailing)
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
