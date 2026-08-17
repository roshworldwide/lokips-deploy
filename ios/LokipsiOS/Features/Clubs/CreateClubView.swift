import SwiftUI
import PhotosUI

// The 14 fixed categories from web CreateClub.tsx `categories`.
private let clubCategories = [
    "Technology", "Business", "Art", "Finance", "Gaming", "Sports",
    "Entertainment", "Science", "Education", "Health", "Travel", "Food",
    "Music", "Other",
]

// The 7 fixed locations from web CreateClub.tsx `locations`.
private let clubLocations = [
    "Global", "Asia", "Europe", "North America", "South America", "Africa", "Oceania",
]

private struct Validation {
    let valid: Bool
    let message: String
}

/// Port of web `validateClubName`: 3-50 chars, no special chars, not only numbers.
private func validateClubName(_ name: String) -> Validation {
    let t = name.trimmingCharacters(in: .whitespaces)
    if t.count < 3 || t.count > 50 {
        return Validation(valid: false, message: "Club name must be 3-50 characters.")
    }
    if t.range(of: "[@#$%^*!?/\\\\|{}\\[\\]()=+~`<>:;\"]", options: .regularExpression) != nil {
        return Validation(
            valid: false,
            message: "Club name contains invalid characters. Special characters like @, #, $, etc. are not allowed."
        )
    }
    if t.range(of: "^\\d+$", options: .regularExpression) != nil {
        return Validation(valid: false, message: "Club name cannot be only numbers.")
    }
    return Validation(valid: true, message: "")
}

/// Port of web `validateClubId`: `^[a-z][a-z0-9_-]{2,29}$`.
private func validateClubId(_ clubId: String) -> Validation {
    if clubId.range(of: "^[a-z][a-z0-9_-]{2,29}$", options: .regularExpression) != nil {
        return Validation(valid: true, message: "")
    }
    return Validation(
        valid: false,
        message: "Club ID must be 3-30 characters. Only lowercase letters, numbers, underscores, and hyphens allowed. Must start with a letter."
    )
}

/// Port of web `generateClubId`.
private func generateClubId(_ clubName: String) -> String {
    var s = clubName.lowercased().trimmingCharacters(in: .whitespaces)
    s = s.replacingOccurrences(of: "[^a-z0-9\\s-]", with: "", options: .regularExpression)
    s = s.replacingOccurrences(of: "\\s+", with: "-", options: .regularExpression)
    s = s.replacingOccurrences(of: "-+", with: "-", options: .regularExpression)
    return String(s.prefix(30))
}

/// Port of web `validateRules`: min 20 / max 1000 chars.
private func validateRules(_ rules: String) -> Validation {
    let t = rules.trimmingCharacters(in: .whitespacesAndNewlines)
    if t.count < 20 {
        return Validation(valid: false, message: "Club rules must be at least 20 characters. Set clear guidelines for your community.")
    }
    if t.count > 1000 {
        return Validation(valid: false, message: "Club rules cannot exceed 1000 characters.")
    }
    return Validation(valid: true, message: "")
}

/// Form to create a new club — mirrors Android `CreateClubScreen` / the web
/// `CreateClub.tsx` page (STEP 1-4). On success it shows a confirmation modal,
/// then navigates into the new club's detail via `onCreated` (parent wires
/// this to push ClubDetail and dismiss the sheet).
///
/// Note: Club ID, Rules, Location and Website are UI-only fields on web (they
/// are not sent in the createClub payload and the backend has no columns for
/// them); this screen mirrors that — they are validated/collected but not
/// persisted.
struct CreateClubView: View {
    @Environment(\.dismiss) private var dismiss

    var onCreated: (Club) -> Void

    // STEP 1
    @State private var name = ""
    @State private var clubId = ""
    @State private var clubIdTouched = false
    @State private var clubIdChecking = false
    @State private var clubIdAvailable: Bool?
    @State private var clubIdSuggestions: [String] = []
    @State private var clubIdCheckTask: Task<Void, Never>?
    @State private var description = ""
    @State private var category = ""
    @State private var tagInput = ""
    @State private var tags: [String] = []

    // STEP 2
    @State private var avatarPicker: PhotosPickerItem?
    @State private var bannerPicker: PhotosPickerItem?
    @State private var avatarURL: String?
    @State private var bannerURL: String?
    @State private var uploading = false

    // STEP 3
    @State private var isPrivate = false

    // STEP 4
    @State private var rules = ""
    @State private var location = "Global"
    @State private var website = ""

    @State private var isSubmitting = false
    @State private var error: String?
    @State private var created: Club?
    @State private var showDiscardDialog = false
    @State private var showSuccessModal = false

    private let service = ClubService()
    private let uploadService = UploadService()

    /// yellow-500 — matches Android's 80% char-count warning color.
    private let yellow = Color(hex: 0xEAB308)

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                // Header
                VStack(alignment: .leading, spacing: 4) {
                    Text("Create Your Club")
                        .font(LokipsFont.sans(24, .bold)).foregroundStyle(.lokipsInk)
                    Text("Build a community around your passion")
                        .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                }

                step1
                step2
                step3
                step4

                Divider().overlay(Color.lokipsBorder).padding(.top, 6)

                // Footer: guidelines + actions
                Text("By creating a club, you agree to our Community Guidelines")
                    .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                if let error {
                    Text(error).font(LokipsFont.sans(13)).foregroundStyle(.lokipsError)
                }
                HStack(spacing: 12) {
                    Button("Cancel") { requestCancel() }
                        .buttonStyle(LokipsPillButtonStyle(kind: .outline))
                    Button(isSubmitting ? "Creating..." : "Create Club") {
                        Task { await submit() }
                    }
                    .buttonStyle(LokipsPillButtonStyle(kind: .filled, isEnabled: canSubmit && !isSubmitting))
                    .disabled(!canSubmit || isSubmitting)
                }

                Spacer().frame(height: 24)
            }
            .padding(.horizontal, 20)
            .padding(.top, 4)
        }
        .navigationTitle("Create Your Club")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button { requestCancel() } label: {
                    Image(systemName: "arrow.left")
                }
                .accessibilityLabel("Back to Clubs")
            }
        }
        .interactiveDismissDisabled(hasFormData)
        .onChange(of: name) { _, v in onNameChanged(v) }
        .onChange(of: clubId) { _, v in onClubIdEdited(v) }
        .onChange(of: description) { _, v in if v.count > 500 { description = String(v.prefix(500)) } }
        .onChange(of: rules) { _, v in if v.count > 1000 { rules = String(v.prefix(1000)) } }
        .onChange(of: avatarPicker) { _, item in
            Task { if let url = await upload(item) { avatarURL = url } }
        }
        .onChange(of: bannerPicker) { _, item in
            Task { if let url = await upload(item) { bannerURL = url } }
        }
        .alert("Discard changes?", isPresented: $showDiscardDialog) {
            Button("Keep editing", role: .cancel) {}
            Button("Discard", role: .destructive) { dismiss() }
        } message: {
            Text("Your club won't be created.")
        }
        .alert("Club Created Successfully! 🎉", isPresented: $showSuccessModal) {
            Button("View Club") {
                if let created { onCreated(created) }
            }
        } message: {
            Text("Your club \(created?.name ?? "") has been created and is now live.")
        }
        // On success: show the confirmation modal, then auto-redirect after 3s.
        .task(id: created?.id) {
            guard let club = created else { return }
            try? await Task.sleep(nanoseconds: 3_000_000_000)
            if !Task.isCancelled { onCreated(club) }
        }
    }

    // MARK: - STEP 1: Basic Information

    @ViewBuilder
    private var step1: some View {
        sectionLabel("STEP 1: BASIC INFORMATION")

        labeled("Club Name", required: true) {
            TextField("Enter club name", text: $name)
                .textFieldStyle(LokipsTextFieldStyle())
            charCount(name.count, 50)
            if !name.isEmpty {
                let v = validateClubName(name)
                if !v.valid { inlineError(v.message) }
            }
        }

        labeled("Club ID", required: true, hint: "(unique, cannot be changed later)") {
            HStack(spacing: 8) {
                Text("@").font(LokipsFont.sans(18)).foregroundStyle(.lokipsMuted)
                TextField("club-id", text: $clubId)
                    .textFieldStyle(LokipsTextFieldStyle())
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            }
            if !clubId.isEmpty {
                clubIdStatus
            }
        }

        labeled("Description", required: true) {
            TextField("Describe your club's purpose and what members can expect...",
                      text: $description, axis: .vertical)
                .lineLimit(4...8)
                .textFieldStyle(LokipsTextFieldStyle())
            charCount(description.count, 500)
        }

        labeled("Category", required: true) {
            pickerField(value: category, placeholder: "Select a category",
                        options: clubCategories) { category = $0 }
        }

        labeled("Tags (optional)", hint: "— max 5 tags") {
            TextField("Type a tag and press Enter...", text: $tagInput)
                .textFieldStyle(LokipsTextFieldStyle())
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .onSubmit { addTag(tagInput) }
                .onChange(of: tagInput) { _, v in
                    if v.hasSuffix(",") || v.hasSuffix("\n") {
                        addTag(String(v.dropLast()))
                    }
                }
            if !tags.isEmpty {
                FlowLayout(spacing: 8) {
                    ForEach(tags, id: \.self) { tag in
                        HStack(spacing: 6) {
                            Text(tag).font(LokipsFont.sans(13)).foregroundStyle(Color.lokipsBlue)
                            Button { tags.removeAll { $0 == tag } } label: {
                                Image(systemName: "xmark")
                                    .font(.system(size: 11, weight: .semibold))
                                    .foregroundStyle(Color.lokipsBlue)
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("Remove \(tag)")
                        }
                        .padding(.horizontal, 12).padding(.vertical, 6)
                        .background(Color.lokipsBlue.opacity(0.1))
                        .clipShape(Capsule())
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var clubIdStatus: some View {
        if clubIdChecking {
            HStack(spacing: 8) {
                ProgressView().controlSize(.mini)
                Text("Checking availability...")
                    .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
            }
        } else if !validateClubId(clubId).valid {
            inlineError(validateClubId(clubId).message)
        } else if clubIdAvailable == true {
            HStack(spacing: 6) {
                Image(systemName: "checkmark")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(Color.lokipsBlue)
                Text("Available").font(LokipsFont.sans(13)).foregroundStyle(Color.lokipsBlue)
            }
        } else if clubIdAvailable == false {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Image(systemName: "xmark")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(.lokipsError)
                    Text("Already taken. Try:")
                        .font(LokipsFont.sans(13)).foregroundStyle(.lokipsError)
                }
                FlowLayout(spacing: 8) {
                    ForEach(clubIdSuggestions, id: \.self) { s in
                        Button { applyClubIdSuggestion(s) } label: {
                            Text("@\(s)")
                                .font(LokipsFont.sans(13, .semibold))
                                .foregroundStyle(Color.lokipsBlue)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
    }

    // MARK: - STEP 2: Club Appearance

    @ViewBuilder
    private var step2: some View {
        sectionLabel("STEP 2: CLUB APPEARANCE")

        labeled("Club Avatar") {
            HStack(spacing: 16) {
                PhotosPicker(selection: $avatarPicker, matching: .images) {
                    ZStack {
                        if let avatarURL, !avatarURL.isEmpty {
                            UserAvatar(name: name.isEmpty ? "Club" : name, imageURL: avatarURL, size: 64)
                        } else {
                            Circle()
                                .fill(Color.lokipsSurface)
                                .overlay(Circle().stroke(Color.lokipsBorder, lineWidth: 1))
                            Image(systemName: "square.and.arrow.up")
                                .font(.system(size: 20))
                                .foregroundStyle(.lokipsMuted)
                                .accessibilityLabel("Upload avatar")
                        }
                    }
                    .frame(width: 64, height: 64)
                }
                .buttonStyle(.plain)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Click to upload club icon")
                        .font(LokipsFont.sans(14)).foregroundStyle(.lokipsInk)
                    Text("Recommended: 200x200px, JPG/PNG")
                        .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                }
            }
        }

        labeled("Banner Image") {
            PhotosPicker(selection: $bannerPicker, matching: .images) {
                ZStack {
                    RoundedRectangle(cornerRadius: 12)
                        .fill(Color.lokipsSurface)
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
                    if let bannerURL, !bannerURL.isEmpty, let url = URL(string: bannerURL) {
                        CachedImage(url: url) { phase in
                            if case .success(let img) = phase {
                                img.resizable().scaledToFill()
                            } else {
                                Color.lokipsHover
                            }
                        }
                        .frame(height: 120)
                        .frame(maxWidth: .infinity)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                    } else {
                        VStack(spacing: 4) {
                            Image(systemName: "square.and.arrow.up")
                                .font(.system(size: 20))
                                .foregroundStyle(.lokipsMuted)
                                .accessibilityLabel("Upload banner")
                            Text("Click to upload banner")
                                .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                            Text("Recommended: 1500x500px")
                                .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                        }
                    }
                }
                .frame(height: 120)
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(.plain)
        }

        if uploading {
            HStack(spacing: 8) {
                ProgressView().controlSize(.small)
                Text("Uploading...").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
            }
        }
    }

    // MARK: - STEP 3: Privacy & Access

    @ViewBuilder
    private var step3: some View {
        sectionLabel("STEP 3: PRIVACY & ACCESS")

        labeled("Club Visibility") {
            visibilityOption(
                selected: !isPrivate,
                systemImage: "globe",
                title: "Public Club",
                bullets: [
                    "Anyone can see the club page and read all posts",
                    "Member list is only visible to Owner and Admins",
                    "Anyone can join instantly by clicking \"Join\" (no approval)",
                    "Only joined members can create posts in the club",
                    "Non-members can see posts but CANNOT post, like, reply, or repost",
                ]
            ) { isPrivate = false }
            Spacer().frame(height: 10)
            visibilityOption(
                selected: isPrivate,
                systemImage: "lock.fill",
                title: "Private Club",
                bullets: [
                    "Only approved members can see posts",
                    "Member list is only visible to Owner and Admins",
                    "Users must request to join — Owner/Admin approves or denies",
                    "Non-members see ONLY: club name, avatar, description, member count, and a message: \"This club is private. Request to join to see posts.\"",
                    "Once approved, members can see posts and create posts",
                ]
            ) { isPrivate = true }
        }
    }

    // MARK: - STEP 4: Rules & Guidelines

    @ViewBuilder
    private var step4: some View {
        sectionLabel("STEP 4: RULES & GUIDELINES (REQUIRED)")

        labeled("Club Rules", required: true) {
            TextField(
                "Set rules for your community. Example:\n1. Be respectful to all members\n2. No spam or self-promotion\n3. Stay on topic\n4. No hate speech or harassment",
                text: $rules, axis: .vertical
            )
            .lineLimit(6...12)
            .textFieldStyle(LokipsTextFieldStyle())
            charCount(rules.count, 1000)
            if !rules.isEmpty {
                let v = validateRules(rules)
                if !v.valid { inlineError(v.message) }
            }
            Text("Good rules help maintain a healthy community. Include guidelines on behavior, content, and what's not allowed.")
                .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
        }

        labeled("Location (Optional)") {
            pickerField(value: location, placeholder: "Global",
                        options: clubLocations) { location = $0 }
            Text("Options: Global, Asia, Europe, North America, etc.")
                .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
        }

        labeled("Website URL (Optional)") {
            TextField("https://", text: $website)
                .textFieldStyle(LokipsTextFieldStyle())
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .keyboardType(.URL)
        }
    }

    // MARK: - Field chrome

    private func sectionLabel(_ text: String) -> some View {
        Text(text)
            .font(LokipsFont.sans(12, .semibold))
            .foregroundStyle(.lokipsMuted)
            .padding(.top, 4)
    }

    private func labeled<Content: View>(
        _ label: String,
        required: Bool = false,
        hint: String? = nil,
        @ViewBuilder content: () -> Content
    ) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 0) {
                Text(label).font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
                if required {
                    Text(" *").font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsError)
                }
                if let hint {
                    Text(" \(hint)").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                }
            }
            content()
        }
    }

    private func charCount(_ current: Int, _ max: Int) -> some View {
        let pct = max == 0 ? 0 : Double(current) / Double(max) * 100
        let color: Color = pct >= 90 ? .lokipsError : pct >= 80 ? yellow : .lokipsMuted
        return Text("\(current)/\(max) characters")
            .font(LokipsFont.sans(12))
            .foregroundStyle(color)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func inlineError(_ message: String) -> some View {
        Text(message).font(LokipsFont.sans(12)).foregroundStyle(.lokipsError)
    }

    /// Dropdown picker mirroring a web `<select>`.
    private func pickerField(
        value: String,
        placeholder: String,
        options: [String],
        onSelect: @escaping (String) -> Void
    ) -> some View {
        Menu {
            ForEach(options, id: \.self) { opt in
                Button((opt == value ? "✓ " : "") + opt) { onSelect(opt) }
            }
        } label: {
            HStack {
                Text(value.isEmpty ? placeholder : value)
                    .font(LokipsFont.sans(17))
                    .foregroundStyle(value.isEmpty ? Color.lokipsMuted : Color.lokipsInk)
                Spacer()
                Image(systemName: "chevron.down")
                    .font(.system(size: 13))
                    .foregroundStyle(.lokipsMuted)
            }
            .padding(.horizontal, 12).padding(.vertical, 14)
            .background(Color.lokipsSurface)
            .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color.lokipsBorder, lineWidth: 1))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    /// Selectable Public/Private option card with bullet list.
    private func visibilityOption(
        selected: Bool,
        systemImage: String,
        title: String,
        bullets: [String],
        onClick: @escaping () -> Void
    ) -> some View {
        Button(action: onClick) {
            HStack(alignment: .top, spacing: 12) {
                ZStack {
                    Circle()
                        .stroke(selected ? Color.lokipsBlue : Color.lokipsBorder, lineWidth: 2)
                        .frame(width: 18, height: 18)
                    if selected {
                        Circle().fill(Color.lokipsBlue).frame(width: 9, height: 9)
                    }
                }
                .padding(.top, 2)
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 8) {
                        Image(systemName: systemImage)
                            .font(.system(size: 14))
                            .foregroundStyle(.lokipsInk)
                        Text(title).font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                    }
                    ForEach(bullets, id: \.self) { b in
                        HStack(alignment: .top, spacing: 0) {
                            Text("•  ").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                            Text(b).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                                .multilineTextAlignment(.leading)
                        }
                    }
                }
                Spacer(minLength: 0)
            }
            .padding(14)
            .background(selected ? Color.lokipsBlue.opacity(0.06) : Color.lokipsSurface)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(selected ? Color.lokipsBlue : Color.lokipsBorder,
                            lineWidth: selected ? 2 : 1)
            )
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    // MARK: - Field logic

    /// Mirrors Android `setName`: cap at 50 chars and, until the user edits
    /// the Club ID by hand, auto-suggest one from the name.
    private func onNameChanged(_ v: String) {
        if v.count > 50 {
            name = String(v.prefix(50))
            return
        }
        if !clubIdTouched, !v.trimmingCharacters(in: .whitespaces).isEmpty {
            let newId = generateClubId(v)
            if !newId.isEmpty, newId != clubId {
                autoSettingClubId = true
                clubId = newId
            }
            scheduleClubIdCheck()
        }
    }

    /// Distinguishes user edits (mark `clubIdTouched`) from the programmatic
    /// auto-suggestion driven by name typing.
    @State private var autoSettingClubId = false

    private func onClubIdEdited(_ v: String) {
        if autoSettingClubId {
            autoSettingClubId = false
            return
        }
        let lower = String(v.lowercased().prefix(30))
        clubIdTouched = true
        if lower != v {
            clubId = lower
            return
        }
        scheduleClubIdCheck()
    }

    private func applyClubIdSuggestion(_ s: String) {
        clubIdTouched = true
        clubId = String(s.lowercased().prefix(30))
        scheduleClubIdCheck()
    }

    private func scheduleClubIdCheck() {
        clubIdCheckTask?.cancel()
        let id = clubId
        guard !id.isEmpty, validateClubId(id).valid else {
            clubIdChecking = false
            clubIdAvailable = nil
            clubIdSuggestions = []
            return
        }
        clubIdChecking = true
        clubIdCheckTask = Task {
            try? await Task.sleep(nanoseconds: 500_000_000)
            if Task.isCancelled { return }
            // No backend availability endpoint (web checks localStorage, which
            // is empty in practice) — treat a well-formed ID as available.
            clubIdChecking = false
            clubIdAvailable = true
            clubIdSuggestions = []
        }
    }

    private func addTag(_ raw: String) {
        var tag = raw.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: "")
        guard !tag.isEmpty else {
            tagInput = ""
            return
        }
        if !tag.hasPrefix("#") { tag = "#\(tag)" }
        tag = "#" + String(tag.dropFirst()).replacingOccurrences(
            of: "[^a-zA-Z0-9_]", with: "", options: .regularExpression
        )
        if tag.count < 3 {
            ToastCenter.shared.show("Tag must be at least 2 characters (excluding #).")
            return
        }
        if tags.count >= 5 {
            ToastCenter.shared.show("Maximum 5 tags allowed.")
            return
        }
        if tags.contains(tag) {
            ToastCenter.shared.show("Tag already added.")
            return
        }
        tags.append(tag)
        tagInput = ""
    }

    // MARK: - Upload

    private func upload(_ item: PhotosPickerItem?) async -> String? {
        guard let item else { return nil }
        guard let data = try? await item.loadTransferable(type: Data.self),
              let img = UIImage(data: data) else { return nil }
        uploading = true
        defer { uploading = false }
        do {
            let resp = try await uploadService.uploadImage(img)
            error = nil
            return resp.url
        } catch {
            self.error = "Image upload failed."
            return nil
        }
    }

    // MARK: - Submission

    private var hasFormData: Bool {
        !name.isEmpty || !description.isEmpty || !category.isEmpty
            || !tags.isEmpty || avatarURL != nil || bannerURL != nil
            || !rules.isEmpty || !website.isEmpty
    }

    private func requestCancel() {
        if hasFormData { showDiscardDialog = true } else { dismiss() }
    }

    /// Mirrors web `isFormValid`: name, id (available), description, category, rules.
    private var canSubmit: Bool {
        validateClubName(name).valid
            && validateClubId(clubId).valid
            && clubIdAvailable == true
            && (1...500).contains(description.trimmingCharacters(in: .whitespacesAndNewlines).count)
            && !category.isEmpty
            && validateRules(rules).valid
    }

    private func submit() async {
        guard canSubmit, !isSubmitting else { return }
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }

        // Strip the leading # each chip carries (web `tags.map(t => t.replace(/^#/, ''))`).
        let cleanTags = tags
            .map { $0.hasPrefix("#") ? String($0.dropFirst()) : $0 }
            .filter { !$0.isEmpty }

        // Club ID, Rules, Location, Website are intentionally NOT in the
        // payload — matches Android/web (no backend columns for them).
        let payload = CreateClubPayload(
            name: name.trimmingCharacters(in: .whitespaces),
            description: description.trimmingCharacters(in: .whitespacesAndNewlines),
            category: category.isEmpty ? nil : category,
            isPrivate: isPrivate,
            requiresApproval: isPrivate,
            avatar: avatarURL,
            banner: bannerURL,
            tags: cleanTags
        )

        do {
            let club = try await service.create(payload)
            created = club
            showSuccessModal = true
        } catch let err as APIError {
            error = err.errorDescription ?? "Couldn't create club."
        } catch {
            self.error = "Couldn't create club."
        }
    }
}

#Preview {
    NavigationStack { CreateClubView(onCreated: { _ in }) }
}
