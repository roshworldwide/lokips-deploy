import SwiftUI
#if canImport(UIKit)
import PhotosUI
#endif
import UniformTypeIdentifiers

/// Edit the signed-in user's profile — port of Android `EditProfileScreen` /
/// web `EditProfile.tsx`. Company accounts get the company field set
/// (name/tagline/description/industry/size/contact/address + Hiring); the
/// individual branch gets birthday, skills and the
/// "💼 Professional Details (Optional)" card with the company autocomplete,
/// industry/experience dropdowns, certifications and the work toggles.
struct EditProfileView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.authStore) private var authStore

    /// A single certification row — mirrors web `{ name, file }`.
    struct Cert: Hashable {
        var name: String
        var file: String = ""
    }

    /// Purple used for the Hiring toggle/badge, matching web (#7C3AED).
    private static let hiringPurple = Color(hex: 0x7C3AED)

    // Account type drives which field set is rendered.
    @State private var isCompany = false

    // Shared / individual fields
    @State private var name = ""
    @State private var bio = ""
    @State private var location = ""
    @State private var website = ""
    @State private var birthday = ""
    @State private var skills = ""
    @State private var tagline = ""
    @State private var currentRole = ""
    @State private var professionalCompany = ""
    @State private var industry = ""
    @State private var experience = ""
    @State private var education = ""
    @State private var portfolio = ""
    @State private var achievements = ""
    @State private var certifications: [Cert] = []
    @State private var certName = ""
    @State private var showCertImporter = false
    @State private var openToWork = false
    @State private var isHiring = false

    // Company-only fields
    @State private var companyName = ""
    @State private var companyDescription = ""
    @State private var companySize = ""
    @State private var email = ""
    @State private var phone = ""
    @State private var country = ""
    @State private var city = ""
    @State private var address = ""

    // Images
    @State private var avatarImage: UIImage?
    @State private var avatarURL: String?
    @State private var bannerImage: UIImage?
    @State private var bannerURL: String?
    @State private var avatarPicker: PhotosPickerItem?
    @State private var bannerPicker: PhotosPickerItem?
    /// Which tile is currently uploading, so only that one shows a spinner.
    @State private var uploadingAvatar = false
    @State private var uploadingBanner = false

    @State private var isSubmitting = false
    @State private var errorMessage: String?

    /// Id of the account the form was seeded from. `.onAppear` fires again
    /// every time a pushed child (Professional Details) is popped, and a
    /// re-hydrate there would reset every field to the server's values —
    /// silently discarding what the user typed, and reverting a
    /// just-uploaded avatar/banner (those live in local state until Save).
    /// Keyed on the user id, so switching accounts still re-seeds.
    /// Mirrors web `seededForUserId` (EditProfile.tsx) and Android's
    /// once-per-VM `init` seed (EditProfileViewModel.kt).
    @State private var seededUserId: String?

    private let uploadService = UploadService()

    private var uploadInProgress: Bool { uploadingAvatar || uploadingBanner }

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
                // Banner + overlapping avatar, both tappable to change.
                ZStack(alignment: .bottomLeading) {
                    bannerView.frame(height: 150).frame(maxWidth: .infinity).clipped()
                    avatarView.padding(.leading, 16).offset(y: 48)
                }
                .padding(.bottom, 52)

                VStack(alignment: .leading, spacing: 18) {
                    // Common fields (both account types).
                    labeled("Name", counter: "\(name.count)/50") {
                        TextField("Your name", text: $name)
                            .textInputAutocapitalization(.words)
                            .textFieldStyle(LokipsTextFieldStyle())
                            .onChange(of: name) { _, v in
                                let s = String(strip(v).prefix(50))
                                if s != v { name = s }
                            }
                    }
                    labeled("Bio", counter: "\(bio.count)/160") {
                        TextField("Tell us about yourself", text: $bio, axis: .vertical)
                            .lineLimit(3...6)
                            .textFieldStyle(LokipsTextFieldStyle())
                            .onChange(of: bio) { _, v in clamp($bio, v, 160) }
                    }
                    labeled("Location") {
                        plainField("Where are you based?", text: $location, limit: 30)
                    }
                    labeled("Website") {
                        urlField("https://yourwebsite.com", text: $website, limit: 100)
                    }

                    if !isCompany {
                        // Birthday (individual only).
                        labeled("Birthday", helper: "This won't be shown publicly. It helps us show you relevant content and ads.") {
                            TextField("YYYY-MM-DD", text: $birthday)
                                .keyboardType(.numbersAndPunctuation)
                                .textFieldStyle(LokipsTextFieldStyle())
                        }
                    }

                    if isCompany {
                        companyForm
                    } else {
                        // Skills (individual only).
                        labeled("Skills", helper: "Add up to 5 skills that represent your expertise") {
                            plainField("AI, Machine Learning, Python (comma separated)", text: $skills, limit: 100)
                        }
                        professionalDetailsCard
                    }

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
        .onChange(of: avatarPicker) { _, item in Task { await upload(item, avatar: true) } }
        .onChange(of: bannerPicker) { _, item in Task { await upload(item, avatar: false) } }
        .fileImporter(isPresented: $showCertImporter, allowedContentTypes: [.pdf]) { result in
            // Android parity: picking a PDF adds the row with the typed name;
            // the file itself isn't uploaded (certifications aren't in the
            // backend update schema yet).
            if case .success = result {
                addCertification(certName.isEmpty ? "Certificate" : certName)
                certName = ""
            }
        }
    }

    // MARK: - Header (banner + avatar)

    private var bannerView: some View {
        PhotosPicker(selection: $bannerPicker, matching: .images) {
            ZStack {
                Group {
                    if let image = bannerImage {
                        Image(uiImage: image).resizable().scaledToFill()
                    } else if let banner = bannerURL, !banner.isEmpty, let url = URL(string: banner) {
                        CachedImage(url: url) { phase in
                            if case .success(let img) = phase { img.resizable().scaledToFill() } else { bannerGradient }
                        }
                    } else { bannerGradient }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity).clipped()
                Color.black.opacity(0.18)
                if uploadingBanner {
                    ProgressView().tint(.white)
                } else {
                    HStack(spacing: 16) {
                        Image(systemName: "camera.fill")
                            .font(.system(size: 22)).foregroundStyle(.white)
                            .frame(width: 40, height: 40)
                            .background(Color.black.opacity(0.5)).clipShape(Circle())
                        // Banner remove (X) — clears the current banner. Mirrors web.
                        if (bannerURL != nil && !(bannerURL ?? "").isEmpty) || bannerImage != nil {
                            Button {
                                bannerURL = nil
                                bannerImage = nil
                            } label: {
                                Image(systemName: "xmark")
                                    .font(.system(size: 18)).foregroundStyle(.white)
                                    .frame(width: 40, height: 40)
                                    .background(Color.black.opacity(0.5)).clipShape(Circle())
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("Remove banner")
                        }
                    }
                }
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
                        UserAvatar(name: name, imageURL: avatarURL, size: 96)
                    }
                }
                .overlay(Circle().stroke(Color.lokipsBackground, lineWidth: 4))
                Circle().fill(Color.black.opacity(0.3)).frame(width: 96, height: 96)
                if uploadingAvatar {
                    ProgressView().tint(.white)
                } else {
                    Image(systemName: "camera.fill").font(.system(size: 18)).foregroundStyle(.white)
                }
            }
        }
        .buttonStyle(.plain)
    }

    // MARK: - Company branch

    /// Company-account field set. Mirrors the web `isCompany` branch.
    @ViewBuilder
    private var companyForm: some View {
        labeled("Company Name") {
            TextField("Your Company Name", text: $companyName)
                .textFieldStyle(LokipsTextFieldStyle())
                .onChange(of: companyName) { _, v in
                    let s = String(strip(v).prefix(100))
                    if s != v { companyName = s }
                }
        }
        labeled("Tagline") {
            plainField("A short tagline for your company", text: $tagline, limit: 100)
        }
        labeled("Description", counter: "\(companyDescription.count)/500") {
            TextField("Describe your company", text: $companyDescription, axis: .vertical)
                .lineLimit(3...8)
                .textFieldStyle(LokipsTextFieldStyle())
                .onChange(of: companyDescription) { _, v in clamp($companyDescription, v, 500) }
        }
        labeled("Industry") {
            plainField("Technology, Finance, etc.", text: $industry, limit: 50)
        }
        labeled("Company Size") {
            plainField("1-10 employees, 11-50 employees, etc.", text: $companySize, limit: 50)
        }
        labeled("Company Email") {
            TextField("contact@company.com", text: $email)
                .keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
                .textFieldStyle(LokipsTextFieldStyle())
                .onChange(of: email) { _, v in clamp($email, v, 100) }
        }
        labeled("Phone") {
            TextField("+91 1234567890", text: $phone)
                .keyboardType(.phonePad)
                .textFieldStyle(LokipsTextFieldStyle())
                .onChange(of: phone) { _, v in clamp($phone, v, 20) }
        }
        labeled("Country") {
            plainField("India", text: $country, limit: 50)
        }
        labeled("City") {
            plainField("Mumbai", text: $city, limit: 50)
        }
        labeled("Address") {
            plainField("123 Street, Wadala, 400031", text: $address, limit: 200)
        }

        // Hiring toggle (company).
        toggleRow(
            label: "Hiring?",
            subtitle: "Shows a purple badge on your profile",
            isOn: $isHiring,
            tint: Self.hiringPurple
        )
        .padding(16)
        .background(Color.lokipsSurface)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
    }

    // MARK: - Individual "💼 Professional Details (Optional)" card

    private var professionalDetailsCard: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 8) {
                Text("💼").font(LokipsFont.sans(20))
                Text("Professional Details").font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk)
                Text("(Optional)").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            }

            labeled("Current Role / Title") {
                plainField("e.g. Senior AI Engineer", text: $currentRole, limit: 100)
            }

            // Company Name with search/autocomplete + "+ Add" option.
            CompanyAutocompleteField(value: $professionalCompany)

            // Industry dropdown (individual).
            SelectField(
                label: "Industry",
                value: $industry,
                placeholder: "Select Industry",
                options: ProfileFormData.industries
            )

            // Years of Experience dropdown.
            SelectField(
                label: "Years of Experience",
                value: $experience,
                placeholder: "Select Experience",
                options: ProfileFormData.experienceRanges
            )

            labeled("Education") {
                plainField("e.g. B.Tech in Computer Science, IIT Delhi", text: $education, limit: 100)
            }
            labeled("Portfolio / Personal Website") {
                urlField("https://yourname.dev", text: $portfolio, limit: 100)
            }

            certificationsSection

            labeled("Achievements / Awards", helper: "One per line") {
                TextField("e.g. Forbes 30 Under 30\nWinner - TechCrunch Hackathon 2025", text: $achievements, axis: .vertical)
                    .lineLimit(3...8)
                    .textFieldStyle(LokipsTextFieldStyle())
            }

            toggleRow(
                label: "Open to Work",
                subtitle: "Shows a green badge on your profile",
                isOn: Binding(
                    get: { openToWork },
                    set: { openToWork = $0 }
                ),
                tint: .lokipsSuccess
            )
            toggleRow(
                label: "Hiring",
                subtitle: "Shows a purple badge on your profile",
                isOn: Binding(
                    get: { isHiring },
                    set: { v in
                        // Web parity: enabling Hiring turns Open to Work off.
                        isHiring = v
                        if v { openToWork = false }
                    }
                ),
                tint: Self.hiringPurple
            )

            // Full structured editor: resume upload → auto-fill, then
            // experiences / education / skills / certifications / projects /
            // languages / awards / links (Android `CorporateViewSections`,
            // web `ProfessionalDetailsSection`).
            //
            // Called out as its own row rather than a quiet link: uploading a
            // resume is the fastest way to complete this whole form, and a
            // one-line blue link is not where anyone looks for it.
            NavigationLink {
                ProfessionalDetailsView()
            } label: {
                HStack(spacing: 10) {
                    Image(systemName: "doc.text.magnifyingglass")
                        .font(.system(size: 18)).foregroundStyle(.lokipsBlue)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Professional Details")
                            .font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                        Text("Upload a resume to auto-fill experience, education, skills and more.")
                            .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                            .lineLimit(2).multilineTextAlignment(.leading)
                    }
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.right")
                        .font(.system(size: 13)).foregroundStyle(.lokipsMuted)
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.lokipsBorder, lineWidth: 1))
            }
            .buttonStyle(.plain)
        }
        .padding(16)
        .background(Color.lokipsSurface)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
    }

    /// Certifications list + name field + "Upload PDF".
    private var certificationsSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Certifications").font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
            ForEach(certifications.indices, id: \.self) { idx in
                HStack(spacing: 8) {
                    Image(systemName: "doc.text")
                        .font(.system(size: 18)).foregroundStyle(.lokipsBlue)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(certifications[idx].name)
                            .font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
                        Text(certifications[idx].file.isEmpty ? "No file" : "PDF uploaded")
                            .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                    }
                    Spacer()
                    Button { certifications.remove(at: idx) } label: {
                        Image(systemName: "trash")
                            .font(.system(size: 15)).foregroundStyle(.lokipsError)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Delete certification")
                }
                .padding(12)
                .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.lokipsBorder, lineWidth: 1))
            }
            HStack(spacing: 8) {
                TextField("Certificate name", text: $certName)
                    .textFieldStyle(LokipsTextFieldStyle())
                Button { showCertImporter = true } label: {
                    HStack(spacing: 6) {
                        Image(systemName: "square.and.arrow.up.on.square")
                            .font(.system(size: 14)).foregroundStyle(.lokipsInk)
                        Text("Upload PDF")
                            .font(LokipsFont.sans(13, .medium)).foregroundStyle(.lokipsInk)
                    }
                    .padding(.horizontal, 12).padding(.vertical, 12)
                    .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.lokipsBorder, lineWidth: 1))
                }
                .buttonStyle(.plain)
            }
            Text("Add certificate name and upload PDF (max 5MB)")
                .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
        }
    }

    private func addCertification(_ name: String) {
        let trimmed = name.trimmingCharacters(in: .whitespaces)
        guard !trimmed.isEmpty else { return }
        certifications.append(Cert(name: trimmed, file: ""))
    }

    // MARK: - Field helpers

    private func labeled(_ label: String, counter: String? = nil, helper: String? = nil,
                         @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
            content()
            if let counter {
                Text(counter).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                    .frame(maxWidth: .infinity, alignment: .trailing)
            }
            if let helper {
                Text(helper).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            }
        }
    }

    private func plainField(_ placeholder: String, text: Binding<String>, limit: Int) -> some View {
        TextField(placeholder, text: text)
            .textFieldStyle(LokipsTextFieldStyle())
            .onChange(of: text.wrappedValue) { _, v in clamp(text, v, limit) }
    }

    private func urlField(_ placeholder: String, text: Binding<String>, limit: Int) -> some View {
        TextField(placeholder, text: text)
            .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
            .textFieldStyle(LokipsTextFieldStyle())
            .onChange(of: text.wrappedValue) { _, v in clamp(text, v, limit) }
    }

    private func clamp(_ binding: Binding<String>, _ value: String, _ max: Int) {
        if value.count > max { binding.wrappedValue = String(value.prefix(max)) }
    }

    private func toggleRow(label: String, subtitle: String, isOn: Binding<Bool>, tint: Color) -> some View {
        Toggle(isOn: isOn) {
            VStack(alignment: .leading, spacing: 2) {
                Text(label).font(LokipsFont.sans(16, .medium)).foregroundStyle(.lokipsInk)
                Text(subtitle).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            }
        }
        .tint(tint)
    }

    // MARK: - Data

    private func hydrate() {
        guard let user = authStore.user else { return }
        // Seed once per account — see `seededUserId`.
        guard seededUserId != user.id else { return }
        seededUserId = user.id
        let company = user.type == .company
        isCompany = company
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
        birthday = user.birthday ?? ""
        skills = user.skills.joined(separator: ", ")
        // Company prefill
        companyName = company ? user.name : ""
        companyDescription = user.description ?? ""
        companySize = user.companySize ?? ""
        email = company ? user.email : ""
        phone = user.phone ?? ""
        country = user.country ?? ""
        city = user.city ?? ""
        address = user.address ?? ""
        avatarURL = user.avatar
        bannerURL = user.banner
    }

    /// Loads + uploads the picked image, driving the picked tile's spinner.
    private func upload(_ item: PhotosPickerItem?, avatar: Bool) async {
        guard let item else { return }
        guard let data = try? await item.loadTransferable(type: Data.self),
              let img = UIImage(data: data) else { return }
        if avatar { uploadingAvatar = true } else { uploadingBanner = true }
        defer {
            if avatar { uploadingAvatar = false } else { uploadingBanner = false }
        }
        errorMessage = nil
        do {
            let resp = try await uploadService.uploadImage(img)
            if avatar {
                avatarImage = img
                avatarURL = resp.url
            } else {
                bannerImage = img
                bannerURL = resp.url
            }
        } catch {
            errorMessage = "Image upload failed."
        }
    }

    private func save() async {
        errorMessage = nil
        isSubmitting = true
        defer { isSubmitting = false }

        let payload: UpdateProfilePayload
        if isCompany {
            payload = UpdateProfilePayload(
                name: strip(companyName).trimmingCharacters(in: .whitespaces),
                avatar: avatarURL,
                banner: bannerURL,
                tagline: tagline.isEmpty ? nil : tagline,
                industry: industry.isEmpty ? nil : industry,
                companySize: companySize.isEmpty ? nil : companySize,
                country: country.isEmpty ? nil : country,
                city: city.isEmpty ? nil : city,
                description: companyDescription.isEmpty ? nil : companyDescription,
                website: website.isEmpty ? nil : website,
                address: address.isEmpty ? nil : address,
                phone: phone.isEmpty ? nil : phone,
                isHiring: isHiring
                // NOTE: company email is the account email (identity field) —
                // not editable here.
            )
        } else {
            payload = UpdateProfilePayload(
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
                isHiring: isHiring,
                birthday: birthday.isEmpty ? nil : birthday,
                skills: skills.split(separator: ",")
                    .map { $0.trimmingCharacters(in: .whitespaces) }
                    .filter { !$0.isEmpty }
                // NOTE: experience/education/portfolio/achievements/
                // certifications still aren't in the backend update schema.
            )
        }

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

// MARK: - Company autocomplete

/// Searchable company field backed by the `ProfileFormData.companies` catalog
/// with a "+ Add" option (Android `CompanyAutocompleteField`).
private struct CompanyAutocompleteField: View {
    @Binding var value: String
    @State private var query = ""
    @State private var expanded = false
    @FocusState private var focused: Bool

    private var filtered: [String] {
        let q = query.trimmingCharacters(in: .whitespaces)
        if q.isEmpty { return Array(ProfileFormData.companies.prefix(10)) }
        return Array(ProfileFormData.companies.filter { $0.localizedCaseInsensitiveContains(q) }.prefix(10))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Company Name").font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
            HStack {
                TextField(
                    "Search or type company name",
                    text: Binding(
                        get: { expanded ? query : value },
                        set: { v in
                            query = v
                            expanded = true
                        }
                    )
                )
                .focused($focused)
                .textFieldStyle(LokipsTextFieldStyle())
                .overlay(alignment: .trailing) {
                    Image(systemName: "magnifyingglass")
                        .font(.system(size: 15)).foregroundStyle(.lokipsMuted)
                        .padding(.trailing, 12)
                }
            }
            if expanded && focused && (!filtered.isEmpty || !query.trimmingCharacters(in: .whitespaces).isEmpty) {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(filtered, id: \.self) { company in
                        Button {
                            select(company)
                        } label: {
                            Text(company)
                                .font(LokipsFont.sans(14)).foregroundStyle(.lokipsInk)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(.horizontal, 12).padding(.vertical, 10)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        Divider().overlay(Color.lokipsBorder)
                    }
                    let q = query.trimmingCharacters(in: .whitespaces)
                    if !q.isEmpty && !filtered.contains(where: { $0.caseInsensitiveCompare(q) == .orderedSame }) {
                        Button {
                            select(q)
                        } label: {
                            Text("+ Add \"\(q)\"")
                                .font(LokipsFont.sans(14, .medium)).foregroundStyle(.lokipsBlue)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(.horizontal, 12).padding(.vertical, 10)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }
                .frame(maxHeight: 260)
                .background(Color.lokipsSurface)
                .clipShape(RoundedRectangle(cornerRadius: 10))
                .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.lokipsBorder, lineWidth: 1))
            }
        }
    }

    private func select(_ company: String) {
        value = String(company.prefix(100))
        query = ""
        expanded = false
        focused = false
    }
}

// MARK: - Select field

/// Label + a tap-to-open single-select dropdown (web `<select>` equivalent,
/// Android `SelectField`).
private struct SelectField: View {
    let label: String
    @Binding var value: String
    let placeholder: String
    let options: [String]

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
            Menu {
                ForEach(options, id: \.self) { opt in
                    Button(opt) { value = opt }
                }
            } label: {
                HStack {
                    Text(value.isEmpty ? placeholder : value)
                        .font(LokipsFont.sans(15))
                        .foregroundStyle(value.isEmpty ? Color.lokipsMuted : Color.lokipsInk)
                        .lineLimit(1)
                    Spacer()
                    Image(systemName: "chevron.up.chevron.down")
                        .font(.system(size: 13)).foregroundStyle(.lokipsMuted)
                }
                .padding(.horizontal, 12).padding(.vertical, 14)
                .background(Color.lokipsSurface)
                .clipShape(RoundedRectangle(cornerRadius: 10))
                .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.lokipsBorder, lineWidth: 1))
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
    }
}

#Preview {
    NavigationStack { EditProfileView() }
        .environment(\.authStore, AuthStore())
}
